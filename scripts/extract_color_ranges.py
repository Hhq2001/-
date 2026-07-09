import argparse
import csv
import json
import math
from datetime import datetime
from pathlib import Path

from PIL import Image


IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".bmp", ".tif", ".tiff", ".webp"}
STAGE_NAMES = {
    "熏": "fumed",
    "熏后": "after",
}


def rgb_to_hue(r, g, b):
    r /= 255.0
    g /= 255.0
    b /= 255.0
    mx = max(r, g, b)
    mn = min(r, g, b)
    diff = mx - mn
    if diff == 0:
        return 0.0
    if mx == r:
        hue = (60.0 * ((g - b) / diff) + 360.0) % 360.0
    elif mx == g:
        hue = 60.0 * ((b - r) / diff) + 120.0
    else:
        hue = 60.0 * ((r - g) / diff) + 240.0
    return hue


def circular_mean_hue(values):
    if not values:
        return None
    sin_sum = sum(math.sin(math.radians(v)) for v in values)
    cos_sum = sum(math.cos(math.radians(v)) for v in values)
    angle = math.degrees(math.atan2(sin_sum / len(values), cos_sum / len(values)))
    return angle % 360.0


def hue_range(values):
    """Return the smallest circular arc containing all hue values."""
    if not values:
        return None, None, 0.0
    if len(values) == 1:
        v = values[0] % 360.0
        return v, v, 0.0
    sorted_values = sorted(v % 360.0 for v in values)
    gaps = []
    for idx, value in enumerate(sorted_values):
        nxt = sorted_values[(idx + 1) % len(sorted_values)]
        if idx == len(sorted_values) - 1:
            nxt += 360.0
        gaps.append((nxt - value, idx))
    largest_gap, gap_idx = max(gaps)
    start = sorted_values[(gap_idx + 1) % len(sorted_values)]
    end = sorted_values[gap_idx]
    arc = 360.0 - largest_gap
    return start % 360.0, end % 360.0, arc


def stats(values):
    values = list(values)
    if not values:
        return {"min": None, "max": None, "mean": None, "std": None}
    mean = sum(values) / len(values)
    variance = sum((v - mean) ** 2 for v in values) / len(values)
    return {
        "min": round(min(values), 3),
        "max": round(max(values), 3),
        "mean": round(mean, 3),
        "std": round(math.sqrt(variance), 3),
    }


def measure_image(path):
    with Image.open(path) as image:
        rgba = image.convert("RGBA")
        pixels = rgba.getdata()
        r_sum = g_sum = b_sum = weight_sum = 0.0
        for r, g, b, a in pixels:
            if a == 0:
                continue
            weight = a / 255.0
            r_sum += r * weight
            g_sum += g * weight
            b_sum += b * weight
            weight_sum += weight
        if weight_sum == 0:
            raise ValueError(f"No visible pixels: {path}")
        r = r_sum / weight_sum
        g = g_sum / weight_sum
        b = b_sum / weight_sum
        return {
            "file": path.name,
            "width": rgba.width,
            "height": rgba.height,
            "r": round(r, 3),
            "g": round(g, 3),
            "b": round(b, 3),
            "hue": round(rgb_to_hue(r, g, b), 3),
        }


def image_files(folder):
    return sorted(
        [p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS],
        key=lambda p: p.name,
    )


def build_database(base_dir):
    base_dir = Path(base_dir)
    gases = [p for p in base_dir.iterdir() if p.is_dir()]
    database = {
        "version": 1,
        "type": "voc_color_range_database",
        "source_dir": str(base_dir),
        "created_at": datetime.now().isoformat(timespec="seconds"),
        "stage_map": STAGE_NAMES,
        "gases": {},
        "warnings": [],
    }

    for gas_dir in sorted(gases, key=lambda p: p.name):
        gas_data = {}
        for source_stage, stage_key in STAGE_NAMES.items():
            stage_dir = gas_dir / source_stage
            if not stage_dir.exists():
                database["warnings"].append(f"Missing stage folder: {stage_dir}")
                continue
            stage_data = {}
            for dot in ("1", "2", "3"):
                dot_dir = stage_dir / dot
                if not dot_dir.exists():
                    database["warnings"].append(f"Missing dot folder: {dot_dir}")
                    continue
                measurements = [measure_image(path) for path in image_files(dot_dir)]
                if not measurements:
                    database["warnings"].append(f"No images in: {dot_dir}")
                    continue
                hues = [m["hue"] for m in measurements]
                hue_min, hue_max, hue_arc = hue_range(hues)
                stage_data[dot] = {
                    "count": len(measurements),
                    "r": stats(m["r"] for m in measurements),
                    "g": stats(m["g"] for m in measurements),
                    "b": stats(m["b"] for m in measurements),
                    "hue": {
                        **stats(hues),
                        "circular_min": round(hue_min, 3),
                        "circular_max": round(hue_max, 3),
                        "circular_mean": round(circular_mean_hue(hues), 3),
                        "circular_arc": round(hue_arc, 3),
                    },
                    "samples": measurements,
                }
            gas_data[stage_key] = stage_data
        database["gases"][gas_dir.name] = gas_data
    return database


def write_csv(database, output_path):
    rows = []
    for gas, gas_data in database["gases"].items():
        for stage_key, stage_data in gas_data.items():
            for dot, dot_data in stage_data.items():
                rows.append({
                    "gas": gas,
                    "stage": stage_key,
                    "dot": dot,
                    "count": dot_data["count"],
                    "r_min": dot_data["r"]["min"],
                    "r_max": dot_data["r"]["max"],
                    "r_mean": dot_data["r"]["mean"],
                    "r_std": dot_data["r"]["std"],
                    "g_min": dot_data["g"]["min"],
                    "g_max": dot_data["g"]["max"],
                    "g_mean": dot_data["g"]["mean"],
                    "g_std": dot_data["g"]["std"],
                    "b_min": dot_data["b"]["min"],
                    "b_max": dot_data["b"]["max"],
                    "b_mean": dot_data["b"]["mean"],
                    "b_std": dot_data["b"]["std"],
                    "hue_min": dot_data["hue"]["min"],
                    "hue_max": dot_data["hue"]["max"],
                    "hue_mean": dot_data["hue"]["mean"],
                    "hue_std": dot_data["hue"]["std"],
                    "hue_circular_min": dot_data["hue"]["circular_min"],
                    "hue_circular_max": dot_data["hue"]["circular_max"],
                    "hue_circular_mean": dot_data["hue"]["circular_mean"],
                    "hue_circular_arc": dot_data["hue"]["circular_arc"],
                })

    with Path(output_path).open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0].keys()) if rows else [])
        writer.writeheader()
        writer.writerows(rows)


def write_js(database, output_path, variable_name):
    content = f"window.{variable_name} = "
    content += json.dumps(database, ensure_ascii=False, indent=2)
    content += ";\n"
    Path(output_path).write_text(content, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description="Extract RGB/Hue ranges from VOC color images.")
    parser.add_argument("--base", default=r"E:\董博士气体响应\机器学习图片(1)\20260616")
    parser.add_argument("--json", default=r"E:\董博士气体响应\voc_color_range_database.json")
    parser.add_argument("--csv", default=r"E:\董博士气体响应\voc_color_range_summary.csv")
    parser.add_argument("--js", default=r"E:\董博士气体响应\voc_color_range_database.js")
    parser.add_argument("--js-var", default="VOC_RANGE_DATABASE")
    args = parser.parse_args()

    database = build_database(args.base)
    Path(args.json).write_text(json.dumps(database, ensure_ascii=False, indent=2), encoding="utf-8")
    write_csv(database, args.csv)
    write_js(database, args.js, args.js_var)
    print(f"gases={len(database['gases'])}")
    print(f"json={args.json}")
    print(f"csv={args.csv}")
    print(f"js={args.js}")
    if database["warnings"]:
        print("warnings:")
        for warning in database["warnings"]:
            print(f"- {warning}")


if __name__ == "__main__":
    main()
