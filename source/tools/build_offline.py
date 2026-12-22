"""Build MC Loom's single-file release from its local libraries and asset archives."""
import base64
import io
import re
from loom_theme import STYLE, navigation
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
PACKS = ROOT / "assets/packs"
PREVIEW = ROOT.parent / "preview"
OUTPUT = PREVIEW / "MC-Loom-offline.html"


def payload(path):
    return re.search(r'=\s*"([A-Za-z0-9+/=]+)";', path.read_text(encoding="utf-8-sig"))[1]


def keep_base_asset(path):
    if any(path.startswith("assets/minecraft/textures/" + folder + "/")
           for folder in ("gui", "block", "item", "mob_effect", "font", "colormap")):
        return True
    return path.startswith(("assets/minecraft/textures/entity/enchanting_table_book.png",
                            "assets/minecraft/textures/entity/enchantment/enchanting_table_book.png"))


def asset_archive():
    archive = io.BytesIO()
    seen = set()
    with ZipFile(archive, "w", ZIP_DEFLATED, compresslevel=9) as out:
        for filename in ("vanilla_26.4_offline.js", "vanilla-material-catalog.js", "vanilla-material-models.js"):
            with ZipFile(io.BytesIO(base64.b64decode(payload(PACKS / filename)))) as source:
                for path in source.namelist():
                    if path.endswith("/") or path in seen:
                        continue
                    if filename == "vanilla_26.4_offline.js" and not keep_base_asset(path):
                        continue
                    out.writestr(path, source.read(path))
                    seen.add(path)
        out.write(ROOT / "data/version-profiles.json", "data/version-profiles.json")
    return base64.b64encode(archive.getvalue()).decode("ascii")


def inline_script(source):
    return "<script>\n" + re.sub(r"</script", r"<\\/script", source, flags=re.I) + "\n</script>"


def build():
    page = (ROOT / "index.html").read_text(encoding="utf-8")
    page = re.sub(r"^\s*<script>window\.(?:JSZip|PIXI|THREE).*?</script>\n", "\n", page, flags=re.M)
    page = page.replace(navigation("容器预览", "../preview/"), navigation("容器预览"), 1)
    archive = asset_archive()
    def replace(match):
        file = ROOT / match[1]
        if file.name == "vanilla_26.4_offline.js":
            return inline_script('window.mcLoomStandalone = true;\nwindow.mcLoomVanillaZipBase64 = "' + archive + '";')
        if file.name == "vanilla-material-models.js":
            return ""
        source = file.read_text(encoding="utf-8-sig")
        if file.name == "vanilla-material-catalog.js":
            source = re.sub(r"^window\.mcLoomMaterialTextures = .*?;\s*$", "", source, flags=re.M)
        return inline_script(source)
    page = page.replace('<link rel="stylesheet" href="assets/loom-theme.css">', STYLE, 1)
    page = re.sub(r'<script src="([^"]+)"></script>', replace, page)
    page = page.replace("<head>", """<head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; object-src 'none'">""", 1)
    page = re.sub(r'(<select id="fallbackVersionSel">).*?(</select>)',
                  r'\1<option value="local" selected>本地原版 26.4</option>\2', page)
    PREVIEW.mkdir(exist_ok=True)
    OUTPUT.write_text(page, encoding="utf-8")
    print(f"{OUTPUT.name}: {OUTPUT.stat().st_size:,} bytes")


if __name__ == "__main__":
    build()
