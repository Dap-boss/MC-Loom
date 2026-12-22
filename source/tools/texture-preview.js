(() => {
    const $ = id => document.getElementById(id);
    const stage = $('stage'), surface = $('surface'), frame = $('frame');
    const empty = $('empty'), alert = $('alert'), fileInput = $('pack');
    const cards = $('cards'), search = $('search'), category = $('category');
    const imagePattern = /\.(png|jpe?g|gif|webp|bmp)$/i;
    const groups = {
        gui:'GUI', block:'方块', blocks:'方块', item:'物品', items:'物品',
        entity:'实体', equipment:'装备', models:'装备', particle:'粒子',
        font:'字体', environment:'环境', colormap:'颜色图', map:'地图',
        painting:'画作', mob_effect:'状态效果', misc:'杂项'
    };
    const pageSize = 48;
    const sampler = document.createElement('canvas');
    sampler.width = sampler.height = 1;
    const sample = sampler.getContext('2d', {willReadFrequently:true});
    const vanilla = new Map();
    let files = new Map(), images = [], filtered = [], page = 0;
    let imports = 0, selection = 0, listRevision = 0, selected = '';
    let thumbs = [], pictureUrl, picture, sheetImage, animation, whole = false, timer;
    let width, height, scale = 1, fitMode = true, x = 0, y = 0, drag;

    function makeUrl(entry) {
        return Promise.resolve(entry instanceof File ? entry : entry.async('blob')).then(blob => URL.createObjectURL(blob));
    }

    function group(path) {
        if (/(^|\/)pack\.png$/i.test(path)) return '资源包封面';
        const folder = /(?:^|\/)textures\/([^/]+)\//i.exec(path)?.[1].toLowerCase();
        return groups[folder] || (/\/optifine\//i.test(path) ? 'OptiFine' : '其他贴图');
    }

    function releaseThumbnails() {
        for (const url of thumbs.splice(0)) URL.revokeObjectURL(url);
    }

    function renderList() {
        const revision = ++listRevision;
        releaseThumbnails();
        const visible = filtered.slice(page * pageSize, (page + 1) * pageSize);
        cards.replaceChildren(...visible.map(row => {
            const button = document.createElement('button');
            button.className = 'card';
            button.title = row.path;
            button.setAttribute('aria-label',row.path);
            button.setAttribute('aria-pressed',String(row.path === selected));
            const icon = document.createElement('img');
            icon.className = 'checker';
            icon.alt = '';
            icon.loading = 'lazy';
            icon.decoding = 'async';
            const caption = document.createElement('span');
            caption.textContent = row.name;
            button.append(icon,caption);
            button.onclick = () => void select(row.path);
            return button;
        }));
        // Limit concurrent ZIP extraction and stop as soon as filters or pages change.
        let index = 0;
        async function fill() {
            while (revision === listRevision && index < visible.length) {
                const i = index++;
                const entry = files.get(visible[i].path);
                try {
                    const url = await makeUrl(entry);
                    if (revision !== listRevision) { URL.revokeObjectURL(url); return; }
                    thumbs.push(url);
                    cards.children[i].firstChild.src = url;
                } catch {
                    // The filename remains selectable if its thumbnail cannot be read.
                }
            }
        }
        for (let i = 0; i < Math.min(4, visible.length); i++) void fill();
        const pages = Math.ceil(filtered.length / pageSize);
        $('prev').hidden = $('next').hidden = pages <= 1;
        $('prev').disabled = page === 0;
        $('next').disabled = page + 1 >= pages;
        $('count').value = pages ? `${page+1} / ${pages} 页 · ${filtered.length} 张` : '0 张';
    }

    function filter() {
        const query = search.value.trim().toLowerCase();
        filtered = images.filter(row => (!category.value || row.group === category.value) && row.path.toLowerCase().includes(query));
        page = 0;
        renderList();
    }

    async function importFile(file, stack = [file]) {
        if (!file) return;
        const ticket = ++imports;
        alert.textContent = '正在读取文件…';
        try {
            const next = new Map();
            if (imagePattern.test(file.name)) next.set(file.name,file);
            else if (/\.(zip|mcpack)$/i.test(file.name)) {
                const zip = window.loomResources ? await loomResources.combine(stack,104) : await JSZip.loadAsync(file);
                for (const entry of Object.values(zip.files)) if (!entry.dir) next.set(entry.name.replace(/\\/g,'/'),entry);
            } else throw Error('请选择 ZIP、MCPACK 或受支持的图片。');
            if (ticket !== imports) return;
            const packPaths = [...next.keys()].filter(path => imagePattern.test(path));
            showFiles(imagePattern.test(file.name) ? next : new Map([...vanilla,...next]),file.name,packPaths[0]);
        } catch (error) {
            if (ticket === imports) alert.textContent = '导入失败。' + error.message;
        }
    }

    function showFiles(next,label,path) {
        files = next;
            images = [...files.keys()].filter(path => imagePattern.test(path)).sort((a,b) => a.localeCompare(b,'en',{numeric:true}))
                .map(path => ({path, name:path.split('/').at(-1), group:group(path)}));
            $('packName').textContent = label + ' · ' + images.length + ' 张贴图';
            category.replaceChildren(new Option('全部分类',''), ...[...new Set(images.map(row => row.group))].sort().map(label => new Option(label,label)));
            search.value = '';
            filter();
            void select(path || filtered[0]?.path || '');
    }

    function updateTransform() {
        surface.style.width = width * scale + 'px';
        surface.style.height = height * scale + 'px';
        surface.style.transform = `translate(${x - width*scale/2}px,${y - height*scale/2}px)`;
        surface.style.setProperty('--pixel',scale + 'px');
        surface.classList.toggle('grid',$('grid').checked && scale >= 4);
        $('scale').value = Math.round(scale * 100) + '%';
        $('zoom').value = Math.log2(scale);
    }

    function fit() {
        if (!picture) return;
        fitMode = true;
        x = y = 0;
        const ratio = Math.min(Math.max(1,stage.clientWidth-28)/width, Math.max(1,stage.clientHeight-28)/height,32);
        scale = ratio >= 1 ? Math.floor(ratio) : ratio;
        updateTransform();
    }

    function zoomTo(next, clientX, clientY) {
        if (!picture) return;
        const rect = stage.getBoundingClientRect();
        const anchorX = (clientX ?? (rect.left + rect.width/2)) - rect.left - rect.width/2;
        const anchorY = (clientY ?? (rect.top + rect.height/2)) - rect.top - rect.height/2;
        next = Math.min(32,Math.max(Math.min(1/64,scale),next));
        x = anchorX - (anchorX-x)*next/scale;
        y = anchorY - (anchorY-y)*next/scale;
        scale = next;
        fitMode = false;
        updateTransform();
    }

    function readAnimation(config, img) {
        if (!config || typeof config !== 'object') return null;
        const w = config.width ?? (config.height ? img.naturalWidth : Math.min(img.naturalWidth,img.naturalHeight));
        const h = config.height ?? (config.width ? img.naturalHeight : w);
        if (![w,h].every(n => Number.isInteger(n) && n > 0) || img.naturalWidth%w || img.naturalHeight%h) {
            alert.textContent = '动画帧尺寸无效，已打开整张贴图。';
            return null;
        }
        const columns = img.naturalWidth/w;
        const count = columns * (img.naturalHeight/h);
        if (count > 65536 && !Array.isArray(config.frames)) {
            alert.textContent = '动画帧数超过预览上限，已打开整张贴图。';
            return null;
        }
        const defaultTicks = Number.isInteger(config.frametime) && config.frametime > 0 ? config.frametime : 1;
        const frames = (Array.isArray(config.frames) && config.frames.length ? config.frames : Array.from({length:count},(_,i)=>i))
            .map(item => typeof item === 'number' ? {index:item,time:defaultTicks} : {index:item?.index,time:item?.time ?? defaultTicks})
            .filter(({index,time}) => Number.isInteger(index) && index >= 0 && index < count && Number.isInteger(time) && time > 0);
        if (!frames.length) {
            alert.textContent = '元数据没有有效动画帧，已打开整张贴图。';
            return null;
        }
        return {w,h,columns,frames};
    }

    function drawFrame() {
        if (!animation || whole) return;
        const {w,h,columns,frames} = animation;
        const {index,time} = frames[Number(frame.value)];
        const ctx = picture.getContext('2d');
        ctx.clearRect(0,0,w,h);
        ctx.drawImage(sheetImage,index%columns*w,Math.floor(index/columns)*h,w,h,0,0,w,h);
        $('frameInfo').value = `${Number(frame.value)+1} / ${frames.length} · 图集 #${index} · ${time} tick`;
    }

    function stop() {
        clearTimeout(timer);
        timer = undefined;
        $('play').textContent = '播放';
    }

    function display() {
        const isFrame = animation && !whole;
        picture = isFrame ? document.createElement('canvas') : sheetImage;
        picture.id = 'picture';
        if (isFrame) { picture.width = animation.w; picture.height = animation.h; }
        width = isFrame ? animation.w : sheetImage.naturalWidth;
        height = isFrame ? animation.h : sheetImage.naturalHeight;
        surface.replaceChildren(picture);
        surface.hidden = false;
        frame.disabled = $('play').disabled = $('exportFrame').disabled = !isFrame;
        $('sheet').setAttribute('aria-pressed',String(whole));
        $('sheet').textContent = whole ? '查看动画帧' : '查看整张图';
        if (isFrame) drawFrame();
        else $('frameInfo').value = '';
        $('readout').textContent = `${width} × ${height} 像素`;
        fit();
    }

    function setupGui(scaling) {
        const pane = $('guiPane');
        const demo = $('guiDemo');
        demo.hidden = true;
        if (!scaling || !['stretch','tile','nine_slice'].includes(scaling.type)) return;
        const sides = ['top','right','bottom','left'].map(side => Math.max(0,Number(typeof scaling.border === 'object' ? scaling.border?.[side] : scaling.border) || 0));
        const sw = Number(scaling.width) || sheetImage.naturalWidth;
        const sh = Number(scaling.height) || sheetImage.naturalHeight;
        if (sw <= 0 || sh <= 0) return;
        const img = `url("${pictureUrl}")`;
        pane.style.cssText = 'image-rendering:pixelated;max-width:100%;flex-shrink:0';
        if (scaling.type === 'nine_slice') {
            const pixels = sides.map((n,i)=>n*(i%2 ? sheetImage.naturalWidth/sw : sheetImage.naturalHeight/sh));
            pane.style.border = 'solid transparent';
            pane.style.borderWidth = sides.map(n=>n+'px').join(' ');
            pane.style.borderImage = `${img} ${pixels.join(' ')} fill ${scaling.stretch_inner ? 'stretch' : 'repeat'}`;
        } else {
            pane.style.backgroundImage = img;
            pane.style.backgroundSize = scaling.type === 'tile' ? `${sw}px ${sh}px` : '100% 100%';
        }
        const resize = () => {
            pane.style.width = $('guiWidth').value + 'px';
            pane.style.height = $('guiHeight').value + 'px';
        };
        $('guiWidth').oninput = $('guiHeight').oninput = resize;
        resize();
        demo.hidden = false;
    }

    async function select(path) {
        const ticket = ++selection;
        selected = path;
        for (const button of cards.children) button.setAttribute('aria-pressed',String(button.title === path));
        stop();
        if (pictureUrl) URL.revokeObjectURL(pictureUrl);
        pictureUrl = picture = sheetImage = animation = undefined;
        whole = false;
        surface.replaceChildren();
        surface.hidden = $('tools').hidden = $('details').hidden = $('animation').hidden = true;
        empty.hidden = false;
        empty.textContent = path ? '读取贴图…' : '资源包中没有支持的图片';
        alert.textContent = '';
        $('title').textContent = path.split('/').at(-1) || '贴图检视';
        $('path').textContent = path;
        $('readout').textContent = '';
        if (!path) return;
        try {
            const url = await makeUrl(files.get(path));
            if (ticket !== selection) { URL.revokeObjectURL(url); return; }
            pictureUrl = url;
            const img = new Image();
            img.alt = '';
            img.draggable = false;
            img.src = url;
            await img.decode();
            if (ticket !== selection) return;
            sheetImage = img;
            empty.hidden = true;
            $('tools').hidden = false;
            const meta = files.get(path + '.mcmeta');
            display();
            if (!meta) return;
            const source = await meta.async('string');
            if (ticket !== selection) return;
            $('metadata').textContent = source.slice(0,200000);
            $('details').hidden = false;
            $('guiDemo').hidden = true;
            try {
                const data = JSON.parse(source);
                animation = readAnimation(data?.animation,img);
                if (animation) {
                    frame.max = animation.frames.length - 1;
                    frame.value = '0';
                    $('animation').hidden = false;
                    display();
                }
                setupGui(data?.gui?.scaling);
            } catch { alert.textContent = '无法解析此贴图的 .mcmeta 文件。'; }
        } catch {
            if (ticket === selection) empty.textContent = '无法解码此贴图，请检查文件格式或内容。';
        }
    }

    function download(url,name) {
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        link.click();
    }

    fileInput.onchange = () => {
        const file = fileInput.files[0];
        if (file) void importFile(file,[...fileInput.files]);
        else { imports++; showFiles(new Map(vanilla),'Java 原版 26.4'); }
        fileInput.value = '';
    };
    const drop = $('drop');
    addEventListener('dragover',event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        drop.classList.add('over');
    });
    addEventListener('dragleave',event => { if (!event.relatedTarget) drop.classList.remove('over'); });
    addEventListener('drop',event => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        drop.classList.remove('over');
        if (event.dataTransfer.files.length === 1) void importFile(event.dataTransfer.files[0]);
        else alert.textContent = '请一次导入一个文件。';
    });
    search.oninput = category.onchange = filter;
    $('prev').onclick = () => { page--; renderList(); };
    $('next').onclick = () => { page++; renderList(); };
    $('fit').onclick = fit;
    $('actual').onclick = () => { x = y = 0; fitMode = false; scale = 1; updateTransform(); };
    $('zoom').oninput = () => zoomTo(2 ** Number($('zoom').value));
    $('grid').onchange = updateTransform;
    $('background').onchange = () => { stage.dataset.bg = $('background').value; };
    $('download').onclick = () => download(pictureUrl,selected.split('/').at(-1));
    $('sheet').onclick = () => { stop(); whole = !whole; display(); };
    frame.oninput = () => { stop(); drawFrame(); };
    $('play').onclick = () => {
        if (timer !== undefined) { stop(); return; }
        $('play').textContent = '暂停';
        const tick = () => {
            const current = Number(frame.value);
            timer = setTimeout(() => {
                frame.value = (current + 1) % animation.frames.length;
                drawFrame();
                tick();
            },Math.min(2147483647,animation.frames[current].time * 50));
        };
        tick();
    };
    $('exportFrame').onclick = () => {
        const filename = selected.split('/').at(-1).replace(/\.[^.]+$/,'') + '-frame-' + (Number(frame.value)+1) + '.png';
        picture.toBlob(blob => {
            if (!blob) return;
            const url = URL.createObjectURL(blob);
            download(url,filename);
            setTimeout(() => URL.revokeObjectURL(url),1000);
        });
    };

    for (const area of [stage,cards]) area.addEventListener('dragstart',event => event.preventDefault());
    stage.addEventListener('wheel',event => {
        if (!picture) return;
        event.preventDefault();
        zoomTo(scale * (event.deltaY < 0 ? Math.SQRT2 : Math.SQRT1_2),event.clientX,event.clientY);
    },{passive:false});
    stage.onpointerdown = event => {
        if (!picture || drag || event.button !== 0) return;
        drag = {id:event.pointerId,x:event.clientX-x,y:event.clientY-y};
        stage.setPointerCapture(event.pointerId);
        stage.classList.add('dragging');
    };
    stage.onlostpointercapture = () => { drag = null; stage.classList.remove('dragging'); };
    stage.onpointermove = event => {
        if (!picture) return;
        if (drag?.id === event.pointerId) {
            x = event.clientX-drag.x; y = event.clientY-drag.y;
            fitMode = false;
            updateTransform();
        }
        const rect = surface.getBoundingClientRect();
        const px = Math.floor((event.clientX-rect.left)/scale);
        const py = Math.floor((event.clientY-rect.top)/scale);
        const size = `${width} × ${height} 像素`;
        if (px < 0 || py < 0 || px >= width || py >= height) { $('readout').textContent = size; return; }
        sample.clearRect(0,0,1,1);
        sample.drawImage(picture,px,py,1,1,0,0,1,1);
        const color = Array.from(sample.getImageData(0,0,1,1).data);
        const hex = color.map(channel => channel.toString(16).padStart(2,'0')).join('').toUpperCase();
        $('readout').textContent = `${size} · X ${px} Y ${py} · #${hex} · RGBA(${color.join(', ')})`;
    };
    stage.onpointerleave = () => { if (picture) $('readout').textContent = `${width} × ${height} 像素`; };
    stage.onkeydown = event => {
        if (!picture) return;
        const offset = {ArrowLeft:[-24,0],ArrowRight:[24,0],ArrowUp:[0,-24],ArrowDown:[0,24]}[event.key];
        if (offset) {
            x += offset[0]; y += offset[1];
            fitMode = false;
            updateTransform();
        } else if (event.key === '0') fit();
        else if (event.key === '+' || event.key === '=') zoomTo(scale * Math.SQRT2);
        else if (event.key === '-') zoomTo(scale * Math.SQRT1_2);
        else return;
        event.preventDefault();
    };
    new ResizeObserver(() => { if (fitMode) fit(); }).observe(stage);
    void JSZip.loadAsync(vanillaPreviewArchive,{base64:true}).then(zip => {
        for (const entry of Object.values(zip.files)) if (!entry.dir) vanilla.set(entry.name,entry);
        if (!imports) showFiles(new Map(vanilla),'Java 原版 26.4');
    }).catch(error => { alert.textContent = '无法打开原版贴图库。'+error.message; }).finally(() => {
        window.loomPackReady = true; window.dispatchEvent(new Event('loom-pack-ready'));
    });
})();
