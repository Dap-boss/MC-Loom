"""Package the Java entity layer dataset and matching local vanilla textures."""
from argparse import ArgumentParser
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile
import json

from build_offline import PACKS

parser = ArgumentParser()
parser.add_argument("layers", type=Path, help="minecraft-entity-models 26.1.2 branch ZIP")
parser.add_argument("client", type=Path, help="Matching vanilla client JAR")
parser.add_argument("chinese", type=Path, help="Matching official zh_cn.json client language asset")
args = parser.parse_args()
lang = json.loads(args.chinese.read_bytes())
special_names = {
    "armor_stand_small": "小型盔甲架", "bed_foot": "床尾", "bed_head": "床头",
    "bee_stinger": "蜜蜂尾刺", "copper_golem_running": "奔跑的铜傀儡",
    "copper_golem_sitting": "坐着的铜傀儡", "copper_golem_star": "摆星形姿势的铜傀儡",
    "decorated_pot_base": "饰纹陶罐底座", "decorated_pot_sides": "饰纹陶罐侧面",
    "double_chest_left": "大箱子（左半）", "double_chest_right": "大箱子（右半）",
    "dragon_skull": "龙首", "elytra_baby": "鞘翅（幼年生物佩戴尺寸）", "happy_ghast_harness": "快乐恶魂挽具",
    "happy_ghast_ropes": "快乐恶魂系绳", "happy_ghast_baby_harness": "幼年快乐恶魂挽具",
    "happy_ghast_baby_ropes": "幼年快乐恶魂系绳", "horse_armor": "马铠", "nautilus_armor": "鹦鹉螺铠",
    "player_slim": "玩家（纤细手臂）", "pufferfish_big": "河豚（完全膨胀）",
    "pufferfish_medium": "河豚（半膨胀）", "pufferfish_small": "河豚（未膨胀）",
    "spin_attack": "旋转攻击", "standing_banner": "立式旗帜", "wall_banner": "壁挂旗帜",
    "undead_horse_armor": "亡灵马铠", "zombie_nautilus_coral": "僵尸鹦鹉螺（珊瑚）",
}


def chinese_name(id):
    if id in special_names:
        return special_names[id]
    for kind in ("entity", "block", "item"):
        if key := lang.get(f"{kind}.minecraft.{id}"):
            return key
    for suffix, label in (("_no_hat", "（无帽）"), ("_baby", "（幼年）"), ("_large", "（大型）"), ("_small", "（小型）")):
        if id.endswith(suffix):
            return chinese_name(id.removesuffix(suffix)) + label
    for prefix, label in (("cold_", "（寒带）"), ("warm_", "（暖带）")):
        if id.startswith(prefix):
            return chinese_name(id.removeprefix(prefix)) + label
    if "/" in id:
        parts = id.split("/")
        if parts[0] in ("boat", "chest_boat"):
            wood = parts[-1]
            item = ("chest_raft" if parts[0] == "chest_boat" else "raft") if wood == "bamboo" else parts[0]
            return lang[f"item.minecraft.{wood}_{item}"]
        if parts[0] == "sign":
            return lang[f"block.minecraft.{parts[-1]}_sign"] + ("（壁挂）" if parts[1] == "wall" else "（立式）")
        if parts[0] == "hanging_sign":
            placement = {"wall": "壁挂", "ceiling": "悬挂", "ceiling_middle": "居中悬挂"}[parts[2]]
            return lang[f"block.minecraft.{parts[1]}_hanging_sign"] + "（" + placement + "）"
    raise ValueError(f"Missing Chinese entity name: {id}")

with ZipFile(args.layers) as layers, ZipFile(args.client) as client, ZipFile(
        PACKS / "java-entity-preview.zip", "w", ZIP_DEFLATED, compresslevel=9) as out:
    models = {}
    for name in layers.namelist():
        path = name.split("/", 1)[-1]
        if not path.startswith("minecraft/") or not path.endswith(".json") or path.endswith("/_list.json"):
            continue
        model = json.loads(layers.read(name))
        if model.get("layers"):
            models[model["id"]] = model
    if not models:
        raise ValueError("No entity model layers found in source ZIP")
    out.writestr("models.json", json.dumps(models, separators=(",", ":")))
    names = {id: chinese_name(id.split(":", 1)[1]) for id in models}
    out.writestr("names.json", json.dumps({id: name for id, name in names.items() if name}, ensure_ascii=False))
    textures = set()
    for model in models.values():
        for layer in [*model["layers"].values(), *model.get("passes", [])]:
            location = layer.get("textureLocation")
            if location:
                ns, path = location.split(":", 1)
                textures.add(f"assets/{ns}/{path}")
    labels = {}
    for name in client.namelist():
        if name.endswith(".png") and (name in textures or name.startswith("assets/minecraft/textures/entity/")):
            out.writestr(name, client.read(name))
            folder, stem = name.split("/")[-2], Path(name).stem
            if folder == "banner":
                label = lang.get(f"block.minecraft.banner.{stem}.white", "").removeprefix("白色")
            elif folder == "decorated_pot" and stem.endswith("_pottery_pattern"):
                label = lang.get("item.minecraft." + stem.replace("_pottery_pattern", "_pottery_sherd"), "")
                if label:
                    label = label.removesuffix("陶片") + "纹饰"
            elif folder == "bed":
                label = lang.get(f"block.minecraft.{stem}_bed", "")
            else:
                label = ""
            if label:
                labels[name] = label
    out.writestr("texture-labels.json", json.dumps(labels, ensure_ascii=False))
    print(f"{len(models)} model IDs, {len(out.namelist()) - 3} textures")
