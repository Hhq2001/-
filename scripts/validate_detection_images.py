from __future__ import annotations

import csv
import json
import math
from collections import deque
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
TEST_DIR = ROOT / "气体识别"
SINGLE_DB_PATH = ROOT / "voc_color_range_database.json"
MIXED_DB_PATH = ROOT / "mixed_color_range_database.json"
CSV_REPORT = ROOT / "detection_validation_report.csv"
JSON_REPORT = ROOT / "detection_validation_report.json"

STRICT_STAGE_MAX_DISTANCE = 1.25
STRICT_PAIR_MAX_DISTANCE = 1.15
STRICT_TRANSITION_MAX_DISTANCE = 0.75
MIXED_JOINT_MAX_DISTANCE = 0.46
MIXED_JOINT_MIN_MARGIN = 0.08
MIXED_JOINT_SINGLE_DOMINANCE = 0.65
SINGLE_NEAR_TIE_FUMED_MAX = 0.1
SINGLE_NEAR_TIE_AFTER_MAX = 0.55
SINGLE_NEAR_TIE_PAIR_MAX = 0.3
SINGLE_NEAR_TIE_TRANSITION_MAX = 0.18
SINGLE_NEAR_TIE_MARGIN = 0.025

ATOM_ALIASES = {
    "三氯甲烷": "氯仿",
    "Trichloromethane": "氯仿",
    "二氯": "二氯甲烷",
    "DCM": "二氯甲烷",
}


@dataclass
class Spot:
    x: float
    y: float
    radius: float
    area: float
    score: float


def canonical_atom(name: str) -> str:
    name = name.strip()
    return ATOM_ALIASES.get(name, name)


def canonical_key(name: str) -> str:
    parts = [canonical_atom(part) for part in name.split("+")]
    if len(parts) == 1:
        return parts[0]
    return "+".join(sorted(parts))


def luminance(r: float, g: float, b: float) -> float:
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def color_distance(a: dict[str, float], b: dict[str, float]) -> float:
    return math.sqrt((a["r"] - b["r"]) ** 2 + (a["g"] - b["g"]) ** 2 + (a["b"] - b["b"]) ** 2)


def clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def rgb_to_hsv(r: float, g: float, b: float) -> dict[str, float]:
    rn, gn, bn = r / 255, g / 255, b / 255
    mx, mn = max(rn, gn, bn), min(rn, gn, bn)
    delta = mx - mn
    if delta == 0:
        h = 0.0
    elif mx == rn:
        h = ((gn - bn) / delta) % 6
    elif mx == gn:
        h = (bn - rn) / delta + 2
    else:
        h = (rn - gn) / delta + 4
    hue = (h * 60) % 360
    sat = 0.0 if mx == 0 else delta / mx
    return {"h": hue, "s": sat, "v": mx}


def hue_distance(a: float, b: float) -> float:
    diff = abs(((a - b + 180) % 360) - 180)
    return diff


def signed_hue_delta(start: float, end: float) -> float:
    return ((end - start + 540) % 360) - 180


def estimate_black_background(arr: np.ndarray, step: int) -> dict[str, float]:
    samples = arr[::step, ::step, :3].reshape(-1, 3).astype(float)
    lum = 0.2126 * samples[:, 0] + 0.7152 * samples[:, 1] + 0.0722 * samples[:, 2]
    order = np.argsort(lum)
    take = max(30, int(len(order) * 0.2))
    chosen = samples[order[:take]]
    mean = chosen.mean(axis=0)
    return {"r": float(mean[0]), "g": float(mean[1]), "b": float(mean[2])}


def sort_spots(spots: list[Spot]) -> list[Spot]:
    cloned = [Spot(**spot.__dict__) for spot in spots]
    if len(cloned) != 3:
        return sorted(cloned, key=lambda spot: (spot.y, spot.x))
    y_values = [spot.y for spot in cloned]
    x_values = [spot.x for spot in cloned]
    vertical_spread = max(y_values) - min(y_values)
    horizontal_spread = max(x_values) - min(x_values)
    if vertical_spread < horizontal_spread * 0.35:
        return sorted(cloned, key=lambda spot: spot.x)
    top = min(cloned, key=lambda spot: spot.y)
    rest = sorted([spot for spot in cloned if spot is not top], key=lambda spot: spot.x)
    return [top, *rest]


def merge_nearby_components(components: list[Spot], width: int, height: int) -> list[Spot]:
    sorted_components = sorted(
        [
            component
            for component in components
            if 3 < component.x < width - 3 and 3 < component.y < height - 3
        ],
        key=lambda spot: spot.score,
        reverse=True,
    )
    selected: list[Spot] = []
    for component in sorted_components:
        too_close = any(
            math.hypot(spot.x - component.x, spot.y - component.y)
            < max(spot.radius, component.radius) * 1.35
            for spot in selected
        )
        if not too_close:
            selected.append(component)
        if len(selected) >= 6:
            break
    return sorted(selected, key=lambda spot: spot.score, reverse=True)


def detect_spots(arr: np.ndarray) -> list[Spot]:
    height, width = arr.shape[:2]
    sample_step = max(1, int(math.sqrt((width * height) / 300000)))
    bg = estimate_black_background(arr, sample_step)
    bg_lum = luminance(bg["r"], bg["g"], bg["b"])
    mask_width = math.ceil(width / sample_step)
    mask_height = math.ceil(height / sample_step)
    mask = np.zeros((mask_height, mask_width), dtype=np.uint8)

    for my in range(mask_height):
        for mx in range(mask_width):
            x = min(width - 1, mx * sample_step)
            y = min(height - 1, my * sample_step)
            r, g, b = [float(v) for v in arr[y, x, :3]]
            diff = color_distance({"r": r, "g": g, "b": b}, bg)
            hsv = rgb_to_hsv(r, g, b)
            lum = luminance(r, g, b)
            if diff > 42 and lum > bg_lum + 14 and (hsv["s"] > 0.16 or diff > 75):
                mask[my, mx] = 1

    visited = np.zeros_like(mask, dtype=np.uint8)
    components: list[Spot] = []
    min_area = max(18, round((mask_width * mask_height) * 0.00025))

    for y in range(mask_height):
        for x in range(mask_width):
            if not mask[y, x] or visited[y, x]:
                continue
            queue: deque[tuple[int, int]] = deque([(x, y)])
            visited[y, x] = 1
            area = 0
            sum_x = 0
            sum_y = 0
            min_x = max_x = x
            min_y = max_y = y
            while queue:
                cx, cy = queue.popleft()
                area += 1
                sum_x += cx
                sum_y += cy
                min_x, max_x = min(min_x, cx), max(max_x, cx)
                min_y, max_y = min(min_y, cy), max(max_y, cy)
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if nx < 0 or ny < 0 or nx >= mask_width or ny >= mask_height:
                        continue
                    if mask[ny, nx] and not visited[ny, nx]:
                        visited[ny, nx] = 1
                        queue.append((nx, ny))
            if area < min_area:
                continue
            box_w = max_x - min_x + 1
            box_h = max_y - min_y + 1
            ratio = box_w / max(1, box_h)
            fill = area / max(1, box_w * box_h)
            if ratio < 0.35 or ratio > 2.6 or fill < 0.24:
                continue
            radius = max(box_w, box_h) * sample_step * 0.58
            components.append(
                Spot(
                    x=(sum_x / area) * sample_step,
                    y=(sum_y / area) * sample_step,
                    radius=clamp(radius, 6, min(width, height) / 4),
                    area=float(area),
                    score=float(area * fill),
                )
            )

    return sort_spots(merge_nearby_components(components, width, height)[:3])


def sample_circle(arr: np.ndarray, spot: Spot) -> dict[str, float]:
    height, width = arr.shape[:2]
    radius = max(4, spot.radius * 0.72)
    min_x = max(0, math.floor(spot.x - radius))
    max_x = min(width - 1, math.ceil(spot.x + radius))
    min_y = max(0, math.floor(spot.y - radius))
    max_y = min(height - 1, math.ceil(spot.y + radius))
    values = []
    for y in range(min_y, max_y + 1):
        for x in range(min_x, max_x + 1):
            if math.hypot(x - spot.x, y - spot.y) <= radius:
                values.append(arr[y, x, :3])
    if not values:
        return {"r": 0.0, "g": 0.0, "b": 0.0, "count": 0}
    mean = np.array(values, dtype=float).mean(axis=0)
    return {"r": float(mean[0]), "g": float(mean[1]), "b": float(mean[2]), "count": len(values)}


def sample_annulus(arr: np.ndarray, spot: Spot) -> dict[str, float]:
    height, width = arr.shape[:2]
    inner = spot.radius * 1.22
    outer = spot.radius * 1.85
    min_x = max(0, math.floor(spot.x - outer))
    max_x = min(width - 1, math.ceil(spot.x + outer))
    min_y = max(0, math.floor(spot.y - outer))
    max_y = min(height - 1, math.ceil(spot.y + outer))
    values = []
    for y in range(min_y, max_y + 1):
        for x in range(min_x, max_x + 1):
            d = math.hypot(x - spot.x, y - spot.y)
            if d < inner or d > outer:
                continue
            r, g, b = [float(v) for v in arr[y, x, :3]]
            if luminance(r, g, b) > 80:
                continue
            values.append((r, g, b))
    if not values:
        return {"r": 0.0, "g": 0.0, "b": 0.0, "count": 0}
    mean = np.array(values, dtype=float).mean(axis=0)
    return {"r": float(mean[0]), "g": float(mean[1]), "b": float(mean[2]), "count": len(values)}


def load_image(path: Path) -> np.ndarray:
    image = Image.open(path).convert("RGBA")
    return np.array(image)


def extract_stage_fingerprint(path: Path) -> tuple[list[dict[str, Any]], list[Spot]]:
    arr = load_image(path)
    spots = detect_spots(arr)
    if len(spots) != 3:
        raise ValueError(f"自动定位到 {len(spots)}/3 个圆点")
    height, width = arr.shape[:2]
    bg_step = max(1, int(math.sqrt((width * height) / 260000)))
    bg = estimate_black_background(arr, bg_step)
    fingerprint = []
    for index, spot in enumerate(sort_spots(spots), start=1):
        raw = sample_circle(arr, spot)
        local_bg = sample_annulus(arr, spot)
        background = local_bg if local_bg["count"] > 80 else bg
        corrected = {
            "r": round(clamp(raw["r"] - background["r"], 0, 255)),
            "g": round(clamp(raw["g"] - background["g"], 0, 255)),
            "b": round(clamp(raw["b"] - background["b"], 0, 255)),
        }
        hsv = rgb_to_hsv(corrected["r"], corrected["g"], corrected["b"])
        total = max(1, corrected["r"] + corrected["g"] + corrected["b"])
        fingerprint.append(
            {
                "dot": index,
                "rgb": {k: round(raw[k]) for k in ("r", "g", "b")},
                "correctedRgb": corrected,
                "normalizedRgb": {
                    "r": corrected["r"] / total,
                    "g": corrected["g"] / total,
                    "b": corrected["b"] / total,
                },
                "hsv": hsv,
                "background": {k: round(background[k]) for k in ("r", "g", "b")},
                "radius": round(spot.radius),
            }
        )
    return fingerprint, spots


def numeric_range_distance(value: float, stat: dict[str, float]) -> float:
    if not stat or stat.get("min") is None or stat.get("max") is None:
        return 99
    width = max(1, stat["max"] - stat["min"])
    outside = stat["min"] - value if value < stat["min"] else value - stat["max"] if value > stat["max"] else 0
    center = 0 if stat.get("mean") is None else abs(value - stat["mean"])
    return (outside / width) * 0.7 + (center / width) * 0.3


def is_hue_in_circular_range(value: float, start: float, end: float) -> bool:
    v = value % 360
    s = start % 360
    e = end % 360
    if s <= e:
        return s <= v <= e
    return v >= s or v <= e


def hue_range_distance_score(value: float, stat: dict[str, float]) -> float:
    if not stat or stat.get("circular_min") is None or stat.get("circular_max") is None:
        return 99
    start = stat["circular_min"]
    end = stat["circular_max"]
    arc = max(3, stat.get("circular_arc") or hue_distance(start, end))
    inside = is_hue_in_circular_range(value, start, end)
    outside = 0 if inside else min(hue_distance(value, start), hue_distance(value, end))
    center = 0 if stat.get("circular_mean") is None else hue_distance(value, stat["circular_mean"])
    return (outside / arc) * 0.75 + (center / arc) * 0.25


def range_dot_distance(dot: dict[str, Any], range_dot: dict[str, Any]) -> float:
    rgb = dot["correctedRgb"]
    r_distance = numeric_range_distance(rgb["r"], range_dot["r"])
    g_distance = numeric_range_distance(rgb["g"], range_dot["g"])
    b_distance = numeric_range_distance(rgb["b"], range_dot["b"])
    hue_score = hue_range_distance_score(dot["hsv"]["h"], range_dot["hue"])
    return r_distance * 0.35 + hue_score * 0.45 + g_distance * 0.1 + b_distance * 0.1


def range_stage_distance(sample: dict[str, Any], gas_data: dict[str, Any], stage_name: str) -> float:
    total = 0.0
    count = 0
    for i in range(3):
        range_dot = gas_data.get(stage_name, {}).get(str(i + 1))
        if not range_dot:
            continue
        total += range_dot_distance(sample[stage_name][i], range_dot)
        count += 1
    return total / count if count else 999


def range_transition_distance(sample: dict[str, Any], gas_data: dict[str, Any]) -> float:
    total = 0.0
    count = 0
    for i in range(3):
        fumed_range = gas_data.get("fumed", {}).get(str(i + 1))
        after_range = gas_data.get("after", {}).get(str(i + 1))
        if not fumed_range or not after_range:
            continue
        sample_delta = {
            "r": sample["after"][i]["correctedRgb"]["r"] - sample["fumed"][i]["correctedRgb"]["r"],
            "g": sample["after"][i]["correctedRgb"]["g"] - sample["fumed"][i]["correctedRgb"]["g"],
            "b": sample["after"][i]["correctedRgb"]["b"] - sample["fumed"][i]["correctedRgb"]["b"],
            "h": signed_hue_delta(sample["fumed"][i]["hsv"]["h"], sample["after"][i]["hsv"]["h"]),
        }
        range_delta = {
            "r": after_range["r"]["mean"] - fumed_range["r"]["mean"],
            "g": after_range["g"]["mean"] - fumed_range["g"]["mean"],
            "b": after_range["b"]["mean"] - fumed_range["b"]["mean"],
            "h": signed_hue_delta(fumed_range["hue"]["circular_mean"], after_range["hue"]["circular_mean"]),
        }
        rgb_distance = math.sqrt(
            ((sample_delta["r"] - range_delta["r"]) / 255) ** 2
            + ((sample_delta["g"] - range_delta["g"]) / 255) ** 2
            + ((sample_delta["b"] - range_delta["b"]) / 255) ** 2
        )
        hue_score = min(abs(sample_delta["h"] - range_delta["h"]), 360 - abs(sample_delta["h"] - range_delta["h"])) / 180
        total += rgb_distance * 0.65 + hue_score * 0.35
        count += 1
    return total / count if count else 999


def range_fingerprint_distance(sample: dict[str, Any], gas_data: dict[str, Any]) -> float:
    return (
        range_stage_distance(sample, gas_data, "fumed") * 0.4
        + range_stage_distance(sample, gas_data, "after") * 0.4
        + range_transition_distance(sample, gas_data) * 0.2
    )


def rank_range_stage(sample: dict[str, Any], db: dict[str, Any], stage_name: str) -> list[dict[str, Any]]:
    return sorted(
        [
            {"gas": gas, "distance": range_stage_distance(sample, gas_data, stage_name)}
            for gas, gas_data in db["gases"].items()
        ],
        key=lambda item: item["distance"],
    )


def rank_range_gases(sample: dict[str, Any], db: dict[str, Any]) -> list[dict[str, Any]]:
    return sorted(
        [
            {"gas": gas, "distance": range_fingerprint_distance(sample, gas_data)}
            for gas, gas_data in db["gases"].items()
        ],
        key=lambda item: item["distance"],
    )


def validate_range_pair(sample: dict[str, Any], db: dict[str, Any], result_type: str = "") -> dict[str, Any]:
    ranked = rank_range_gases(sample, db)
    fumed_ranked = rank_range_stage(sample, db, "fumed")
    after_ranked = rank_range_stage(sample, db, "after")
    fumed_best = fumed_ranked[0] if fumed_ranked else None
    after_best = after_ranked[0] if after_ranked else None
    combined_best = ranked[0] if ranked else None
    if not fumed_best or not after_best or not combined_best:
        return {"valid": False, "reason": "两个阶段没有都匹配到有效标准范围。", "ranked": ranked}
    transition_distance = range_transition_distance(sample, db["gases"][combined_best["gas"]])
    result = {
        "ranked": ranked,
        "fumed_best": fumed_best,
        "after_best": after_best,
        "combined_best": combined_best,
        "transition_distance": transition_distance,
    }
    combined_after_distance = range_stage_distance(sample, db["gases"][combined_best["gas"]], "after")
    if fumed_best["gas"] != after_best["gas"]:
        if (
            result_type == "single"
            and fumed_best["gas"] == combined_best["gas"]
            and fumed_best["distance"] <= SINGLE_NEAR_TIE_FUMED_MAX
            and combined_after_distance <= SINGLE_NEAR_TIE_AFTER_MAX
            and combined_best["distance"] <= SINGLE_NEAR_TIE_PAIR_MAX
            and transition_distance <= SINGLE_NEAR_TIE_TRANSITION_MAX
            and combined_after_distance - after_best["distance"] <= SINGLE_NEAR_TIE_MARGIN
        ):
            return {
                **result,
                "valid": True,
                "reason": "",
                "after_distance": combined_after_distance,
                "near_tie": True,
            }
        return {
            **result,
            "valid": False,
            "reason": f"熏蒸中更接近 {fumed_best['gas']}，空气后更接近 {after_best['gas']}，不满足强相关配对。",
        }
    if combined_best["gas"] != fumed_best["gas"]:
        return {
            **result,
            "valid": False,
            "reason": f"两个单阶段指向 {fumed_best['gas']}，但综合指纹更接近 {combined_best['gas']}，配对关系不稳定。",
        }
    if (
        fumed_best["distance"] > STRICT_STAGE_MAX_DISTANCE
        or after_best["distance"] > STRICT_STAGE_MAX_DISTANCE
        or combined_best["distance"] > STRICT_PAIR_MAX_DISTANCE
        or transition_distance > STRICT_TRANSITION_MAX_DISTANCE
    ):
        return {
            **result,
            "valid": False,
            "reason": (
                f"两阶段都接近 {combined_best['gas']}，但超过阈值："
                f"熏蒸中 {fumed_best['distance']:.3f}，空气后 {after_best['distance']:.3f}，"
                f"综合 {combined_best['distance']:.3f}，变化量 {transition_distance:.3f}。"
            ),
        }
    return {**result, "valid": True, "reason": ""}


def validate_mixed_joint_candidate(
    sample: dict[str, Any],
    mixed_db: dict[str, Any],
    strict_result: dict[str, Any],
    single_result: dict[str, Any],
) -> dict[str, Any]:
    ranked = strict_result.get("ranked") or []
    combined_best = ranked[0] if ranked else None
    second_best = ranked[1] if len(ranked) > 1 else None
    if not combined_best or combined_best["gas"] not in mixed_db["gases"]:
        return strict_result
    gas_data = mixed_db["gases"][combined_best["gas"]]
    fumed_ranked = rank_range_stage(sample, mixed_db, "fumed")
    after_ranked = rank_range_stage(sample, mixed_db, "after")
    fumed_distance = range_stage_distance(sample, gas_data, "fumed")
    after_distance = range_stage_distance(sample, gas_data, "after")
    transition_distance = range_transition_distance(sample, gas_data)
    margin = second_best["distance"] - combined_best["distance"] if second_best else 999
    single_best = single_result.get("combined_best") or {}
    single_distance = single_best.get("distance", 999)
    passes_joint_check = (
        fumed_distance <= STRICT_STAGE_MAX_DISTANCE
        and after_distance <= STRICT_STAGE_MAX_DISTANCE
        and combined_best["distance"] <= MIXED_JOINT_MAX_DISTANCE
        and transition_distance <= STRICT_TRANSITION_MAX_DISTANCE
        and margin >= MIXED_JOINT_MIN_MARGIN
        and combined_best["distance"] <= single_distance * MIXED_JOINT_SINGLE_DOMINANCE
    )
    if not passes_joint_check:
        return strict_result
    return {
        **strict_result,
        "valid": True,
        "reason": "",
        "combined_best": combined_best,
        "fumed_best": fumed_ranked[0] if fumed_ranked else None,
        "after_best": after_ranked[0] if after_ranked else None,
        "transition_distance": transition_distance,
        "fumed_distance": fumed_distance,
        "after_distance": after_distance,
        "margin": margin,
        "single_distance": single_distance,
        "joint_mode": True,
    }


def choose_result(sample: dict[str, Any], single_db: dict[str, Any], mixed_db: dict[str, Any]) -> dict[str, Any]:
    single_checked = validate_range_pair(sample, single_db, "single")
    single_checked["type"] = "single"
    mixed_checked = validate_range_pair(sample, mixed_db, "mixed")
    mixed_checked["type"] = "mixed"
    if not mixed_checked["valid"]:
        mixed_checked = validate_mixed_joint_candidate(sample, mixed_db, mixed_checked, single_checked)
        mixed_checked["type"] = "mixed"
    candidates = [single_checked, mixed_checked]
    valid = [item for item in candidates if item["valid"]]
    if not valid:
        best_candidate = min(
            candidates,
            key=lambda item: item.get("combined_best", {}).get("distance", 999),
        )
        return {
            "valid": False,
            "type": "",
            "gas": "",
            "distance": "",
            "reason": "；".join(item.get("reason", "") for item in candidates if item.get("reason")),
            "single": candidates[0],
            "mixed": candidates[1],
            "best_rejected_type": best_candidate["type"],
            "best_rejected_gas": best_candidate.get("combined_best", {}).get("gas", ""),
        }
    best = min(valid, key=lambda item: item["combined_best"]["distance"])
    return {
        "valid": True,
        "type": best["type"],
        "gas": best["combined_best"]["gas"],
        "distance": best["combined_best"]["distance"],
        "reason": "",
        "single": candidates[0],
        "mixed": candidates[1],
    }


def pair_stage_files(folder: Path) -> tuple[Path, Path, str]:
    files = sorted([path for path in folder.iterdir() if path.is_file()], key=lambda p: p.name)
    image_files = [path for path in files if path.suffix.lower() in {".png", ".jpg", ".jpeg", ".bmp", ".webp"}]
    fumed = next((path for path in image_files if path.stem == "1"), None)
    after = next((path for path in image_files if path.stem == "2"), None)
    if fumed and after:
        return fumed, after, "1/2"
    if len(image_files) >= 2:
        return image_files[0], image_files[1], "filename_sort_fallback"
    raise ValueError(f"图片数量不足：{len(image_files)}")


def expected_type(folder_name: str) -> str:
    return "mixed" if "+" in folder_name else "single"


def is_correct(expected: str, predicted: str, expected_kind: str, predicted_kind: str) -> bool:
    if not predicted:
        return False
    if expected_kind != predicted_kind:
        return False
    return canonical_key(expected) == canonical_key(predicted)


def compact_spots(spots: list[Spot]) -> str:
    return " | ".join(f"{i + 1}:({spot.x:.1f},{spot.y:.1f}) r{spot.radius:.1f}" for i, spot in enumerate(spots))


def top3_text(result: dict[str, Any]) -> str:
    ranked = result.get("ranked") or []
    return " | ".join(f"{item['gas']}:{item['distance']:.3f}" for item in ranked[:3])


def main() -> None:
    single_db = json.loads(SINGLE_DB_PATH.read_text(encoding="utf-8"))
    mixed_db = json.loads(MIXED_DB_PATH.read_text(encoding="utf-8"))
    rows: list[dict[str, Any]] = []

    for folder in sorted([path for path in TEST_DIR.iterdir() if path.is_dir()], key=lambda p: p.name):
        row: dict[str, Any] = {
            "folder": folder.name,
            "expected_type": expected_type(folder.name),
            "expected": folder.name,
            "expected_canonical": canonical_key(folder.name),
            "status": "",
            "predicted_type": "",
            "predicted": "",
            "predicted_canonical": "",
            "correct": "NO",
            "distance": "",
            "reason": "",
            "file_pairing": "",
            "fumed_file": "",
            "after_file": "",
            "fumed_spots": "",
            "after_spots": "",
            "single_top3": "",
            "mixed_top3": "",
        }
        try:
            fumed_path, after_path, pairing = pair_stage_files(folder)
            row.update(
                {
                    "file_pairing": pairing,
                    "fumed_file": fumed_path.name,
                    "after_file": after_path.name,
                }
            )
            fumed_fp, fumed_spots = extract_stage_fingerprint(fumed_path)
            after_fp, after_spots = extract_stage_fingerprint(after_path)
            row["fumed_spots"] = compact_spots(fumed_spots)
            row["after_spots"] = compact_spots(after_spots)
            sample = {"fumed": fumed_fp, "after": after_fp}
            result = choose_result(sample, single_db, mixed_db)
            row["single_top3"] = top3_text(result["single"])
            row["mixed_top3"] = top3_text(result["mixed"])
            row["status"] = "recognized" if result["valid"] else "unrecognized"
            row["predicted_type"] = result["type"]
            row["predicted"] = result["gas"]
            row["predicted_canonical"] = canonical_key(result["gas"]) if result["gas"] else ""
            row["distance"] = f"{result['distance']:.4f}" if isinstance(result["distance"], (float, int)) else ""
            if result["valid"]:
                row["correct"] = "YES" if is_correct(folder.name, result["gas"], row["expected_type"], result["type"]) else "NO"
                if row["correct"] == "NO":
                    row["reason"] = "通过强配对但预测类别/组分与文件夹名称不一致。"
            else:
                row["reason"] = result["reason"]
                if result.get("best_rejected_gas"):
                    row["predicted_type"] = result.get("best_rejected_type", "")
                    row["predicted"] = result.get("best_rejected_gas", "")
                    row["predicted_canonical"] = canonical_key(row["predicted"])
        except Exception as exc:
            row["status"] = "error"
            row["reason"] = str(exc)
        rows.append(row)

    fieldnames = list(rows[0].keys()) if rows else []
    with CSV_REPORT.open("w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)
    JSON_REPORT.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")

    total = len(rows)
    correct = sum(1 for row in rows if row["correct"] == "YES")
    recognized = sum(1 for row in rows if row["status"] == "recognized")
    unrecognized = sum(1 for row in rows if row["status"] == "unrecognized")
    errors = sum(1 for row in rows if row["status"] == "error")
    print(f"total={total} recognized={recognized} correct={correct} unrecognized={unrecognized} errors={errors}")
    for row in rows:
        if row["correct"] != "YES":
            print(
                f"{row['folder']}: status={row['status']} expected={row['expected_canonical']} "
                f"predicted={row['predicted_canonical']} reason={row['reason']}"
            )
    print(f"csv={CSV_REPORT}")
    print(f"json={JSON_REPORT}")


if __name__ == "__main__":
    main()
