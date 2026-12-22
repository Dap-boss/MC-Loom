"""Pack the Java 26.4 font assets used by the standalone preview."""
import hashlib
import json
from pathlib import Path
from sys import argv
from urllib.request import urlopen
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(argv[1])
index = json.loads((root / "index.json").read_bytes())["objects"]
with ZipFile(root / "client.jar") as client, ZipFile("assets/packs/java-font-preview.zip", "w", ZIP_DEFLATED) as output:
    assets = {name: client.read(name) for name in client.namelist()
              if not name.endswith("/") and name.startswith(("assets/minecraft/font/", "assets/minecraft/textures/font/"))}
    for name, entry in index.items():
        if not name.startswith("minecraft/font/"):
            continue
        digest = entry["hash"]
        cache = root / digest
        if not cache.exists():
            with urlopen(f"https://resources.download.minecraft.net/{digest[:2]}/{digest}", timeout=30) as response:
                cache.write_bytes(response.read())
        data = cache.read_bytes()
        if hashlib.sha1(data).hexdigest() != digest:
            raise ValueError(f"Asset checksum failed: {name}")
        assets["assets/" + name] = data
    for name, data in assets.items():
        output.writestr(name, data)
    print(len(assets), "font assets")
