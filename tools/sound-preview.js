(() => {
    const $ = id => document.getElementById(id);
    const list = $('entries'), category = $('category'), status = $('status'), media = $('media');
    const {events, clips} = soundCatalog;
    const official = 'https://resources.download.minecraft.net/';
    const clipEvents = new Map();
    let comparing = false;
    let packFiles = new Map(), packEvents = {}, local = new Map(), rows = [], url, revision = 0, imports = 0;
    const collator = new Intl.Collator('zh-CN',{numeric:true});

    const qualify = (name, namespace = 'minecraft') => name.includes(':') ? name : namespace+':'+name;
    const namespaceOf = name => name.split(':',1)[0];

    for (const [eventId,[label]] of Object.entries(events)) {
        for (const id of new Set(entriesFor(eventId))) {
            if (!clipEvents.has(id)) clipEvents.set(id,[]);
            clipEvents.get(id).push([eventId,label]);
        }
    }
    function audioName(id) {
        const path = id.startsWith('minecraft:') ? id.slice(10) : id;
        return path;
    }
    function available(id) { return packFiles.has(id) || local.has(clips[id]) || !!clips[id]; }

    function entriesFor(id, visited = new Set(), vanilla = false) {
        if (visited.has(id) || visited.size >= 24) return [];
        const seen = new Set(visited).add(id);
        const sounds = (vanilla ? undefined : packEvents[id]?.sounds) ?? events[id]?.[1] ?? [];
        return sounds.flatMap(sound => {
            const clip = typeof sound === 'string' ? {name:sound} : sound;
            if (typeof clip?.name !== 'string') return [];
            const target = qualify(clip.name,namespaceOf(id));
            return clip.type === 'event' ? entriesFor(target,seen,vanilla) : [target];
        });
    }
    function refresh() {
        const query = $('search').value.trim().toLowerCase();
        const selected = list.value;
        const packOption = category.querySelector('[value=pack]');
        packOption.disabled = !packFiles.size && !Object.keys(packEvents).length;
        const mode = category.value;
        rows = Object.entries(events).map(([id,[label]]) => ({id,label,type:'event',pack:!!packEvents[id] || (packFiles.size > 0 && entriesFor(id).some(clip => packFiles.has(clip)))}));
        for (const [id,event] of Object.entries(packEvents)) {
            if (!Object.hasOwn(events,id)) rows.push({id,label:event.label,type:'event',pack:true});
        }
        for (const id of new Set([...Object.keys(clips),...packFiles.keys()])) {
            rows.push({id,label:audioName(id),type:'clip',pack:packFiles.has(id)});
        }
        const visible = rows.filter(r => (mode === 'pack' ? r.pack : !mode || r.type === mode)
            && ((r.label+' '+r.id).toLowerCase().includes(query)
                || (r.type === 'clip' && clipEvents.get(r.id)?.some(ref => ref.join(' ').toLowerCase().includes(query)))));
        visible.sort((a,b) => collator.compare(a.label,b.label) || collator.compare(a.id,b.id));
        list.replaceChildren(...visible.map(r => {
            const option = new Option(r.label+(r.pack ? ' · 资源包' : ''),r.type+'|'+r.id);
            option.title = r.id;
            return option;
        }));
        list.value = selected;
        if (!list.value && visible.length) list.selectedIndex = 0;
        $('count').textContent = visible.length+' 项 · 原版声音事件 '+Object.keys(events).length+' 个 · 原版音频 '+Object.keys(clips).length+' 个';
        show();
    }
    async function listen(id, player, vanilla = false) {
        const ticket = ++revision;
        if (url) URL.revokeObjectURL(url);
        url = undefined;
        const heading = document.createElement('div');
        heading.textContent = (vanilla || !packFiles.has(id) ? '原版' : '资源包') + ' · ' + audioName(id);
        const note = document.createElement('span');
        note.textContent = '正在加载声音…';
        player.replaceChildren(heading,note);
        try {
            const hash = clips[id];
            const localFile = local.get(hash);
            const entry = vanilla ? undefined : packFiles.get(id);
            const blob = entry ? await entry.async('blob') : localFile;
            if (ticket !== revision) return;
            const audio = document.createElement('audio');
            audio.controls = true;
            audio.preload = 'metadata';
            if (blob) url = URL.createObjectURL(blob);
            audio.onerror = () => {
                if (ticket === revision) status.textContent = blob ? '浏览器无法解码此音频。' : '未能连接原版音频。也可选择本地游戏 assets/objects 文件夹。';
            };
            audio.src = url || official+hash.slice(0,2)+'/'+hash;
            player.replaceChildren(heading,audio);
            audio.play().catch(() => {});
        } catch (error) {
            if (ticket === revision) player.textContent = '无法加载此音频。'+error.message;
        }
    }
    function show() {
        revision++;
        media.replaceChildren();
        if (url) URL.revokeObjectURL(url);
        url = undefined;
        const row = rows.find(r => r.type+'|'+r.id === list.value);
        $('path').textContent = row ? row.label+' · '+row.id : '';
        status.textContent = row ? (row.type === 'event' ? '声音事件' : '音频文件') : '没有匹配的声音。';
        if (!row) return;
        if (row.type === 'event' && events[row.id]?.[2]) {
            const caption = document.createElement('div');
            caption.className = 'hint';
            caption.textContent = '原版字幕 · '+events[row.id][2];
            media.append(caption);
        }
        if (row.type === 'clip' && clipEvents.has(row.id)) {
            const refs = document.createElement('details');
            const summary = document.createElement('summary');
            const usedBy = clipEvents.get(row.id);
            summary.textContent = '被 '+usedBy.length+' 个原版事件引用';
            refs.append(summary);
            for (const [id,label] of usedBy) {
                const link = document.createElement('button');
                link.textContent = label;
                link.title = id;
                link.onclick = () => {
                    $('search').value = id;
                    category.value = 'event';
                    refresh();
                    list.value = 'event|'+id;
                    show();
                };
                refs.append(link);
            }
            media.append(refs);
        }
        const variants = row.type === 'clip' ? [row.id] : [...new Set(entriesFor(row.id))];
        const original = row.type === 'clip' ? (clips[row.id] ? [row.id] : [])
            : [...new Set(entriesFor(row.id,new Set(),true))];
        const player = document.createElement('div');
        player.className = 'sound-player';
        player.setAttribute('aria-live','polite');
        const toolbar = document.createElement('div');
        toolbar.className = 'sound-toolbar';
        const toggle = document.createElement('button');
        toggle.textContent = '对比原版';
        toggle.setAttribute('aria-pressed',String(comparing));
        const legend = document.createElement('span');
        legend.className = 'hint';
        toolbar.append(toggle,legend);
        const grid = document.createElement('div');
        grid.className = 'sound-samples';
        grid.setAttribute('role','group');
        grid.setAttribute('aria-label','音频样本');
        let activeButton;

        function renderSamples() {
            grid.replaceChildren();
            const ids = comparing ? [...new Set([...variants,...original])] : variants;
            legend.textContent = comparing ? '按音频路径对照 · '+ids.length+' 个样本' : variants.length+' 个样本';
            toggle.setAttribute('aria-pressed',String(comparing));
            for (const [i,id] of ids.entries()) {
                const card = document.createElement('div');
                card.className = 'sound-sample';
                const title = document.createElement('strong');
                title.textContent = '样本 '+(i+1);
                const path = document.createElement('span');
                path.className = 'hint';
                path.textContent = audioName(id);
                path.title = id;
                card.append(title,path);
                const inPackEvent = variants.includes(id);
                const hasPack = inPackEvent && packFiles.has(id);
                const hasOriginal = original.includes(id) && !!clips[id];

                const addPlay = (label, vanilla) => {
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.textContent = label;
                    button.setAttribute('aria-label',label+' '+title.textContent+' '+audioName(id));
                    button.setAttribute('aria-pressed','false');
                    button.onclick = () => {
                        activeButton?.setAttribute('aria-pressed','false');
                        activeButton = button;
                        button.setAttribute('aria-pressed','true');
                        void listen(id,player,vanilla);
                    };
                    card.append(button);
                    return button;
                };

                if (!comparing) {
                    const button = addPlay(hasPack ? '试听资源包' : '试听原版',false);
                    button.disabled = !available(id);
                    if (button.disabled) button.textContent = '缺少音频';
                } else {
                    if (hasPack) addPlay('资源包',false);
                    if (hasOriginal) addPlay('原版',true);
                    if (inPackEvent && !hasPack && !hasOriginal && clips[id]) addPlay('当前引用的原版',true);
                    if (!hasPack || !hasOriginal) {
                        const note = document.createElement('span');
                        note.className = 'hint';
                        note.textContent = hasOriginal
                            ? (inPackEvent ? '当前沿用原版' : '仅原版事件引用')
                            : hasPack ? '原版没有对应样本' : clips[id] ? '原版事件未引用此样本' : '缺少对应音频';
                        card.append(note);
                    }
                }
                grid.append(card);
            }
        }

        toggle.onclick = () => { comparing = !comparing; renderSamples(); };
        media.append(toolbar,player,grid);
        renderSamples();
        if (!variants.length && !original.length) status.textContent = '这个事件没有可解析的音频。';
    }

    async function load(file, stack = [file]) {
        if (!file) {
            imports++;
            packFiles = new Map();
            packEvents = {};
            $('packName').textContent = '';
            if (category.value === 'pack') category.value = 'event';
            refresh();
            return;
        }
        const ticket = ++imports;
        $('packName').textContent = '正在读取资源包…';
        try {
            const zip = window.loomResources ? await loomResources.combine(stack,104) : await JSZip.loadAsync(file);
            const files = new Map(), definitions = {}, sources = [];
            for (const entry of Object.values(zip.files)) {
                if (entry.dir) continue;
                const wav = /^(?:[^/]+\/)?assets\/([^/]+)\/sounds\/(.+)\.ogg$/i.exec(entry.name);
                if (wav) files.set(wav[1]+':'+wav[2],entry);
                const meta = /^(?:[^/]+\/)?assets\/([^/]+)\/sounds\.json$/.exec(entry.name);
                if (meta) sources.push([entry,meta[1]]);
            }
            for (const [entry,ns] of sources) {
                const read = async path => JSON.parse(await zip.file(path).async('string'));
                const data = await read(entry.name);
                const lang = await read(entry.name.replace(/sounds\.json$/,'lang/zh_cn.json')).catch(() => ({}));
                for (const [name,def] of Object.entries(data)) {
                    if (!Array.isArray(def?.sounds)) continue;
                    const id = qualify(name,ns);
                    definitions[id] = {
                        label:lang[def.subtitle] || events[id]?.[0] || '自定义声音事件',
                        sounds:def.replace || !events[id] ? def.sounds : [...events[id][1],...def.sounds]
                    };
                }
            }
            if (ticket !== imports) return;
            packFiles = files;
            packEvents = definitions;
            $('packName').textContent = file.name+' · '+files.size+' 个音频';
            if (category.value === 'pack' && !files.size && !Object.keys(definitions).length) category.value = 'event';
            refresh();
        } catch (error) {
            if (ticket === imports) $('packName').textContent = '导入失败。'+error.message;
        }
    }
    $('pack').onchange = event => { void load(event.target.files[0],[...event.target.files]); };
    const drop = $('drop');
    drop.ondragover = event => { event.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = event => { event.preventDefault(); drop.classList.remove('over'); void load(event.dataTransfer.files[0]); };
    $('localAudio').onchange = event => {
        const known = new Set(Object.values(clips));
        local = new Map(Array.from(event.target.files).filter(file => known.has(file.name)).map(file => [file.name,file]));
        $('localStatus').textContent = '匹配 '+local.size+' 个本地音频资源';
        show();
    };
    $('search').oninput = category.onchange = refresh;
    list.onchange = show;
    refresh();
    window.loomPackReady = true; window.dispatchEvent(new Event('loom-pack-ready'));
})();
