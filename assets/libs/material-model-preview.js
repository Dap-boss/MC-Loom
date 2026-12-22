/* Draw Java item model JSON into a square icon shared by the menu, cursor and slots. */
function createMinecraftMaterialPreview({ readJson, loadTexture, sourceRect }) {
    const models = new Map();
    const images = new Map();
    const faceVertices = {
        down: ['001', '000', '100', '101'],
        up: ['010', '011', '111', '110'],
        north: ['110', '100', '000', '010'],
        south: ['011', '001', '101', '111'],
        west: ['010', '000', '001', '011'],
        east: ['111', '101', '100', '110']
    };
    let renderer;
    let disposed = false;
    const radians = (degrees) => degrees * Math.PI / 180;

    function resource(id) {
        const match = /^([a-z0-9_.-]+:)?([a-z0-9_./-]+)$/.exec(id ?? '');
        if (!match || match[2].split('/').some(part => !part || part === '.' || part === '..')) return null;
        return [match[1]?.slice(0, -1) || 'minecraft', match[2]];
    }

    function resolvePath(id, folder) {
        const location = resource(id);
        return location && 'assets/' + location[0] + '/' + folder + '/' + location[1] + '.json';
    }

    function itemParts(node, depth = 0) {
        if (!node || depth > 16) return [];
        switch (node.type?.replace(/^minecraft:/, '')) {
            case 'model':
            case 'special': return [node];
            case 'composite': return node.models.flatMap(model => itemParts(model, depth + 1));
            case 'select': {
                const gui = node.property?.replace(/^minecraft:/, '') === 'display_context'
                    ? node.cases?.find(entry => [entry.when].flat().includes('gui')) : null;
                return itemParts(gui?.model || node.fallback, depth + 1);
            }
            case 'condition': return itemParts(node.on_false, depth + 1);
            case 'range_dispatch':
                return itemParts(node.fallback || node.entries?.find(entry => entry.threshold <= 0)?.model, depth + 1);
            default: return [];
        }
    }

    async function resolveModel(id) {
        const model = { textures: {}, gui: null, elements: null, light: null };
        const visited = new Set();
        let path = resolvePath(id, 'models');
        while (path && !visited.has(path) && visited.size < 32) {
            visited.add(path);
            if (!models.has(path)) models.set(path, readJson(path));
            const current = await models.get(path);
            if (!current) break;
            for (const [key, val] of Object.entries(current.textures || {})) {
                if (!Object.hasOwn(model.textures, key)) Object.defineProperty(model.textures, key, { value: val });
            }
            model.gui ??= current.display?.gui;
            model.light ??= current.gui_light;
            model.elements ??= current.elements;
            path = resolvePath(current.parent, 'models');
        }
        return model;
    }

    function textureReference(model, texture) {
        const visited = new Set();
        if (Object.hasOwn(model.textures, texture)) texture = '#' + texture;
        while (typeof texture === 'string' && texture.startsWith('#') && !visited.has(texture)) {
            visited.add(texture);
            texture = model.textures[texture.slice(1)];
        }
        return typeof texture === 'string' ? { sprite: texture } : texture;
    }

    function imageFor(model, texture) {
        const location = resource(textureReference(model, texture)?.sprite);
        if (!location) return Promise.resolve(null);
        const path = (location[0] === 'minecraft' ? '' : location[0] + ':') + '/' + location[1];
        if (!images.has(path)) images.set(path, loadTexture(path));
        return images.get(path);
    }

    function colorFor(tints, index) {
        const tint = tints?.[index];
        if (!tint) return 0xffffff;
        if (tint.type?.replace(/^minecraft:/, '') === 'grass') return 0x7cbd6b;
        const value = tint.value ?? tint.default;
        if (typeof value === 'number') return value & 0xffffff;
        if (Array.isArray(value) && value.length === 3) {
            return value.reduce((rgb, channel) => (rgb << 8) | Math.round(channel * 255), 0) & 0xffffff;
        }
        return 0xffffff;
    }

    function canvasOf(size) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        return canvas;
    }

    function layeredImage(texture, color, rect = sourceRect(texture)) {
        const canvas = document.createElement('canvas');
        canvas.width = rect.w;
        canvas.height = rect.h;
        const context = canvas.getContext('2d');
        const source = texture.baseTexture.resource.source;
        context.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
        if (color !== 0xffffff) {
            context.globalCompositeOperation = 'multiply';
            context.fillStyle = '#' + color.toString(16).padStart(6, '0');
            context.fillRect(0, 0, rect.w, rect.h);
            context.globalCompositeOperation = 'destination-in';
            context.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
        }
        return canvas;
    }

    async function iconTexture(canvas) {
        const image = new Image();
        image.src = canvas.toDataURL();
        await image.decode();
        const texture = PIXI.Texture.from(image);
        texture.mcLoomGenerated = true;
        return texture;
    }

    async function drawGenerated(parts) {
        const layers = [];
        for (const { model, tints } of parts) {
            for (let index = 0; index < 16; index++) {
                const resource = model.textures['layer' + index];
                if (!resource) continue;
                const texture = await imageFor(model, resource);
                if (texture?.baseTexture?.valid) layers.push([texture, colorFor(tints, index), model.gui]);
            }
        }
        if (!layers.length) return null;
        let size = 16;
        for (const [texture] of layers) {
            const { w, h } = sourceRect(texture);
            size = Math.max(size, w, h);
        }
        if (layers.length === 1 && layers[0][1] === 0xffffff && !layers[0][2]) {
            const texture = layers[0][0];
            const { w, h } = sourceRect(texture);
            if (w === h && w === texture.baseTexture.width && h === texture.baseTexture.height) return texture;
        }
        const canvas = canvasOf(Math.min(size, 256));
        const context = canvas.getContext('2d');
        context.imageSmoothingEnabled = false;
        for (const [texture, color, display] of layers) {
            const rotation = new THREE.Euler(...(display?.rotation || [0, 0, 0]).map(radians), 'XYZ');
            const matrix = new THREE.Matrix4().makeRotationFromEuler(rotation);
            matrix.scale(new THREE.Vector3(...(display?.scale || [1, 1, 1])));
            const [x, y] = display?.translation || [0, 0, 0];
            const m = matrix.elements;
            const size = canvas.width;
            context.setTransform(m[0], -m[1], -m[4], m[5], size * (.5 + x / 16), size * (.5 - y / 16));
            context.drawImage(layeredImage(texture, color), -size / 2, -size / 2, size, size);
        }
        return iconTexture(canvas);
    }

    function defaultUV(face, [x0, y0, z0], [x1, y1, z1]) {
        switch (face) {
            case 'up': return [x0, z0, x1, z1];
            case 'down': return [x0, 16 - z1, x1, 16 - z0];
            case 'north': return [16 - x1, 16 - y1, 16 - x0, 16 - y0];
            case 'south': return [x0, 16 - y1, x1, 16 - y0];
            case 'west': return [z0, 16 - y1, z1, 16 - y0];
            case 'east': return [16 - z1, 16 - y1, 16 - z0, 16 - y0];
        }
    }

    function rotationFor(rotation) {
        if (rotation?.axis) {
            return ['x', 'y', 'z'].map(axis => axis === rotation.axis ? (rotation.angle || 0) : 0);
        }
        return [rotation?.x || 0, rotation?.y || 0, rotation?.z || 0];
    }

    function elementGeometry(element, direction, face) {
        const angles = rotationFor(element.rotation).map(radians);
        const rotation = new THREE.Euler(...angles, 'XYZ');
        const origin = new THREE.Vector3(...(element.rotation?.origin || [8, 8, 8]));
        const rescale = new THREE.Vector3(1, 1, 1);
        if (element.rotation?.rescale && element.rotation.axis) {
            const axis = element.rotation.axis;
            const factor = 1 / Math.max(0.25, Math.abs(Math.cos(radians(element.rotation.angle))));
            for (const key of ['x', 'y', 'z']) if (key !== axis) rescale[key] = factor;
        }
        const [u0, v0, u1, v1] = face.uv || defaultUV(direction, element.from, element.to);
        const quarters = ((Math.round((face.rotation || 0) / 90) % 4) + 4) % 4;
        const corners = [[u0, v0], [u0, v1], [u1, v1], [u1, v0]];
        const xyz = [];
        const uv = [];
        faceVertices[direction].forEach((corner, index) => {
            const position = new THREE.Vector3(...Array.from(corner, (value, axis) =>
                (value === '0' ? element.from : element.to)[axis]));
            position.sub(origin).multiply(rescale).applyEuler(rotation).add(origin).addScalar(-8);
            if (element.meshPose) {
                position.addScalar(8);
                for (const [offset, angles] of element.meshPose) {
                    position.applyEuler(new THREE.Euler(...angles, 'ZYX')).add(new THREE.Vector3(...offset));
                }
                position.applyEuler(new THREE.Euler(...element.meshRotation)).add(new THREE.Vector3(...element.meshOffset));
            }
            if (element.blockRotation) position.applyEuler(new THREE.Euler(...element.blockRotation, 'YXZ'));
            if (element.blockOffset) position.add(new THREE.Vector3(...element.blockOffset));
            xyz.push(...position);
            const modelPartOffset = element.meshPose && direction !== 'up' && direction !== 'down' ? 2 : 0;
            const [u, v] = corners[(index + quarters + modelPartOffset) % 4];
            uv.push(u / 16, 1 - v / 16);
        });
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geometry.setIndex([0, 1, 2, 0, 2, 3]);
        geometry.computeVertexNormals();
        return geometry;
    }

    async function drawElements(parts, resolution = 96, live = false) {
        const groups = [];
        for (const { model, tints } of parts) {
            const quads = [];
            const elements = model.elements || [];
            for (const [elementIndex, element] of elements.slice(0, 256).entries()) {
                if (!Array.isArray(element.from) || !Array.isArray(element.to)) continue;
                for (const [direction, face] of Object.entries(element.faces || {})) {
                    if (!Object.hasOwn(faceVertices, direction)) continue;
                    quads.push(imageFor(model, face.texture).then(texture =>
                        ({ texture, element, elementIndex, direction, face })));
                }
            }
            const resolved = await Promise.all(quads);
            if (resolved.length) groups.push({ quads: resolved, model, tints });
        }
        if (!groups.length || groups.some(group => group.quads.some(({ texture }) => !texture?.baseTexture?.valid))) return null;

        if (disposed) return null;
        renderer ??= new THREE.WebGLRenderer({ alpha: true, antialias: true });
        renderer.setClearColor(0, 0);
        renderer.outputEncoding = THREE.sRGBEncoding;
        if (renderer.domElement.width !== resolution || renderer.domElement.height !== resolution) renderer.setSize(resolution, resolution, false);
        const scene = new THREE.Scene();
        const camera = new THREE.OrthographicCamera(-8, 8, 8, -8, 1, 100);
        camera.position.z = 48;
        const gpuTextures = new Map();
        const meshes = [];
        const light = new THREE.Vector3(-0.4, 0.8, 0.55).normalize();
        const cleanup = () => {
            for (const mesh of meshes) {
                mesh.geometry.dispose();
                mesh.material.dispose();
            }
            for (const map of gpuTextures.values()) map.dispose();
        };
        let retained = false;
        try {
            for (const { quads, model, tints } of groups) {
                const group = new THREE.Group();
                const display = model.gui || {};
                group.rotation.set(...(display.rotation || [0, 0, 0]).map(radians), 'XYZ');
                group.scale.set(...(display.scale || [1, 1, 1]));
                group.position.set(...(display.translation || [0, 0, 0]));
                scene.add(group);
                for (const { texture, element, elementIndex, direction, face } of quads) {
                    if (!gpuTextures.has(texture)) {
                        const rect = sourceRect(texture, model.previewFrame);
                        const { w, h } = rect;
                        const map = w === texture.baseTexture.width && h === texture.baseTexture.height
                            ? new THREE.Texture(texture.baseTexture.resource.source)
                            : new THREE.CanvasTexture(layeredImage(texture, 0xffffff, rect));
                        map.needsUpdate = true;
                        map.magFilter = map.minFilter = THREE.NearestFilter;
                        map.generateMipmaps = false;
                        map.encoding = THREE.sRGBEncoding;
                        gpuTextures.set(texture, map);
                    }
                    const geometry = elementGeometry(element, direction, face);
                    const normal = new THREE.Vector3().fromBufferAttribute(geometry.attributes.normal, 0)
                        .applyEuler(group.rotation);
                    const shade = model.light === 'front' || element.shade === false ? 1 : 0.58 + Math.max(0, normal.dot(light)) * 0.42;
                    const translucent = !!textureReference(model, face.texture)?.force_translucent;
                    const material = new THREE.MeshBasicMaterial({
                        map: gpuTextures.get(texture),
                        transparent: translucent,
                        depthWrite: !translucent,
                        color: new THREE.Color(colorFor(tints, face.tintindex)).convertSRGBToLinear().multiplyScalar(shade),
                        alphaTest: 0.1,
                        polygonOffset: true,
                        polygonOffsetUnits: -elementIndex * 0.125
                    });
                    const mesh = new THREE.Mesh(geometry, material);
                    meshes.push(mesh);
                    group.add(mesh);
                }
            }
            if (parts.some(part => part.model.special)) {
                const box = new THREE.Box3().setFromObject(scene);
                const center = box.getCenter(new THREE.Vector3());
                const half = Math.max(8, Math.max(box.max.x - box.min.x, box.max.y - box.min.y) / 2);
                camera.left = center.x - half;
                camera.right = center.x + half;
                camera.top = center.y + half;
                camera.bottom = center.y - half;
                camera.position.z = box.max.z + 24;
                camera.updateProjectionMatrix();
            }
            renderer.render(scene, camera);
            if (live) {
                retained = true;
                const activeRenderer = renderer;
                let released = false;
                return {
                    canvas: activeRenderer.domElement,
                    rotate(yaw, pitch) {
                        if (released || disposed) return;
                        for (const group of scene.children) group.rotation.set(radians(pitch), radians(yaw), 0, 'XYZ');
                        activeRenderer.render(scene, camera);
                    },
                    dispose() {
                        if (released) return;
                        released = true;
                        cleanup();
                    }
                };
            }
            const canvas = canvasOf(resolution);
            canvas.getContext('2d').drawImage(renderer.domElement, 0, 0);
            return iconTexture(canvas);
        } finally {
            if (!retained) cleanup();
        }
    }

    async function resolveSpecial(part) {
        const data = await readJson('data/material-special-models.json');
        if (!data) return null;
        const kind = part.model.type?.replace(/^minecraft:/, '');
        const textureName = part.model.texture?.replace(/^minecraft:/, '');
        const skinned = {
            skeleton: 'skeleton/skeleton', wither_skeleton: 'skeleton/wither_skeleton',
            zombie: 'zombie/zombie', creeper: 'creeper/creeper',
            player: 'player/wide/steve', piglin: 'piglin/piglin', dragon: 'enderdragon/dragon'
        };
        const dyes = {
            white: 0xf9fffe, orange: 0xf9801d, magenta: 0xc74ebd, light_blue: 0x3ab3da,
            yellow: 0xfed83d, lime: 0x80c71f, pink: 0xf38baa, gray: 0x474f52,
            light_gray: 0x9d9d97, cyan: 0x169c9c, purple: 0x8932b8, blue: 0x3c44aa,
            brown: 0x835432, green: 0x5e7c16, red: 0xb02e26, black: 0x1d1d21
        };
        const skull = kind === 'player_head' ? 'player' : part.model.kind;
        let layers;
        if (kind === 'banner') layers = [
            ['banner', 'entity/banner_base', 64, 64, 0, [Math.PI, 0, 0]],
            ['flag', 'entity/banner_base', 64, 64, dyes[part.model.color] ?? dyes.white, [Math.PI, 0, 0]]
        ];
        if (kind === 'shield') layers = [['shield', 'entity/shield/shield_base_nopattern', 64, 64]];
        if (kind === 'shulker_box' && textureName) layers = [
            ['shulker', 'entity/shulker/' + textureName, 64, 64, 0, [Math.PI, 0, 0]]
        ];
        if (kind === 'conduit') layers = [
            ['conduit', 'entity/conduit/base', 32, 16, 0, [0, 0, 0]]
        ];
        if (kind === 'decorated_pot') layers = [
            ['pot_base', 'entity/decorated_pot/decorated_pot_base', 32, 32, 0, [0, 0, 0]],
            ['pot_sides', 'entity/decorated_pot/decorated_pot_side', 16, 16, 0, [0, 0, 0]]
        ];
        if (kind === 'bed' && textureName) layers = [
            ['bed_head', 'entity/bed/' + textureName, 64, 64, 0, [Math.PI / 2, 0, 0], [0, 9, 0]],
            ['bed_foot', 'entity/bed/' + textureName, 64, 64, 0, [Math.PI / 2, 0, 0], [0, 9, -16]]
        ];
        if (kind === 'copper_golem_statue' && textureName) layers = [
            ['golem', textureName.replace('textures/', '').replace('.png', ''), 64, 64]
        ];
        if (kind === 'chest' && textureName) layers = [
            ['chest', 'entity/chest/' + textureName, 64, 64, 0, [0, 0, 0]]
        ];
        if (skinned[skull]) {
            const key = ['piglin', 'dragon'].includes(skull) ? skull : ['zombie', 'player'].includes(skull) ? 'humanoid' : 'skull';
            const width = skull === 'dragon' ? 256 : 64;
            const height = ['skeleton', 'wither_skeleton', 'creeper'].includes(skull) ? 32 : width;
            layers = [[key, 'entity/' + skinned[skull], width, height]];
        }
        if (!layers) return null;

        const base = await resolveModel(part.base);
        const elements = [];
        const tints = [];
        for (const [key, texture, width, height, tint, rotation = [0, 0, Math.PI], offset = [0, 0, 0]] of layers) {
            const tintindex = tint ? tints.push({ value: tint }) - 1 : -1;
            for (const [[u, v], [x, y, z, w, h, d], meshPose, inflate] of data[key] || []) {
                const rects = {
                    west: [u, v + d, u + d, v + d + h],
                    north: [u + d, v + d, u + d + w, v + d + h],
                    east: [u + d + w, v + d, u + 2 * d + w, v + d + h],
                    south: [u + 2 * d + w, v + d, u + 2 * d + 2 * w, v + d + h],
                    down: [u + d, v, u + d + w, v + d],
                    up: [u + d + w, v + d, u + d + 2 * w, v]
                };
                const faces = Object.fromEntries(Object.entries(rects).map(([side, rect]) => [side, {
                    texture, tintindex, uv: rect.map((n, index) => n * 16 / (index % 2 ? height : width))
                }]));
                const correctedPose = kind === 'bed' ? [...meshPose, [[16, 16, 0], [0, 0, Math.PI]]]
                    : skinned[skull] && ['head', 'player_head'].includes(kind) ? [...meshPose, [[0, 0, 0], [0, Math.PI, 0]]]
                    : meshPose;
                elements.push({ from: [x - inflate, y - inflate, z - inflate], to: [x + w + inflate, y + h + inflate, z + d + inflate],
                    faces, meshPose: correctedPose, meshRotation: rotation, meshOffset: offset });
            }
        }
        if (!elements.length) return null;
        return { model: { ...base, elements, special: true }, tints };
    }

    async function render(id, resolution = 96, live = false) {
        const definition = await readJson(resolvePath(id, 'items'));
        const parts = definition ? itemParts(definition.model) : [{ model: 'item/' + id }];
        const resolved = (await Promise.all(parts.map(async (part) =>
            part.type?.endsWith('special') ? resolveSpecial(part) : { model: await resolveModel(part.model), tints: part.tints }
        ))).filter(Boolean);
        if (resolved.some(part => part.model.elements?.length)) return drawElements(resolved, resolution, live);
        return drawGenerated(resolved);
    }

    async function renderBlock(id, state, yaw = 225, pitch = 30, resolution = 96, live = false) {
        const door = id.endsWith('_door');
        const bed = id.endsWith('_bed');
        const scale = door || bed ? .43 : .62;
        const gui = { rotation: [pitch, yaw, 0], scale: [scale, scale, scale] };
        if (['water', 'lava', 'bubble_column'].includes(id)) {
            const liquid = id === 'lava' ? 'lava' : 'water';
            const level = Number(state.level || 0);
            const top = level >= 8 ? 16 : Math.max(2, 16 - level * 2);
            const faces = Object.fromEntries(Object.keys(faceVertices).map(direction => [
                direction, { texture: 'block/' + liquid + ((level && direction !== 'up' && direction !== 'down') ? '_flow' : '_still'),
                             tintindex: 0, uv: [0, 0, 16, 16] }
            ]));
            const model = { gui, textures: {}, previewFrame: Number(state.frame || 0),
                elements: [{from:[0,0,0], to:[16,top,16], faces}] };
            return drawElements([{model, tints: [{value: liquid === 'water' ? 0x3f76e4 : 0xffffff}]}], resolution, live);
        }
        const definition = await readJson(resolvePath(id, 'blockstates'));
        if (!definition) return null;
        const matches = (values, selected) => Object.entries(values).every(([key, value]) => {
            if (key === 'AND') return value.every(rule => matches(rule, selected));
            if (key === 'OR') return value.some(rule => matches(rule, selected));
            const condition = String(value);
            return condition.startsWith('!')
                ? !condition.slice(1).split('|').includes(String(selected[key]))
                : condition.split('|').includes(String(selected[key]));
        });
        const choices = [];
        function selectModels(selected, offset) {
            const add = options => {
                const choice = Array.isArray(options) ? options[0] : options;
                if (choice?.model) choices.push({ ...choice, offset });
            };
            for (const [condition, options] of Object.entries(definition.variants || {})) {
                const rule = Object.fromEntries(condition.split(',').filter(Boolean).map(term => term.split('=')));
                if (!matches(rule, selected)) continue;
                add(options);
                break;
            }
            for (const part of definition.multipart || []) {
                if (!part.when || matches(part.when, selected)) add(part.apply);
            }
        }
        if (door) {
            selectModels({ ...state, half: 'lower' }, [0, -8, 0]);
            selectModels({ ...state, half: 'upper' }, [0, 8, 0]);
        } else if (bed) {
            const facing = { north: [0,0,-8], south: [0,0,8], east: [8,0,0], west: [-8,0,0] };
            const head = facing[state.facing] || facing.north;
            selectModels({ ...state, part: 'foot' }, head.map(value => -value));
            selectModels({ ...state, part: 'head' }, head);
        } else {
            selectModels(state, [0, 0, 0]);
        }
        const tints = [{ type: 'constant', value: 0xffffff }];
        if (id === 'grass_block' || /grass|fern|vine/.test(id)) tints[0] = { type: 'grass' };
        else if (id.endsWith('_leaves') && !/azalea|cherry|pale_oak/.test(id)) tints[0] = { type: 'constant', value: 0x82ae62 };
        const parts = await Promise.all(choices.filter(choice => choice?.model).map(async choice => {
            const model = await resolveModel(choice.model);
            const blockRotation = [radians(-(choice.x || 0)), radians(-(choice.y || 0)), 0];
            model.elements = model.elements?.map(element => ({ ...element, blockRotation, blockOffset: choice.offset }));
            model.gui = gui;
            return { model, tints };
        }));
        if (parts.some(part => part.model.elements?.length)) return drawElements(parts, resolution, live);
        const itemId = id.replace(/_wall_(banner|head|skull)$/, '_$1');
        return render(itemId, resolution, live);
    }

    return {
        render,
        renderBlock,
        dispose() {
            disposed = true;
            renderer?.forceContextLoss();
            renderer?.dispose();
            renderer = null;
        }
    };
}
