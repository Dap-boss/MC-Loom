"""Build the offline Block Preview from official Java blockstate JSON and local assets."""
from argparse import ArgumentParser
from base64 import b64decode, b64encode
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile
import json
import re
from build_offline import PREVIEW, ROOT, asset_archive, inline_script
from loom_theme import theme_page

parser = ArgumentParser()
parser.add_argument("client", type=Path)
args = parser.parse_args()
buffer = BytesIO()
with ZipFile(BytesIO(b64decode(asset_archive()))) as base, ZipFile(args.client) as client, ZipFile(buffer, "w", ZIP_DEFLATED, compresslevel=9) as out:
    for name in base.namelist():
        out.writestr(name, base.read(name))
    prefix = "assets/minecraft/blockstates/"
    files = [name for name in client.namelist() if name.startswith(prefix) and name.endswith(".json")]
    for name in files:
        out.writestr(name, client.read(name))
    bubble = "assets/minecraft/textures/particle/bubble.png"
    if bubble not in base.namelist() and bubble in client.namelist():
        out.writestr(bubble, client.read(bubble))
    lang = json.loads(client.read("assets/minecraft/lang/en_us.json"))
    catalog = (ROOT / "assets/packs/vanilla-material-catalog.js").read_text(encoding="utf-8")
    rows = json.loads(re.search(r"mcLoomMaterials = (\[.*\]);", catalog)[1])[1]
    chinese = {row[0]: row[6] for row in rows if row[6]}
    out.writestr("data/block-preview.json", json.dumps(
        {id: chinese.get(id) or lang.get("block.minecraft." + id, id) for id in sorted(Path(n).stem for n in files)},
        separators=(",", ":"), ensure_ascii=False))
template = (ROOT / "tools/block-preview-template.html").read_text(encoding="utf-8-sig")
scripts = "".join(inline_script((ROOT / "assets/libs" / name).read_text(encoding="utf-8-sig"))
                  for name in ("jszip.min.js", "pixi.min.js", "three.min.js", "material-model-preview.js"))
payload = inline_script('window.blockPreviewZip="' + b64encode(buffer.getvalue()).decode("ascii") + '";')
PREVIEW.mkdir(exist_ok=True)
output = PREVIEW / "方块预览.html"
page = template.replace("<!-- BLOCK_PREVIEW_DEPS -->", scripts + payload)
output.write_text(theme_page(page, "方块预览"), encoding="utf-8")
print(f"{output.name}: {output.stat().st_size:,} bytes")
