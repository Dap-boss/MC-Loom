(() => {
    const panel = document.getElementById('stackInspection');
    if (!panel) return;
    const tabs = [...document.querySelectorAll('.check-tabs [role="tab"]')];
    function activateTab(tab) {
        for (const control of tabs) {
            const active = control === tab;
            control.setAttribute('aria-selected',String(active));
            control.tabIndex = active ? 0 : -1;
            document.getElementById(control.getAttribute('aria-controls')).hidden = !active;
        }
    }
    for (const [i,tab] of tabs.entries()) {
        tab.onclick = () => activateTab(tab);
        tab.onkeydown = event => {
            const next = {ArrowLeft:(i+tabs.length-1)%tabs.length,ArrowRight:(i+1)%tabs.length,Home:0,End:tabs.length-1}[event.key];
            if (next === undefined) return;
            event.preventDefault();
            activateTab(tabs[next]);
            tabs[next].focus();
        };
    }

    const order = document.getElementById('stackInspectionOrder');
    const summary = document.getElementById('stackInspectionSummary');
    const type = document.getElementById('stackInspectionType');
    const search = document.getElementById('stackInspectionSearch');
    const output = document.getElementById('stackInspectionRows');
    const more = document.getElementById('stackInspectionMore');
    const labels = {file:'文件覆盖',font:'字体与字形',sound:'声音事件',language:'语言条目',atlas:'图集定义'};
    let rows = [], limit = 60, revision = 0, effective = new Map(), index = new Map();
    let zipGlyphs = new WeakMap(), vectorGlyphs = new WeakMap();
    const node = (tag,text) => {
        const el = document.createElement(tag);
        if (text !== undefined) el.textContent = text;
        return el;
    };
    const orderedName = (p,i) => (i+1)+'. '+p.name;
    function packLine(pack,text) {
        const line = node('li');
        line.append(loomResources.badge(pack.icon,pack.name),document.createTextNode(text));
        return line;
    }

    function resource(id,ns,folder,suffix = '') {
        const [namespace,path] = id.includes(':') ? id.split(':',2) : [ns,id];
        return 'assets/'+namespace+'/'+folder+'/'+path+suffix;
    }
    async function unicode(entry) {
        if (!zipGlyphs.has(entry)) zipGlyphs.set(entry,(async () => {
            const result = new Set();
            const nested = await JSZip.loadAsync(await entry.async('uint8array'));
            for (const file of Object.values(nested.files)) {
                if (file.dir || !file.name.endsWith('.hex')) continue;
                for (const line of (await file.async('string')).split(/\r?\n/)) {
                    const match = /^([0-9a-f]{1,6}):(?:[a-f0-9]{32}|[a-f0-9]{64}|[a-f0-9]{96}|[a-f0-9]{128})$/i.exec(line);
                    if (match && parseInt(match[1],16) <= 0x10ffff) result.add(String.fromCodePoint(parseInt(match[1],16)));
                }
            }
            return result;
        })());
        return zipGlyphs.get(entry);
    }

    function trueTypeCoverage(entry) {
        if (!vectorGlyphs.has(entry)) vectorGlyphs.set(entry,(async () => {
            const view = new DataView(await entry.async('arraybuffer'));
            const u16 = offset => view.getUint16(offset);
            const u32 = offset => view.getUint32(offset);
            let cmap;
            for (let i=0;i<u16(4);i++) {
                const table = 12+16*i;
                if (u32(table) === 0x636d6170) { cmap = u32(table+8); break; }
            }
            if (cmap === undefined) throw Error('no cmap');
            const ranges = [];
            for (let i=0;i<u16(cmap+2);i++) {
                const record = cmap+4+8*i, platform = u16(record), encoding = u16(record+2);
                if (platform !== 0 && !(platform === 3 && (encoding === 1 || encoding === 10))) continue;
                const offset = cmap+u32(record+4), format = u16(offset);
                if ((format === 4 || format === 12) && !ranges.some(item => item.offset === offset)) ranges.push({offset,format});
            }
            if (!ranges.length) throw Error('no Unicode cmap');
            const chars = new Set();
            const add = code => {
                if (code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)) chars.add(String.fromCodePoint(code));
            };
            for (const {offset,format} of ranges) {
                if (format === 12) {
                    for (let n=0;n<u32(offset+12);n++) {
                        const at = offset+16+12*n, first = u32(at), last = Math.min(0x10ffff,u32(at+4));
                        for (let code=first+(u32(at+8) === 0 ? 1 : 0);code<=last;code++) add(code);
                    }
                } else {
                    const count = u16(offset+6)/2, ends = offset+14;
                    const starts = ends+count*2+2, deltas = starts+count*2, offsets = deltas+count*2;
                    for (let n=0;n<count;n++) {
                        const first = u16(starts+n*2), last = Math.min(0xfffe,u16(ends+n*2));
                        const delta = u16(deltas+n*2), word = offsets+n*2, range = u16(word);
                        for (let code=first;code<=last;code++) {
                            const index = range ? u16(word+range+2*(code-first)) : code;
                            if (index && ((index+delta)&0xffff)) add(code);
                        }
                    }
                }
            }
            return chars;
        })());
        return vectorGlyphs.get(entry);
    }

    async function glyphs(data,path,lookup,inventory,seen = new Set()) {
        const chars = new Set(), unknown = new Set();
        const ns = path.split('/')[1];
        for (const provider of Array.isArray(data?.providers) ? data.providers : []) {
            if (!provider) continue;
            const kind = String(provider.type).split(':').at(-1);
            if (provider.filter?.uniform === true || provider.filter?.jp === true) {
                unknown.add('条件字形随游戏字体选项变化');
                continue;
            }
            if (kind === 'bitmap' && Array.isArray(provider.chars)) {
                const atlas = typeof provider.file === 'string' ? resource(provider.file,ns,'textures') : '';
                if (!inventory.has(atlas)) unknown.add('有位图图集来自原版或缺失');
                for (const line of provider.chars) if (typeof line === 'string') for (const ch of line) {
                    if (ch !== '\0') chars.add(ch);
                }
            } else if (kind === 'space') {
                for (const ch of Object.keys(provider.advances || {})) chars.add(ch);
            } else if (kind === 'reference' && typeof provider.id === 'string') {
                const ref = resource(provider.id,ns,'font','.json');
                if (seen.has(ref)) { unknown.add('循环字体引用'); continue; }
                const referenced = lookup.get(ref);
                if (!referenced) { unknown.add('有字体引用来自原版或缺失'); continue; }
                const subset = await glyphs({providers:referenced},ref,lookup,inventory,new Set(seen).add(ref));
                for (const ch of subset.chars) chars.add(ch);
                for (const note of subset.unknown) unknown.add(note);
            } else if (kind === 'unihex' && typeof provider.hex_file === 'string') {
                const file = resource(provider.hex_file.replace(/^(.*?:)?font\//,'$1'),ns,'font');
                const entry = inventory.get(file);
                if (entry) {
                    try { for (const ch of await unicode(entry)) chars.add(ch); }
                    catch { unknown.add('部分 Unihex 文件无法读取'); }
                } else unknown.add('有 Unihex 字库来自原版或缺失');
            } else if (kind === 'ttf' && typeof provider.file === 'string') {
                const file = resource(provider.file.replace(/^(.*?:)?font\//,'$1'),ns,'font');
                const entry = inventory.get(file);
                if (entry) {
                    try {
                        const skipped = new Set(Array.isArray(provider.skip) ? provider.skip.flatMap(s => [...s]) : [...(provider.skip || '')]);
                        for (const ch of await trueTypeCoverage(entry)) if (!skipped.has(ch)) chars.add(ch);
                    } catch { unknown.add('有矢量字体的字形表未能读取'); }
                } else unknown.add('有矢量字体来自原版或缺失');
            } else unknown.add('有提供器格式未判定');
        }
        return {chars,unknown};
    }

    async function details(row) {
        const out = node('ul');
        if (row.kind === 'file') {
            for (const [i,source] of row.sources.entries()) {
                out.append(packLine(source,source.name+' · '+(i ? '被上层同路径文件覆盖' : '当前使用')));
            }
            return out;
        }
        const values = await Promise.all(row.sources.map(source => loomResources.json(source.entry)));
        if (row.kind === 'font') {
            const known = new Set();
            for (const [i,data] of values.entries()) {
                if (!data) {
                    out.append(packLine(row.sources[i],row.sources[i].name+' · 字体定义无法读取'));
                    continue;
                }
                const {chars,unknown} = await glyphs(data,row.path,row.fonts,index,new Set([row.path]));
                const overlaps = [...chars].filter(ch => known.has(ch));
                const sample = overlaps.filter(ch => !/^\s$/u.test(ch)).slice(0,24).join(' ');
                const verdict = !overlaps.length ? '已识别字形无重叠'
                    : overlaps.length < chars.size ? '已识别字形部分覆盖' : '已识别字形全部覆盖';
                const info = row.sources[i].name+' · '+verdict+'。'+chars.size+' 个已声明字形，'
                    +(chars.size-overlaps.length)+' 个由本层补充，'+overlaps.length+' 个与上层重叠';
                out.append(packLine(row.sources[i],info+(sample ? '。例如 '+sample : '')+(unknown.size ? '。'+[...unknown].join('、') : '')));
                for (const ch of chars) known.add(ch);
            }
        } else if (row.kind === 'sound' || row.kind === 'language') {
            const merges = row.kind === 'sound';
            const keys = new Set(values.flatMap(value => Object.keys(value || {})));
            for (const key of keys) {
                const matching = row.sources.map((source,i) => ({source,value:values[i]?.[key]}))
                    .filter(item => item.value !== undefined);
                if (matching.length < 2) continue;
                const replace = merges ? matching.findIndex(item => item.value?.replace === true) : 0;
                const line = node('li',key);
                const packs = node('ul');
                for (const [i,{source}] of matching.entries()) {
                    const result = replace >= 0 && i > replace ? '被覆盖'
                        : merges ? (i === replace ? '替换低层样本' : '追加样本') : '当前使用';
                    packs.append(packLine(source,source.name+' · '+result));
                }
                line.append(packs);
                out.append(line);
            }
            if (!out.childElementCount) out.append(node('li','各层定义的键不同，会合并使用。'));
        } else {
            for (const [i,data] of values.entries()) {
                out.append(packLine(row.sources[i],row.sources[i].name+' · '+(data?.sources?.length || 0)+' 条图集规则'));
            }
            out.append(node('li','图集规则按低优先级到高优先级执行，过滤规则可以移除先前条目。'));
        }
        return out;
    }

    function render() {
        const query = search.value.trim().toLowerCase(), kind = type.value;
        const visible = rows.filter(row => (!kind || row.kind === kind)
            && (!query || row.path.toLowerCase().includes(query) || row.sources.some(p => p.name.toLowerCase().includes(query))));
        output.replaceChildren();
        for (const row of visible.slice(0,limit)) {
            const item = node('details');
            item.append(node('summary',labels[row.kind]+' · '+row.path));
            item.addEventListener('toggle',async () => {
                if (!item.open || item.children.length > 1) return;
                const body = node('div','正在分析…');
                item.append(body);
                try { body.replaceChildren(await details(row)); }
                catch { body.textContent = '部分定义无法读取。'; }
            });
            output.append(item);
        }
        if (!visible.length && rows.length) output.textContent = '没有匹配的冲突。';
        more.hidden = visible.length <= limit;
        more.textContent = '显示更多（'+Math.min(limit,visible.length)+' / '+visible.length+'）';
    }

    async function inspect(stack) {
        const ticket = ++revision;
        rows = [];
        render();
        order.replaceChildren(...stack.map((p,i) => packLine(p,orderedName(p,i))));
        summary.textContent = stack.length < 2 ? '选择至少两个材质包。' : '正在检查…';
        search.disabled = type.disabled = stack.length < 2;
        if (stack.length < 2) return;
        const inventory = new Map(), all = new Map();
        for (const [i,pack] of stack.entries()) {
            for (const [path,entry] of Object.entries(pack.zip.files)) {
                if (!path.startsWith('assets/') || entry.dir) continue;
                if (!inventory.has(path)) inventory.set(path,entry);
                if (!all.has(path)) all.set(path,[]);
                all.get(path).push({entry,name:orderedName(pack,i),icon:pack.icon,level:i});
            }
        }
        const fonts = new Map();
        for (const [path,sources] of all) if (loomResources.pathKind(path) === 'font') {
            const defs = await Promise.all(sources.map(source => loomResources.json(source.entry)));
            fonts.set(path,defs.flatMap(def => Array.isArray(def?.providers) ? def.providers : []));
        }
        if (ticket !== revision) return;
        index = inventory;
        effective = fonts;
        zipGlyphs = new WeakMap();
        vectorGlyphs = new WeakMap();
        rows = [...all].filter(([,sources]) => sources.length > 1).map(([path,sources]) =>
            ({path,sources,kind:loomResources.pathKind(path),fonts:effective}));
        rows.sort((a,b) => (a.kind === 'file')-(b.kind === 'file') || a.path.localeCompare(b.path));
        const counts = stack.map(() => ({used:0,shadowed:0,merged:0}));
        for (const [path,sources] of all) for (const [i,source] of sources.entries()) {
            const merged = sources.length > 1 && loomResources.pathKind(path) !== 'file';
            counts[source.level][merged ? 'merged' : i ? 'shadowed' : 'used']++;
        }
        order.replaceChildren(...stack.map((pack,i) => {
            const {used,shadowed,merged} = counts[i];
            return packLine(pack,orderedName(pack,i)+' · 使用 '+used+' 个文件，被覆盖 '+shadowed+' 个，合并检查 '+merged+' 项');
        }));
        summary.textContent = rows.length ? rows.length+' 个同路径资源' : '没有同路径资源。';
        search.disabled = type.disabled = !rows.length;
        limit = 60;
        render();
    }

    search.oninput = type.onchange = () => { limit = 60; render(); };
    more.onclick = () => { limit += 60; render(); };
    window.addEventListener('loom-inspector-stack',event => {
        void inspect(event.detail).catch(() => { summary.textContent = '无法分析部分材质包。'; });
    });
})();
