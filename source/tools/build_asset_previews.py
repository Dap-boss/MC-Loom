from base64 import b64encode
from build_offline import PREVIEW, ROOT, inline_script
from loom_theme import theme_page

template = (ROOT / "tools/asset-preview-template.html").read_text(encoding="utf-8-sig")
library = inline_script((ROOT / "assets/libs/jszip.min.js").read_text(encoding="utf-8-sig"))
def vanilla_script(mode):
    data = (ROOT / f"assets/packs/java-{mode}-preview.zip").read_bytes()
    return inline_script('const vanillaPreviewArchive = "' + b64encode(data).decode("ascii") + '";')


app = inline_script((ROOT / "tools/asset-preview.js").read_text(encoding="utf-8-sig"))
for mode, title in {
    "textures": "贴图预览",
    "entities": "实体预览",
    "skins": "玩家皮肤",
    "fonts": "字体预览",
    "sounds": "声音预览",
    "shaders": "着色器预览",
    "files": "资源文件预览",
}.items():
    if mode == "textures":
        page = (ROOT / "tools/texture-preview.html").read_text(encoding="utf-8-sig")
        script = vanilla_script(mode) + inline_script((ROOT / "tools/texture-preview.js").read_text(encoding="utf-8-sig"))
    elif mode in ("entities", "skins"):
        page = (ROOT / "tools/entity-preview.html").read_text(encoding="utf-8-sig")
        if mode == "skins":
            page = page.replace('<body class="loom-page">', '<body class="loom-page" data-player-skins>')
            page = page.replace('实体预览', '玩家皮肤').replace('实体模型', '玩家皮肤模型')
        entity_assets = b64encode((ROOT / "assets/packs/java-entity-preview.zip").read_bytes()).decode("ascii")
        script = inline_script('const entityAssets = "' + entity_assets + '";')
        script += inline_script((ROOT / "assets/libs/three.min.js").read_text(encoding="utf-8-sig"))
        animations = b64encode((ROOT / "assets/packs/java-entity-animations.zip").read_bytes()).decode("ascii")
        script += inline_script('const entityAnimations = "' + animations + '";')
        for filename in ("entity-motion.js", "entity-preview.js"):
            script += inline_script((ROOT / "tools" / filename).read_text(encoding="utf-8-sig"))
    elif mode == "fonts":
        page = template.replace("__MODE__", mode).replace("__TITLE__", title)
        page = page.replace('<div id="media"></div>', """<label for="fontSample">试写</label>
<textarea id="fontSample" rows="2" maxlength="240" spellcheck="false">Minecraft 123
你好，欢迎来到我的世界！</textarea>
<label for="fontScale">显示大小</label> <input id="fontScale" type="range" min="2" max="6" value="3" step="1">
<div id="media"></div>""", 1)
        page = page.replace('</style>', '\nbody[data-mode="fonts"] #media {display:block} body[data-mode="fonts"] #media canvas {display:block;max-height:none;max-width:100%;object-fit:initial;background:#f7faff;border:1px solid #a7bad2;border-radius:8px} #fontSample {display:block;margin:6px 0 10px}\n</style>', 1)
        page = page.replace('搜索资源路径','搜索字体名称或 ID').replace('文件列表','字体列表')
        packed = b64encode((ROOT / "assets/packs/java-font-preview.zip").read_bytes()).decode("ascii")
        script = inline_script('const vanillaFontArchive = "' + packed + '";') + app
    elif mode == "sounds":
        page = template.replace("__MODE__", mode).replace("__TITLE__", title)
        page = page.replace("media-src blob:;", "media-src blob: https://resources.download.minecraft.net;")
        page = page.replace("</style>", """
body[data-mode="sounds"] #media { display:block; }
.sound-toolbar { display:flex; align-items:center; flex-wrap:wrap; gap:8px; margin:8px 0; }
.sound-player:not(:empty) { margin:8px 0; padding:8px; background:#e7eff9; border-radius:8px; overflow-wrap:anywhere; }
.sound-samples { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,145px),1fr)); gap:8px; }
.sound-sample { display:flex; align-content:start; flex-wrap:wrap; gap:5px; padding:8px; border:1px solid #a7bad2; border-radius:9px; background:#f8fbff; }
.sound-sample strong { flex:0 0 auto; }
.sound-sample .hint { min-width:0; overflow-wrap:anywhere; }
.sound-sample strong + .hint { flex:1 1 45px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.sound-sample button { font-size:13px; }
</style>""", 1)
        page = page.replace('<div class="layout">', '<div class="upload"><label for="localAudio">离线音频文件夹</label><input id="localAudio" type="file" title="游戏的 assets/objects 文件夹" webkitdirectory><output id="localStatus" aria-live="polite"></output></div><div class="layout">', 1)
        page = page.replace('<option value="">全部分类</option>', '<option value="event">声音事件</option><option value="clip">音频文件</option><option value="pack">资源包内容</option><option value="">全部</option>', 1)
        page = page.replace('搜索资源路径', '搜索中文名或声音 ID')
        catalog = (ROOT / "assets/sound-catalog-26.4.json").read_text(encoding="utf-8")
        script = inline_script('const soundCatalog = ' + catalog + ';')
        script += inline_script((ROOT / "tools/sound-preview.js").read_text(encoding="utf-8-sig"))
    else:
        page = template.replace("__MODE__", mode).replace("__TITLE__", title)
        script = vanilla_script(mode) + app
    page = page.replace("<!-- LIBRARY -->", library).replace("<!-- APP -->", script)
    PREVIEW.mkdir(exist_ok=True)
    (PREVIEW / (title + ".html")).write_text(theme_page(page, title), encoding="utf-8")
