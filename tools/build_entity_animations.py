"""Package keyframes from the model catalog's Java 26.1.2 archive."""
import json
from pathlib import Path
from sys import argv
from zipfile import ZIP_DEFLATED, ZipFile

with ZipFile("assets/packs/java-entity-preview.zip") as assets:
    models = json.loads(assets.read("models.json"))

with ZipFile(Path(argv[1])) as source:
    animations = {}
    for name in source.namelist():
        if "/animations/minecraft/" not in name or not name.endswith(".json") or name.endswith("/_list.json"):
            continue
        entry = json.loads(source.read(name))
        if entry["id"] in models and entry["animations"]:
            animations[entry["id"]] = entry["animations"]
    if "minecraft:bell" not in animations:
        raise ValueError("Expected the matching Java 26.1.2 animation archive")

with ZipFile("assets/packs/java-entity-animations.zip", "w", ZIP_DEFLATED, compresslevel=9) as out:
    out.writestr("animations.json", json.dumps(animations, separators=(",", ":")))
print(f"{sum(map(len, animations.values()))} clips across {len(animations)} models")
