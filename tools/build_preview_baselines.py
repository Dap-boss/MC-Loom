"""Collect optional built-in examples from a local vanilla client JAR."""
from pathlib import Path
from sys import argv
from zipfile import ZIP_DEFLATED, ZipFile

with ZipFile(argv[1]) as client:
    for mode in ("textures", "shaders", "files"):
        with ZipFile(Path("assets/packs") / f"java-{mode}-preview.zip", "w", ZIP_DEFLATED) as out:
            for path in client.namelist():
                if not path.startswith("assets/minecraft/") or path.endswith("/"):
                    continue
                relative = path.removeprefix("assets/minecraft/")
                if mode == "textures":
                    match = relative.startswith("textures/") and path.endswith((".png", ".png.mcmeta"))
                elif mode == "shaders":
                    match = relative.startswith(("shaders/", "post_effect/"))
                else:
                    match = relative.startswith(("models/", "blockstates/", "items/", "atlases/", "equipment/")) and path.endswith(".json")
                if match:
                    out.writestr(path, client.read(path))
