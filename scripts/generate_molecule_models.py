import json
from pathlib import Path


ROOT = Path(r"E:\董博士气体响应")
SOURCE = ROOT / "溶剂分子结构"
OUTPUT = ROOT / "molecule_models.js"

NAME_MAP = {
    "THF": "THF.mol",
    "丙酮": "丙酮.mol",
    "乙腈": "乙腈.mol",
    "乙醚": "乙醚.mol",
    "二氯甲烷": "DCM.mol",
    "氯仿": "氯仿.mol",
    "甲苯": "甲苯.mol",
    "甲醇": "甲醇.mol",
}


def parse_mol(path):
    lines = path.read_text(encoding="utf-8", errors="ignore").splitlines()
    counts_line_index = None
    for index, line in enumerate(lines):
        if "V2000" in line:
            counts_line_index = index
            break
    if counts_line_index is None:
        raise ValueError(f"Cannot find V2000 counts line in {path}")

    counts = lines[counts_line_index]
    atom_count = int(counts[0:3])
    bond_count = int(counts[3:6])
    atom_lines = lines[counts_line_index + 1: counts_line_index + 1 + atom_count]
    bond_lines = lines[counts_line_index + 1 + atom_count: counts_line_index + 1 + atom_count + bond_count]

    atoms = []
    for line in atom_lines:
        atoms.append({
            "x": float(line[0:10]),
            "y": float(line[10:20]),
            "z": float(line[20:30]),
            "element": line[31:34].strip(),
        })

    bonds = []
    for line in bond_lines:
        bonds.append({
            "a": int(line[0:3]) - 1,
            "b": int(line[3:6]) - 1,
            "order": int(line[6:9]),
        })

    return {
        "source": path.name,
        "atoms": atoms,
        "bonds": bonds,
    }


def main():
    models = {}
    for gas_name, file_name in NAME_MAP.items():
        models[gas_name] = parse_mol(SOURCE / file_name)

    content = "window.MOLECULE_MODELS = "
    content += json.dumps(models, ensure_ascii=False, indent=2)
    content += ";\n"
    OUTPUT.write_text(content, encoding="utf-8")
    print(f"models={len(models)}")
    print(f"output={OUTPUT}")


if __name__ == "__main__":
    main()
