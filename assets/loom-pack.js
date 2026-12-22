(() => {
    const scope = new URL('.',location.href).href;
    const input = document.querySelector('#packInput, #pack');
    if (!input || window.top !== window) return;

    const dialog = document.createElement('dialog');
    dialog.className = 'loom-pack-dialog';
    dialog.setAttribute('aria-labelledby','loom-pack-title');
    dialog.innerHTML = `
        <h2 id="loom-pack-title">材质包顺序</h2>
        <p>越靠上，优先级越高。</p>
        <label for="loom-pack-file">添加 Java 材质包 ZIP</label>
        <input id="loom-pack-file" type="file" accept=".zip" multiple>
        <ol class="loom-pack-order" aria-label="从最高到最低优先级"></ol>
        <p class="loom-pack-message" role="status"></p>
        <div class="loom-pack-actions">
            <button type="button" data-apply>应用到全部页面</button>
            <button type="button" data-original>跳过，使用原版</button>
            <button type="button" data-close hidden>取消</button>
        </div>`;
    document.body.append(dialog);
    const pick = dialog.querySelector('input');
    const order = dialog.querySelector('ol');
    const message = dialog.querySelector('[role="status"]');
    const original = dialog.querySelector('[data-original]');
    const confirm = dialog.querySelector('[data-apply]');
    const close = dialog.querySelector('[data-close]');
    const toolbar = document.createElement('div');
    toolbar.className = 'loom-pack-toolbar';
    const active = document.createElement('div');
    active.className = 'loom-pack-active';
    const cover = document.createElement('span');
    cover.className = 'loom-current-cover';
    cover.hidden = true;
    const label = document.createElement('span');
    label.className = 'loom-pack-label';
    label.setAttribute('aria-live','polite');
    label.textContent = '原版';
    label.setAttribute('aria-label','当前材质：原版');
    const change = document.createElement('button');
    change.type = 'button';
    change.textContent = '导入材质包';
    const extra = document.createElement('span');
    extra.className = 'loom-pack-extra';
    extra.hidden = true;
    active.append(cover,label,extra);
    toolbar.append(active,change);
    const nav = document.querySelector('.loom-nav');
    const shell = document.createElement('header');
    shell.className = 'loom-shell';
    nav.before(shell);
    shell.append(nav,toolbar);

    let current, draft = [], pending = false, applying = false, ready = window.loomPackReady;
    let deferred, storageError = false;
    const stateFiles = state => state?.files ?? (state?.file ? [state.file] : []);
    const db = new Promise((resolve,reject) => {
        const request = indexedDB.open('mc-loom-resource-packs',1);
        request.onupgradeneeded = () => request.result.createObjectStore('workspace');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('loom-pack:'+scope) : null;

    async function read() {
        const storage = await db;
        return new Promise((resolve,reject) => {
            const request = storage.transaction('workspace').objectStore('workspace').get(scope);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async function write(state) {
        const storage = await db;
        return new Promise((resolve,reject) => {
            const transaction = storage.transaction('workspace','readwrite');
            transaction.objectStore('workspace').put(state,scope);
            transaction.oncomplete = resolve;
            transaction.onabort = () => reject(transaction.error);
        });
    }

    function deliver(state) {
        if (!ready) { deferred = state; return; }
        const transfer = new DataTransfer();
        for (const file of stateFiles(state)) transfer.items.add(file);
        input.multiple = true;
        input.files = transfer.files;
        applying = true;
        try { input.dispatchEvent(new Event('change',{bubbles:true})); }
        finally { applying = false; }
    }

    function apply(state) {
        if (!state || current?.id === state.id) return;
        const previouslyLoaded = stateFiles(current).length > 0;
        if (!current && dialog.open && !draft.length && !pending) dialog.close();
        current = state;
        const files = stateFiles(state);
        const first = files[0];
        cover.hidden = !first;
        cover.replaceChildren(...(first
            ? [loomResources.badge(loomResources.open(first).then(loomResources.cover),first.name)] : []));
        label.textContent = first?.name || '原版';
        extra.hidden = files.length < 2;
        extra.textContent = '+'+(files.length-1);
        extra.title = files.slice(1).map(file => file.name).join('\n');
        label.title = first ? '当前材质（从高到低）\n'+files.map(file => file.name).join('\n') : '当前材质：原版';
        label.setAttribute('aria-label',label.title);
        change.textContent = files.length ? '更换材质包' : '导入材质包';
        if (files.length || previouslyLoaded) deliver(state);
    }

    async function sync() {
        try {
            const state = await read();
            if (!pending) apply(state);
            return state;
        } catch {
            storageError = true;
            return undefined;
        }
    }

    function renderOrder(focusIndex, focusAction) {
        order.replaceChildren();
        for (const [index,file] of draft.entries()) {
            const row = document.createElement('li');
            const title = document.createElement('span');
            title.className = 'loom-pack-row-title';
            const filename = document.createElement('span');
            filename.className = 'loom-pack-filename';
            filename.title = filename.textContent = file.name;
            title.append(loomResources.badge(loomResources.open(file).then(loomResources.cover),file.name),filename);
            row.append(title);
            function button(text, action, enabled, run) {
                const control = document.createElement('button');
                control.type = 'button';
                control.textContent = text;
                control.dataset.action = action;
                control.setAttribute('aria-label',action+' '+file.name);
                control.disabled = pending || !enabled;
                control.onclick = run;
                row.append(control);
            }
            function move(offset, action) {
                const next = index+offset;
                [draft[index],draft[next]] = [draft[next],draft[index]];
                renderOrder(next,action);
            }
            button('↑','上移',index>0,() => move(-1,'上移'));
            button('↓','下移',index+1<draft.length,() => move(1,'下移'));
            button('移除','移除',true,() => {
                draft.splice(index,1);
                renderOrder(Math.min(index,draft.length-1),'移除');
            });
            order.append(row);
        }
        order.hidden = !draft.length;
        confirm.disabled = pending || !draft.length;
        if (focusAction) {
            const row = order.children[focusIndex];
            (row?.querySelector(`[data-action="${focusAction}"]:not(:disabled)`)
                || row?.querySelector('button:not(:disabled)') || pick).focus();
        }
    }

    function open() {
        draft = [...stateFiles(current)];
        pick.value = '';
        message.textContent = storageError ? '共享存储不可用，选择仅应用到本页。' : '';
        original.textContent = stateFiles(current).length ? '恢复原版' : '跳过，使用原版';
        close.hidden = !current;
        renderOrder();
        if (!dialog.open) dialog.showModal();
    }

    function setPending(value) {
        pending = value;
        pick.disabled = original.disabled = close.disabled = value;
        renderOrder();
    }

    async function add(files) {
        if (pending || !files.length) return;
        if (!dialog.open) open();
        setPending(true);
        message.textContent = '正在检查 ZIP…';
        const failures = [];
        for (const file of files) {
            try {
                const zip = await loomResources.open(file);
                if (!Object.values(zip.files).some(entry => !entry.dir && /(?:^|\/)assets\/[^/]+\//.test(entry.name))) {
                    throw new Error('找不到 Java 材质包的 assets 目录。');
                }
                if (!draft.some(other => other.name === file.name && other.size === file.size && other.lastModified === file.lastModified)) {
                    draft.push(file);
                }
            } catch (error) { failures.push(file.name+'：'+error.message); }
        }
        message.textContent = failures.join(' ');
        pick.value = '';
        setPending(false);
    }

    async function commit(files) {
        if (pending) return;
        setPending(true);
        const state = {id:crypto.randomUUID(),files:[...files]};
        try { await write(state); }
        catch { storageError = true; }
        if (dialog.open) dialog.close();
        if (!storageError) channel?.postMessage('changed');
        apply(state);
        if (storageError) label.textContent += '（仅本页）';
        setPending(false);
    }

    change.onclick = open;
    close.onclick = () => dialog.close();
    original.onclick = () => void commit([]);
    confirm.onclick = () => void commit(draft);
    pick.onchange = () => void add([...pick.files]);
    dialog.addEventListener('cancel',event => {
        if (pending || !current) event.preventDefault();
    });
    document.addEventListener('change',event => {
        if (applying || event.target !== input || !input.files.length) return;
        const files = [...input.files];
        if (!files.every(file => /\.zip$/i.test(file.name))) return;
        event.stopImmediatePropagation();
        void add(files);
    },true);
    function sharedDropTarget(target) {
        return target instanceof Element && !target.closest('[data-input]:not([data-input="packInput"]), input[type=file]:not(#pack):not(#packInput):not(#loom-pack-file)');
    }
    document.addEventListener('dragover',event => {
        if (sharedDropTarget(event.target) && event.dataTransfer?.types.includes('Files')) event.preventDefault();
    },true);
    document.addEventListener('drop',event => {
        const target = event.target;
        if (!sharedDropTarget(target)) return;
        const files = [...(event.dataTransfer?.files || [])];
        if (!files.length || !files.every(file => /\.zip$/i.test(file.name))) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        for (const zone of document.querySelectorAll('.drag-over,.over')) zone.classList.remove('drag-over','over');
        void add(files);
    },true);
    document.addEventListener('click',event => {
        if (!(event.target instanceof Element) || !event.target.closest('#clearPacksBtn') || !stateFiles(current).length) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        open();
    },true);
    window.addEventListener('loom-pack-ready',() => {
        ready = true;
        if (deferred) deliver(deferred);
        deferred = undefined;
    });
    window.addEventListener('focus',() => void sync());
    window.addEventListener('pageshow',event => { if (event.persisted) void sync(); });
    if (channel) channel.onmessage = () => void sync();
    void sync().then(state => { if (!state && !current && !pending) open(); });
})();
