(async () => {
    const $ = id => document.getElementById(id);
    const mode = document.body.dataset.mode;
    const entries = $('entries'), media = $('media'), status = $('status');
    const zipInput = $('pack');
    let files = new Map();
    const vanillaFonts = new Map();
    const vanillaFiles = new Map();
    const hexCache = new WeakMap();
    const fontNames = {
        'assets/minecraft/font/default.json':'原版默认字体',
        'assets/minecraft/font/uniform.json':'均匀 Unicode 字体',
        'assets/minecraft/font/alt.json':'附魔台字母',
        'assets/minecraft/font/illageralt.json':'灾厄村民字母'
    };
    const defaultFont = 'assets/minecraft/font/default.json';
    let rows = [];
    let urls = [];
    let loadedFonts = [];
    let revision = 0;
    let importRevision = 0;
    let cleanup = () => {};

    const imagePattern = /\.(png|jpe?g|gif|webp|bmp)$/i;
    const audioPattern = /\.(ogg|oga|opus|wav|mp3|flac|m4a)$/i;
    const fontPattern = /\.(ttf|otf|woff2?)$/i;
    const shaderPattern = /\.(fsh|vsh|glsl|hlsl|vert|frag|wgsl)$/i;
    const textPattern = /\.(json|mcmeta|txt|properties|lang|csv|xml|yaml|yml|md)$/i;

    function node(tag, text) {
        const element = document.createElement(tag);
        if (text !== undefined) element.textContent = text;
        return element;
    }

    function describe(text) {
        const p = node('div', text);
        p.className = 'hint';
        media.appendChild(p);
    }

    function classify(path) {
        if (/(^|\/)font\//i.test(path) || fontPattern.test(path)) return '字体';
        if (audioPattern.test(path) || /(^|\/)sounds\.json$/i.test(path)) return '声音';
        if (/(^|\/)(shaders|post_effect)\//i.test(path) || shaderPattern.test(path)) return '着色器';
        if (/(^|\/)textures\/gui\//i.test(path)) return 'GUI 贴图';
        if (/(^|\/)textures\/entity\//i.test(path)) return '实体与装备贴图';
        if (/(^|\/)textures\/(blocks?|items?)\//i.test(path)) return '方块与物品贴图';
        if (imagePattern.test(path)) return '其他图像';
        if (/(^|\/)lang\//i.test(path)) return '语言';
        if (/(^|\/)(models|items|blockstates)\//i.test(path)) return '模型与方块状态';
        if (/(^|\/)(atlases|particles|equipment|optifine|mcpatcher|overlays|data)\//i.test(path)) return '扩展配置';
        if (textPattern.test(path)) return '文本与元数据';
        return '其他文件';
    }

    function refresh(selected) {
        const query = $('search').value.trim().toLowerCase();
        const category = $('category').value;
        const visible = rows.filter(row => (!category || row.category === category) && (row.path+' '+(fontNames[row.path] || '')).toLowerCase().includes(query));
        entries.replaceChildren(...visible.map(row => new Option(mode === 'fonts' ? fontNames[row.path] || row.path.replace(/^assets\/([^/]+)\/font\//,'$1:').replace(/\.json$/,'') : row.path, row.path)));
        $('count').textContent = visible.length + ' / ' + rows.length + ' 项';
        if (visible.some(row => row.path === selected)) entries.value = selected;
        if (!entries.value && visible.length) entries.selectedIndex = 0;
        void show(entries.value);
    }

    async function loadPack(file, stack = [file]) {
        if (!file) {
            importRevision++;
            files = new Map(mode === 'fonts' ? vanillaFonts : vanillaFiles);
            $('search').value = '';
            $('packName').value = 'Java 原版 26.4';
            indexFiles(mode === 'fonts' ? defaultFont : '');
            return;
        }
        const request = ++importRevision;
        status.textContent = '正在读取 ZIP…';
        try {
            const zip = window.loomResources ? await loomResources.combine(stack,104) : await JSZip.loadAsync(file);
            if (request !== importRevision) return;
            const next = new Map();
            for (const entry of Object.values(zip.files)) {
                if (!entry.dir) next.set(entry.name.replace(/\\/g, '/'), entry);
            }
            if (mode === 'fonts') {
                const entries = [...next].filter(([path]) => /^assets\//.test(path));
                const root = [...next.keys()].find(path => /^[^/]+\/pack\.mcmeta$/.test(path))?.replace(/pack\.mcmeta$/,'')
                    || [...next.keys()].find(path => /^[^/]+\/assets\//.test(path))?.split('assets/')[0];
                files = new Map(vanillaFonts);
                for (const [path,entry] of entries.length || !root ? entries : [...next].filter(([p]) => p.startsWith(root+'assets/')).map(([p,e]) => [p.slice(root.length),e])) {
                    files.set(path,entry);
                }
                for (const [path,entry] of next) if (fontPattern.test(path) && !path.includes('/')) files.set(path,entry);
            } else files = new Map([...vanillaFiles,...next]);
            $('search').value = '';
            $('packName').value = file.name;
            indexFiles(mode === 'fonts' ? defaultFont : [...next.keys()].find(path => mode !== 'shaders' || classify(path) === '着色器'));
        } catch (error) {
            if (request === importRevision) status.textContent = '无法读取 ZIP。' + error.message;
        }
    }

    function indexFiles(selected) {
        rows = [...files.keys()].sort().map(path => ({path, category:classify(path)})).filter(row => {
            if (mode === 'fonts') return fontPattern.test(row.path) ||
                /^assets\/[^/]+\/font\/(?!include\/).+\.json$/i.test(row.path);
            if (mode === 'sounds') return row.category === '声音';
            if (mode === 'shaders') return row.category === '着色器';
            if (mode === 'textures') return imagePattern.test(row.path);
            return true;
        });
        $('category').replaceChildren(new Option(mode === 'fonts' ? '全部字体' : '全部分类',''),
            ...(mode === 'fonts' ? [] : [...new Set(rows.map(row => row.category))].sort().map(c => new Option(c,c))));
        $('category').hidden = mode === 'fonts' || $('category').options.length <= 2;
        refresh(selected);
    }

    function release() {
        cleanup();
        cleanup = () => {};
        media.replaceChildren();
        for (const url of urls.splice(0)) URL.revokeObjectURL(url);
        for (const font of loadedFonts.splice(0)) document.fonts.delete(font);
        $('sourceBox').hidden = true;
        $('source').textContent = '';
    }

    async function blobUrl(path, mime, active) {
        const file = files.get(path);
        if (!file) return null;
        const data = await file.async('uint8array');
        if (!active()) return null;
        const url = URL.createObjectURL(new Blob([data], {type:mime}));
        urls.push(url);
        return url;
    }

    async function readJson(path) {
        const file = files.get(path);
        if (!file) return null;
        const data = JSON.parse(await file.async('string'));
        const base = vanillaFonts.get(path);
        if (mode === 'fonts' && base && base !== file && Array.isArray(data.providers)) {
            data.providers.push(...JSON.parse(await base.async('string')).providers);
        }
        return data;
    }

    function resource(id, path, folder, extension = '') {
        const ns = /(?:^|\/)assets\/([^/]+)\//.exec(path)?.[1] || 'minecraft';
        const root = /^(.*?)assets\/[^/]+\//.exec(path)?.[1] || '';
        const [namespace, name] = id.includes(':') ? id.split(':',2) : [ns,id];
        const tail = 'assets/' + namespace + '/' + folder + '/' + name + extension;
        return files.has(root + tail) ? root + tail : tail;
    }

    function openRelated(path, label) {
        const button = node('button', label || path);
        button.type = 'button';
        button.onclick = () => {
            if (!rows.some(row => row.path === path)) {
                void show(path);
                return;
            }
            $('search').value = '';
            $('category').value = '';
            refresh(path);
        };
        media.appendChild(button);
    }

    async function showImage(path, active) {
        const url = await blobUrl(path, '', active);
        if (!url) return;
        const img = new Image();
        img.alt = path.split('/').at(-1);
        img.src = url;
        await img.decode();
        if (!active()) return;
        describe(img.width + ' × ' + img.height + ' 像素');
        media.appendChild(img);
        const metaPath = path + '.mcmeta';
        if (!files.has(metaPath)) return;
        openRelated(metaPath, '查看贴图元数据');
        const meta = await readJson(metaPath).catch(() => null);
        if (!active()) return;
        const animation = meta?.animation;
        if (animation) {
            const width = animation.width || (animation.height ? img.width : Math.min(img.width,img.height));
            const height = animation.height || width;
            const columns = Math.floor(img.width / width);
            const count = columns * Math.floor(img.height / height);
            const frames = (animation.frames || Array.from({length: Math.min(2048,count)},(_,i)=>i))
                .map(frame => typeof frame === 'object' ? frame.index : frame)
                .filter(index => Number.isInteger(index) && index >= 0 && index < count);
            if (!frames.length) return;
            const canvas = node('canvas');
            canvas.width = width;
            canvas.height = height;
            canvas.style.width = Math.min(320,width*3) + 'px';
            const range = node('input');
            range.type = 'range'; range.min = '0'; range.max = String(frames.length - 1); range.value = '0';
            range.setAttribute('aria-label','动画帧');
            const label = node('output');
            function draw() {
                label.value = '第 ' + (Number(range.value)+1) + ' / ' + frames.length + ' 帧';
                const index = frames[Number(range.value)];
                const ctx = canvas.getContext('2d');
                ctx.clearRect(0,0,width,height);
                ctx.drawImage(img,index%columns*width,Math.floor(index/columns)*height,width,height,0,0,width,height);
            }
            range.oninput = draw;
            img.replaceWith(canvas,range,label);
            draw();
        }
        const scaling = meta?.gui?.scaling;
        if (scaling) describe('GUI 缩放规则 · ' + JSON.stringify(scaling));
        if (scaling?.type === 'nine_slice' && !animation && scaling.width > 0 && scaling.height > 0) {
            const size = node('input');
            size.type = 'range'; size.min = '40'; size.max = '360'; size.value = '220';
            size.setAttribute('aria-label','GUI 九宫格预览宽度');
            const pane = node('div');
            const border = scaling.border;
            const sides = ['top','right','bottom','left'].map(side => Number(typeof border === 'object' ? border?.[side] : border) || 0);
            const pixels = sides.map((n,i)=>n*(i%2 ? img.naturalWidth/scaling.width : img.naturalHeight/scaling.height));
            pane.style.maxWidth = '100%';
            pane.style.height = '70px';
            pane.style.borderStyle = 'solid';
            pane.style.borderWidth = sides.map(n=>n+'px').join(' ');
            pane.style.borderImage = 'url("' + url + '") ' + pixels.join(' ') + ' fill ' + (scaling.stretch_inner ? 'stretch' : 'repeat');
            pane.style.imageRendering = 'pixelated';
            size.oninput = () => { pane.style.width = size.value + 'px'; };
            size.oninput();
            media.append(size,pane);
        }
    }

    async function showAudio(path, active) {
        const url = await blobUrl(path, '', active);
        if (!url) return;
        const audio = node('audio');
        audio.controls = true;
        audio.preload = 'metadata';
        audio.src = url;
        audio.onerror = () => { if (active()) status.textContent = '浏览器无法解码此音频。'; };
        media.appendChild(audio);
    }

    async function showEvents(data, path, active) {
        const event = node('select');
        event.setAttribute('aria-label','声音事件');
        for (const key of Object.keys(data || {})) event.add(new Option(key,key));
        const variants = node('select');
        variants.setAttribute('aria-label','音频变体');
        const play = node('button','加载所选声音');
        play.type = 'button';
        const player = node('div');
        const eventInfo = node('p');
        function choices() {
            variants.replaceChildren();
            player.replaceChildren();
            const entry = data[event.value];
            eventInfo.textContent = entry?.subtitle ? '字幕键 · ' + entry.subtitle : '';
            function resolve(name, seen) {
                if (seen.has(name) || seen.size >= 16) return;
                seen = new Set(seen).add(name);
                for (const value of data[name]?.sounds || []) {
                    const clip = typeof value === 'string' ? {name:value} : value;
                    if (typeof clip?.name !== 'string') continue;
                    if (clip.type === 'event') {
                        resolve(clip.name.replace(/^[^:]+:/,''),seen);
                    } else {
                        const asset = resource(clip.name, path, 'sounds', '.ogg');
                        const label = clip.name + (clip.weight ? ' · 权重 ' + clip.weight : '');
                        const option = new Option(files.has(asset) ? label : label + ' · ZIP 中缺少音频', asset);
                        option.disabled = !files.has(asset);
                        variants.add(option);
                    }
                }
            }
            resolve(event.value,new Set());
            play.disabled = !variants.value;
        }
        event.onchange = choices;
        variants.onchange = () => { play.disabled = !variants.value; };
        play.onclick = async () => {
            const selected = variants.value;
            const url = await blobUrl(selected,'audio/ogg',active);
            if (!url || selected !== variants.value) return;
            const audio = node('audio');
            audio.src = url; audio.controls = true;
            player.replaceChildren(audio);
        };
        media.append(event,eventInfo,variants,play,player);
        choices();
    }

    async function previewFont(path, active, definition) {
        const glyphs = new Map();
        let primaryFamily;
        const visited = new Set();
        const fontMode = mode === 'fonts';
        async function exactFont(loc) {
            const file = files.get(loc);
            if (!file) { if (active()) describe('缺少字体文件 · ' + loc); return; }
            try {
                const family = 'pack-font-' + revision + '-' + loadedFonts.length;
                const face = new FontFace(family, await file.async('arraybuffer'));
                await face.load();
                if (!active()) return;
                document.fonts.add(face);
                loadedFonts.push(face);
                primaryFamily ||= family;
            } catch (error) { if (active()) describe('字体解析失败 · ' + error.message); }
        }
        async function walk(obj, loc, depth) {
            if (depth > 12 || visited.has(loc)) return;
            visited.add(loc);
            for (const p of obj?.providers || []) {
                if (p.filter?.uniform === true || p.filter?.jp === true) continue;
                const type = p.type?.split(':').at(-1);
                if (type === 'ttf' && typeof p.file === 'string') {
                    await exactFont(resource(p.file.replace(/^(.*?:)?font\//,'$1'),loc,'font'));
                } else if (type === 'bitmap' && typeof p.file === 'string' && Array.isArray(p.chars)) {
                    const imagePath = resource(p.file,loc,'textures');
                    const url = await blobUrl(imagePath,'image/png',active);
                    if (!url) { if (active()) describe('缺少位图字形 · ' + imagePath); continue; }
                    const img = new Image();
                    img.src = url;
                    try { await img.decode(); } catch { continue; }
                    if (!active()) return;
                    let atlas = img;
                    if (fontMode) {
                        // Minecraft's light bitmap glyph masks are tinted by the text renderer.
                        const tinted = node('canvas');
                        tinted.width = img.naturalWidth;
                        tinted.height = img.naturalHeight;
                        const ctx = tinted.getContext('2d');
                        ctx.drawImage(img,0,0);
                        const pixels = ctx.getImageData(0,0,tinted.width,tinted.height);
                        const ink = [23,39,61];
                        for (let i = 0; i < pixels.data.length; i += 4) {
                            if (!pixels.data[i+3]) continue;
                            const r = pixels.data[i], g = pixels.data[i+1], b = pixels.data[i+2];
                            if (Math.min(r,g,b) >= 145 && Math.max(r,g,b)-Math.min(r,g,b) <= 14) {
                                pixels.data.set(ink,i);
                            }
                        }
                        ctx.putImageData(pixels,0,0);
                        atlas = tinted;
                    }
                    const rows = p.chars.map(row => [...String(row)]);
                    if (!rows.length || !rows[0].length) continue;
                    const w = img.width / rows[0].length, h = img.height / rows.length;
                    rows.forEach((row,y) => row.forEach((char,x) => {
                        if (char !== '\u0000' && !glyphs.has(char)) glyphs.set(char,{img:atlas,x:x*w,y:y*h,w,h,height:p.height || 8,ascent:p.ascent || 7});
                    }));
                    openRelated(imagePath,'查看字形图集');
                } else if (type === 'reference' && typeof p.id === 'string') {
                    const target = resource(p.id,loc,'font','.json');
                    if (!files.has(target)) { if (active()) describe('引用的字体定义未包含在 ZIP 中 · ' + target); continue; }
                    await walk(await readJson(target),target,depth+1);
                } else if (type === 'unihex' && typeof p.hex_file === 'string') {
                    const target = resource(p.hex_file.replace(/^(.*?:)?font\//,'$1'),loc,'font');
                    const file = files.get(target);
                    if (!file) { if (active()) describe('缺少 Unihex 字库 · ' + target); continue; }
                    try {
                        if (!hexCache.has(file)) hexCache.set(file,(async () => {
                            const fontZip = await JSZip.loadAsync(await file.async('uint8array'));
                            const parsed = new Map();
                            for (const entry of Object.values(fontZip.files)) {
                                if (entry.dir || !entry.name.endsWith('.hex')) continue;
                                for (const row of (await entry.async('string')).split(/\r?\n/)) {
                                    const match = /^([0-9a-f]{1,6}):([0-9a-f]+)$/i.exec(row);
                                    if (!match || ![32,64,96,128].includes(match[2].length)) continue;
                                    const code = parseInt(match[1],16);
                                    if (code <= 0x10ffff) parsed.set(String.fromCodePoint(code),{hex:match[2],w:match[2].length/4});
                                }
                            }
                            return parsed;
                        })());
                        for (const [char,glyph] of await hexCache.get(file)) if (!glyphs.has(char)) glyphs.set(char,glyph);
                    } catch (error) { if (active()) describe('Unihex 字库读取失败 · ' + error.message); }
                } else if (type === 'space') {
                    for (const [char, advance] of Object.entries(p.advances || {})) {
                        if (!glyphs.has(char) && Number.isFinite(advance)) glyphs.set(char,{advance});
                    }
                } else if (type && active()) {
                    describe('提供器 ' + type + ' 的配置可在源码中查看。');
                    if (typeof p.hex_file === 'string') {
                        const file = resource(p.hex_file.replace(/^(.*?:)?font\//,'$1'),loc,'font');
                        if (files.has(file)) openRelated(file,'查看字库文件');
                    }
                }
            }
        }
        if (definition) await walk(definition,path,0);
        else await exactFont(path);
        if (!active()) return;
        if (!glyphs.size && !primaryFamily) return;
        const field = fontMode ? $('fontSample') : node('textarea');
        if (!fontMode) { field.rows = 2; field.value = 'Minecraft 123 · 字体预览'; }
        const drawing = node('canvas');
        drawing.setAttribute('aria-label','输入文字的字体预览');
        const feedback = node('div');
        feedback.className = 'hint';
        function draw() {
            const scale = fontMode ? Number($('fontScale').value) : 3;
            const width = Math.max(100,media.clientWidth || 680);
            const line = 12*scale;
            let x = 8, y = 9*scale;
            const positions = [];
            const missing = new Set();
            const ctx = drawing.getContext('2d');
            const font = `${8*scale}px "${primaryFamily}"`;
            ctx.font = font;
            for (const char of [...field.value].slice(0,240)) {
                if (char === '\n') { x = 8; y += line; continue; }
                const glyph = glyphs.get(char);
                if (!glyph && !primaryFamily && char !== ' ') missing.add(char);
                const advance = glyph?.img ? (glyph.height*glyph.w/glyph.h+1)*scale
                    : glyph?.hex ? (glyph.w/2+1)*scale : glyph ? glyph.advance*scale
                    : primaryFamily ? ctx.measureText(char).width : (char === ' ' ? 4 : 7)*scale;
                if (x > 8 && x+advance > width-8) { x = 8; y += line; }
                positions.push({char,glyph,x,y});
                x += advance;
            }
            const ratio = Math.min(window.devicePixelRatio || 1,2);
            drawing.width = Math.floor(width*ratio);
            drawing.height = Math.floor((y+4*scale)*ratio);
            drawing.style.width = width+'px';
            drawing.style.height = (y+4*scale)+'px';
            ctx.scale(ratio,ratio);
            ctx.imageSmoothingEnabled = false;
            ctx.fillStyle = '#17273d';
            ctx.strokeStyle = '#55708c';
            ctx.font = font;
            for (const {char,glyph,x,y} of positions) {
                if (glyph?.img) {
                    const h = glyph.height*scale;
                    ctx.drawImage(glyph.img,glyph.x,glyph.y,glyph.w,glyph.h,x,y-glyph.ascent*scale,h*glyph.w/glyph.h,h);
                } else if (glyph?.hex) {
                    const pixel = scale/2, digits = glyph.w/4;
                    for (let row = 0; row < 16; row++) {
                        const bits = parseInt(glyph.hex.slice(row*digits,(row+1)*digits),16);
                        for (let col = 0; col < glyph.w; col++) {
                            if ((bits >>> (glyph.w-col-1)) & 1) ctx.fillRect(x+col*pixel,y-7*scale+row*pixel,pixel,pixel);
                        }
                    }
                } else if (!glyph && primaryFamily) ctx.fillText(char,x,y);
                else if (!glyph && char !== ' ') ctx.strokeRect(x+.5,y-6*scale+.5,5*scale,6*scale);
            }
            feedback.textContent = missing.size ? '当前字体缺少 '+missing.size+' 个不同字形 · '+[...missing].slice(0,24).join(' ')
                : primaryFamily ? '矢量字体由浏览器绘制，缺字时浏览器可能会回退。' : '';
        }
        field.oninput = draw;
        if (fontMode) {
            $('fontScale').oninput = draw;
            const observer = new ResizeObserver(draw);
            observer.observe(media.parentElement);
            cleanup = () => { observer.disconnect(); field.oninput = null; $('fontScale').oninput = null; };
            media.prepend(drawing,feedback);
        } else media.append(field,drawing,feedback);
        draw();
    }

    function shaderTrial(path, source) {
        const includes = [...source.matchAll(/^\s*#\s*(?:moj_import|include)\s*[<"]([^>"]+)[>"]/gm)].map(m => m[1]);
        for (const id of new Set(includes)) {
            const dep = resource(id,path,'shaders/include');
            if (files.has(dep)) openRelated(dep,'查看引用文件 ' + id);
            else describe('引用 · ' + id);
        }
        if (!/\.(fsh|frag)$/i.test(path)) return;
        if (includes.length || /\buniform\b|^\s*in\s+/m.test(source)) {
            describe('此片段引用外部变量或文件，可查看源码与依赖。');
            return;
        }
        const run = node('button','试跑独立片段');
        run.type = 'button';
        const feedback = node('pre');
        media.append(run,feedback);
        run.onclick = () => {
            run.disabled = true;
            const canvas = node('canvas');
            canvas.width = 256; canvas.height = 256;
            const gl = canvas.getContext('webgl2');
            if (!gl) { feedback.textContent = '浏览器没有提供 WebGL 2。'; return; }
            cleanup = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
            function compile(kind, code) {
                const shader = gl.createShader(kind);
                gl.shaderSource(shader,code);
                gl.compileShader(shader);
                if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
                return shader;
            }
            try {
                const version = /^\s*#version[^\n]*\n/m;
                const fragment = '#version 300 es\nprecision mediump float;\n' +
                    (source.includes('gl_FragColor') ? 'out vec4 loomColor;\n' : '') +
                    source.replace(version,'').replace(/\bgl_FragColor\b/g,'loomColor');
                const program = gl.createProgram();
                gl.attachShader(program,compile(gl.VERTEX_SHADER,'#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.0-1.0,0.0,1.0);}'));
                gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));
                gl.linkProgram(program);
                if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
                gl.useProgram(program);
                gl.drawArrays(gl.TRIANGLES,0,3);
                media.appendChild(canvas);
                feedback.textContent = '独立片段已绘制。';
            } catch (error) { feedback.textContent = error.message; }
        };
    }

    async function show(path) {
        const ticket = ++revision;
        const active = () => ticket === revision;
        release();
        $('path').textContent = path || '';
        if (!path) { status.textContent = '没有匹配的资源文件。可清除搜索或更换分类。'; return; }
        const file = files.get(path);
        if (!file) { status.textContent = 'ZIP 中缺少此资源。'; return; }
        status.textContent = '读取资源…';
        try {
            if (imagePattern.test(path)) await showImage(path,active);
            else if (audioPattern.test(path)) await showAudio(path,active);
            else if (fontPattern.test(path)) await previewFont(path,active);
            else if (textPattern.test(path) || shaderPattern.test(path)) {
                const source = await file.async('string');
                if (!active()) return;
                $('source').textContent = source.length > 300000 ? source.slice(0,300000)+'\n… 其余内容可通过原始文件查看。' : source;
                $('sourceBox').hidden = false;
                $('sourceBox').open = true;
                const parsed = /\.(json|mcmeta)$/i.test(path) ? await readJson(path).catch(() => null) : null;
                if (!active()) return;
                if (/(^|\/)sounds\.json$/i.test(path) && parsed) await showEvents(parsed,path,active);
                else if (parsed?.providers) await previewFont(path,active,parsed);
                else if (shaderPattern.test(path)) shaderTrial(path,source);
                else if (/(^|\/)(models|blockstates|items)\//.test(path)) describe('三维形状可在容器预览或方块预览中查看。');
            } else {
                describe('此格式提供文件信息与原始文件下载。');
            }
            if (!active()) return;
            const download = node('button','下载原始文件');
            download.type = 'button';
            download.onclick = async () => {
                const url = await blobUrl(path,'application/octet-stream',active);
                if (!url) return;
                const a = node('a');
                a.href = url;
                a.download = path.split('/').at(-1);
                a.click();
            };
            media.appendChild(download);
            status.textContent = classify(path);
        } catch (error) { if (active()) status.textContent = '预览失败。' + error.message; }
    }

    $('search').oninput = () => refresh(entries.value);
    $('category').onchange = () => refresh(entries.value);
    entries.onchange = () => show(entries.value);
    zipInput.onchange = () => loadPack(zipInput.files[0],[...zipInput.files]);
    const drop = $('drop');
    drop.ondragover = event => { event.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = event => {
        event.preventDefault(); drop.classList.remove('over');
        if (event.dataTransfer.files.length !== 1) { status.textContent = '请一次拖入一个 ZIP。'; return; }
        void loadPack(event.dataTransfer.files[0]);
    };
    if (mode === 'fonts') {
        try {
            const zip = await JSZip.loadAsync(vanillaFontArchive,{base64:true});
            for (const entry of Object.values(zip.files)) if (!entry.dir) vanillaFonts.set(entry.name,entry);
            files = new Map(vanillaFonts);
            $('packName').value = 'Java 原版 26.4';
            indexFiles(defaultFont);
        } catch (error) {
            status.textContent = '原版字库无法打开。'+error.message;
        }
    }

    if (typeof vanillaPreviewArchive !== 'undefined') {
        try {
            const zip = await JSZip.loadAsync(vanillaPreviewArchive,{base64:true});
            for (const entry of Object.values(zip.files)) if (!entry.dir) vanillaFiles.set(entry.name,entry);
            files = new Map(vanillaFiles);
            $('packName').value = 'Java 原版 26.4';
            indexFiles('');
        } catch (error) { status.textContent = '无法打开原版资料。'+error.message; }
    }
    window.loomPackReady = true; window.dispatchEvent(new Event('loom-pack-ready'));
})();
