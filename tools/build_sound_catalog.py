"""Build the Mandarin sound catalog from the official 26.4 asset index and language files."""
import json
from pathlib import Path
from sys import argv

root = Path(argv[1])
read = lambda name: json.loads((root / name).read_bytes())
lang, events, index = read('zh_cn.json'), read('sounds.json'), read('index.json')['objects']
from collections import Counter

# Subjects use the game's Chinese names. The subtitle is stored verbatim.
subjects = {
    "bamboo_wood_button": "bamboo_button",
    "cherry_wood_button": "cherry_button",
    "bamboo_wood_door": "bamboo_door",
    "cherry_wood_door": "cherry_door",
    "bamboo_wood_pressure_plate": "bamboo_pressure_plate",
    "cherry_wood_pressure_plate": "cherry_pressure_plate",
}
generic_subjects = {"wooden_button": "木质按钮", "nether_wood_button": "下界木质按钮"}
subject_keys = ("entity", "block", "item", "biome")
actions = {"click_on": "按下", "click_off": "弹起", "open": "打开", "close": "关闭"}


def context(key):
    if key == "ui.button.click":
        return "界面按钮 · 点击"
    if key in ("item.nautilus_saddle_equip", "item.nautilus_saddle_underwater_equip"):
        return lang["entity.minecraft.nautilus"] + (" · 水下" if "underwater" in key else " · 陆上")
    category, *parts = key.split(".")
    if not parts:
        return ""
    if category in ("music", "ambient"):
        return lang.get("biome.minecraft." + (parts[-1] if category == "music" else parts[0]), "")
    if category == "music_disc":
        return lang.get("jukebox_song.minecraft." + parts[0], "")
    subject = parts[0]
    lookup = subjects.get(subject, subject)
    name = generic_subjects.get(subject) or next(
        (lang[k + ".minecraft." + lookup] for k in (category, *subject_keys)
         if k + ".minecraft." + lookup in lang), "")
    if parts[-1] in actions and name:
        name += " · " + actions[parts[-1]]
    return name


subtitles = {key: lang.get(data.get("subtitle"), "") for key, data in events.items()}
counts = Counter(subtitles.values())
titles = {}
for key, subtitle in subtitles.items():
    name = context(key)
    if subtitle and counts[subtitle] == 1:
        titles[key] = subtitle
    elif subtitle:
        titles[key] = f"{name} · {subtitle}" if name else f"{subtitle} · {key}"
    else:
        titles[key] = name or key

duplicates = Counter(titles.values())
catalog = {"events": {}, "clips": {}}
for key, data in events.items():
    title = titles[key]
    if duplicates[title] > 1:
        title += " · " + key
    catalog["events"]["minecraft:" + key] = [title, data.get("sounds", []), subtitles[key]]
for key,val in index.items():
 if key.startswith('minecraft/sounds/') and key.endswith('.ogg'):
  catalog['clips']['minecraft:'+key[len('minecraft/sounds/'):-4]] = val['hash']
Path('assets/sound-catalog-26.4.json').write_text(json.dumps(catalog,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print(len(events),len(catalog['clips']))

