"""Build a standalone, offline resource pack inspector without rendering libraries."""
from base64 import b64encode
from io import BytesIO
from zipfile import ZIP_DEFLATED, ZipFile
import re
from build_offline import PREVIEW, ROOT, inline_script
from loom_theme import theme_page

source = (ROOT / "index.html").read_text(encoding="utf-8")
panels = (ROOT / "tools/pack-inspector-panels.html").read_text(encoding="utf-8-sig")
layout = (ROOT / "tools/pack-inspector.css").read_text(encoding="utf-8-sig")
start = source.rindex("    <script>") + len("    <script>")
app = source[start:source.index("</script>", start)]
styles = re.search(r"<style>([\s\S]*?)</style>", source)[1]
profiles = BytesIO()
with ZipFile(profiles, "w", ZIP_DEFLATED) as out:
    out.write(ROOT / "data/version-profiles.json", "data/version-profiles.json")
payload = 'window.mcLoomStandalone=true;window.mcLoomPackInspector=true;window.mcLoomVanillaZipBase64="' + b64encode(profiles.getvalue()).decode("ascii") + '";'
zip_script = (ROOT / "assets/libs/jszip.min.js").read_text(encoding="utf-8-sig")
page = """<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob: data:; connect-src 'none'">
<title>资源包检查</title>
""" + "<style>" + styles + "\n" + layout + """</style>
</head><body class="loom-page"><main class="check-main">
<div class="check-heading"><h1>资源包检查</h1><span id="status" role="status">正在载入…</span></div>
<input type="file" id="packInput" accept=".zip" multiple hidden>
<button id="clearPacksBtn" type="button" hidden>管理材质包</button>
<div id="packStackRow" hidden><div id="packStackList"></div></div>
<div class="check-tabs" role="tablist" aria-label="检查类型">
    <button type="button" id="stackTab" role="tab" aria-selected="true" aria-controls="stackInspection">覆盖关系</button>
    <button type="button" id="testTab" role="tab" aria-selected="false" aria-controls="versionTestPanel" tabindex="-1">版本测试</button>
    <button type="button" id="infoTab" role="tab" aria-selected="false" aria-controls="packInfoPanel" tabindex="-1">版本识别</button>
    <button type="button" id="contentsTab" role="tab" aria-selected="false" aria-controls="packAdvancedPanel" tabindex="-1">包内容</button>
</div>
<section class="card check-panel" id="stackInspection" role="tabpanel" aria-labelledby="stackTab">
    <div class="stack-grid">
        <div class="stack-aside">
            <h3>叠加顺序</h3>
            <ol id="stackInspectionOrder"></ol>
        </div>
        <div>
            <div class="check-toolbar">
                <input type="search" id="stackInspectionSearch" aria-label="查找冲突" placeholder="搜索路径或包名">
                <select id="stackInspectionType" aria-label="覆盖类型">
                    <option value="">全部类型</option><option value="file">文件覆盖</option>
                    <option value="font">字体</option><option value="sound">声音</option>
                    <option value="language">语言</option><option value="atlas">图集</option>
                </select>
            </div>
            <p id="stackInspectionSummary" role="status">选择至少两个材质包。</p>
            <div id="stackInspectionRows"></div>
            <button type="button" id="stackInspectionMore" hidden>显示更多</button>
        </div>
    </div>
</section>
""" + panels + "</main>" + inline_script(zip_script) + inline_script(payload) + inline_script(app) + inline_script((ROOT / "assets/loom-stack-inspector.js").read_text(encoding="utf-8-sig")) + "</body></html>"
PREVIEW.mkdir(exist_ok=True)
out = PREVIEW / "资源包检查.html"
out.write_text(theme_page(page, "资源包检查"), encoding="utf-8")
print(f"{out.stat().st_size:,} bytes")
