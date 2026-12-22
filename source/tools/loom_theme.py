"""Shared offline chrome for MC Loom tool pages."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
STYLE = '<style id="loom-theme">\n' + (ROOT / 'assets/loom-theme.css').read_text(encoding='utf-8') + '</style>'
PAGES = {
    '容器预览': 'MC-Loom-offline.html',
    '方块预览': '方块预览.html',
    '实体预览': '实体预览.html',
    '玩家皮肤': '玩家皮肤.html',
    '贴图预览': '贴图预览.html',
    '字体预览': '字体预览.html',
    '声音预览': '声音预览.html',
    '着色器预览': '着色器预览.html',
    '资源包检查': '资源包检查.html',
    '资源文件预览': '资源文件预览.html',
}


def navigation(title, prefix=""):
    links = ''.join(
        f'<a href="{prefix}{path}"' + (' aria-current="page"' if name == title else '') + f'>{name}</a>'
        for name, path in PAGES.items()
    )
    return '<nav class="loom-nav" aria-label="MC Loom 工具导航">' + links + '</nav>'


def theme_page(page, title):
    page = page.replace('<!-- LOOM_NAV -->', '', 1)
    pack = '\n'.join((ROOT / 'assets' / name).read_text(encoding='utf-8-sig')
                     for name in ('loom-resources.js', 'loom-pack.js'))
    page = page.replace('</body>', '<script>\n' + pack + '\n</script>\n</body>', 1)
    return re.sub(r'<body\b[^>]*>', lambda match: match[0] + '\n' + navigation(title),
                  page.replace('</head>', STYLE + '\n</head>', 1), count=1)
