(() => {
    const opened = new WeakMap();
    const pathKind = path => {
        if (/^assets\/[^/]+\/font\/.+\.json$/.test(path)) return 'font';
        if (/^assets\/[^/]+\/sounds\.json$/.test(path)) return 'sound';
        if (/^assets\/[^/]+\/lang\/.+\.json$/.test(path)) return 'language';
        if (/^assets\/[^/]+\/atlases\/.+\.json$/.test(path)) return 'atlas';
        return 'file';
    };
    const json = async entry => {
        try { return JSON.parse(await entry?.async('string')); }
        catch { return null; }
    };
    function open(file) {
        if (!opened.has(file)) opened.set(file, JSZip.loadAsync(file));
        return opened.get(file);
    }

    function packRoot(zip) {
        const names = Object.keys(zip.files);
        return names.includes('pack.mcmeta') || names.some(path => path.startsWith('assets/'))
            ? '' : names.find(path => /^[^/]+\/pack\.mcmeta$/.test(path))?.replace(/pack\.mcmeta$/,'')
                || names.find(path => /^[^/]+\/assets\//.test(path))?.split('assets/')[0] || '';
    }

    const covers = new WeakMap();
    async function cover(zip) {
        const entry = zip.file(packRoot(zip)+'pack.png');
        if (!entry) return '';
        if (!covers.has(entry)) covers.set(entry,(async () => {
            const maxBytes = 8*1024*1024;
            if (entry._data?.uncompressedSize > maxBytes) return '';
            const data = await entry.async('uint8array');
            if (data.length < 24 || data.length > maxBytes) return '';
            const view = new DataView(data.buffer,data.byteOffset,data.byteLength);
            if (view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a) return '';
            const w = view.getUint32(16), h = view.getUint32(20);
            if (!w || !h || w > 4096 || h > 4096) return '';
            const url = URL.createObjectURL(new Blob([data],{type:'image/png'}));
            try {
                const image = new Image();
                image.src = url;
                await image.decode();
                const canvas = document.createElement('canvas');
                const ratio = Math.min(1,96/Math.max(w,h));
                canvas.width = Math.max(1,Math.round(w*ratio));
                canvas.height = Math.max(1,Math.round(h*ratio));
                canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
                return canvas.toDataURL();
            } finally { URL.revokeObjectURL(url); }
        })().catch(() => ''));
        return covers.get(entry);
    }

    function badge(source,name = '') {
        const icon = document.createElement('span');
        icon.className = 'loom-pack-icon';
        icon.textContent = '包';
        icon.setAttribute('aria-hidden','true');
        if (name) icon.title = name;
        Promise.resolve(source).then(src => {
            if (!src) return;
            const image = document.createElement('img');
            image.alt = '';
            image.src = src;
            icon.replaceChildren(image);
        }).catch(() => {});
        return icon;
    }

    // Pack overlays apply in descriptor order and replace a whole resource inside that pack.
    async function entries(zip, major = 104, minor = 0) {
        const root = packRoot(zip);
        const metadata = await json(zip.file(root+'pack.mcmeta'));
        const encode = (value,end) => Array.isArray(value)
            ? value[0]*65536+(value[1] ?? (end ? 65535 : 0))
            : typeof value === 'number' ? value*65536+(end ? 65535 : 0) : NaN;
        const result = Object.create(null);
        const current = major*65536+minor;
        const roots = [root];
        for (const overlay of Array.isArray(metadata?.overlays?.entries) ? metadata.overlays.entries : []) {
            const legacy = overlay.formats;
            const low = overlay.min_format ?? legacy?.min_inclusive ?? (Array.isArray(legacy) ? legacy[0] : legacy);
            const high = overlay.max_format ?? legacy?.max_inclusive ?? (Array.isArray(legacy) ? legacy[1] : legacy);
            if (typeof overlay.directory === 'string' && /^[a-zA-Z0-9_.-]+$/.test(overlay.directory)
                && encode(low,false) <= current && current <= encode(high,true)) {
                roots.push(root+overlay.directory+'/');
            }
        }
        for (const prefix of roots) {
            for (const [name,entry] of Object.entries(zip.files)) {
                if (entry.dir || !name.startsWith(prefix)) continue;
                const path = name.slice(prefix.length);
                if (path.startsWith('assets/') || (prefix === root && ['pack.mcmeta','pack.png'].includes(path))) result[path] = path === entry.name ? entry : {name:path,dir:false,async:entry.async.bind(entry)};
            }
        }
        return result;
    }

    function asZip(files) {
        return {files, file(path) { return Object.hasOwn(files,path) ? files[path] : null; }};
    }

    function jsonEntry(name, object) {
        const text = JSON.stringify(object);
        return {name,dir:false,async(format) {
            const bytes = new TextEncoder().encode(text);
            if (format === 'blob') return Promise.resolve(new Blob([bytes],{type:'application/json'}));
            if (format === 'uint8array') return Promise.resolve(bytes);
            if (format === 'arraybuffer') return Promise.resolve(bytes.buffer);
            return Promise.resolve(text);
        }};
    }

    function mergeSounds(values) {
        const merged = Object.create(null);
        for (const value of [...values].reverse()) for (const [id,next] of Object.entries(value)) {
            if (!next || !Array.isArray(next.sounds)) continue;
            const previous = merged[id];
            merged[id] = !previous || next.replace === true ? {...next}
                : {...previous,sounds:[...previous.sounds,...next.sounds]};
        }
        return merged;
    }

    async function combine(fileList, format = 104) {
        const stack = await Promise.all([...fileList].map(async file => entries(await open(file),format)));
        const effective = Object.create(null), levels = Object.create(null), layered = new Map();
        for (const [level,layer] of stack.entries()) {
            for (const [path,entry] of Object.entries(layer)) {
                if (!Object.hasOwn(effective,path)) {
                    effective[path] = entry;
                    levels[path] = level;
                }
                if (pathKind(path) !== 'file') {
                    if (!layered.has(path)) layered.set(path,[]);
                    layered.get(path).push(entry);
                }
            }
        }
        for (const path of Object.keys(effective)) {
            if (path.endsWith('.mcmeta') && levels[path] > (levels[path.slice(0,-7)] ?? Infinity)) delete effective[path];
        }
        await Promise.all([...layered].map(async ([path,list]) => {
            if (list.length < 2) return;
            const values = (await Promise.all(list.map(json))).filter(value => value && typeof value === 'object' && !Array.isArray(value));
            if (!values.length) return;
            const kind = pathKind(path);
            const merged = kind === 'font' ? {providers:values.flatMap(value => Array.isArray(value.providers) ? value.providers : [])}
                : kind === 'sound' ? mergeSounds(values)
                : kind === 'atlas' ? {sources:[...values].reverse().flatMap(value => Array.isArray(value.sources) ? value.sources : [])}
                : Object.assign(Object.create(null),...values.reverse());
            effective[path] = jsonEntry(path,merged);
        }));
        return asZip(effective);
    }

    window.loomResources = {open,entries,asZip,combine,json,pathKind,cover,badge};
})();
