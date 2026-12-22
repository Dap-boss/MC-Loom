(() => {
    const $ = id => document.getElementById(id);
    const viewport = $('entityViewport'), status = $('entityStatus');
    const search = $('entitySearch'), gallery = $('entityGallery'), category = $('entityCategory');
    const skinPage = document.body.hasAttribute('data-player-skins');
    const oxidation = $('entityOxidation');
    const isPlayer = id => id === 'minecraft:player' || id === 'minecraft:player_slim';
    const copperPath = 'assets/minecraft/textures/entity/copper_golem/copper_golem';
    const isSheep = id => /^minecraft:sheep(?:_baby)?$/.test(id);
    const layerKey = () => {
        const key = layerSelect.value.split('|').at(-1);
        return key === 'sheared' ? 'main' : key;
    };
    let selected = '', skinImage, skinFilename = '', skinImport = 0;
    let avatarGeneration = 0, avatarRenderer;
    const layerSelect = $('entityLayer'), textureSelect = $('entityTexture');
    let renderer, scene, camera, object, catalog, names, labels, base, ready;
    const motion = createEntityMotion(draw);
    let viewportWidth, viewportHeight;
    let center, radius = 1, yaw = .65, pitch = .23, zoom = 1, drag;
    const layerNames = {
        armor:'护甲',bioluminescent:'生物荧光',boots:'靴子',cage:'外笼',cape:'披风',
        chestplate:'胸甲',collar:'项圈',decor:'装饰',ears:'耳朵',eye:'眼睛',eyes:'双眼',
        flag:'旗面',heart:'心脏',helmet:'头盔',leggings:'护腿',main:'主体',outer:'外层',
        pattern:'花纹',pulsating_spots:'脉动斑点',saddle:'鞍',shell:'外壳',
        tendrils:'触须',water_patch:'挡水层',wind:'旋风',wool:'羊毛',wool_undercoat:'底层羊毛'
    };
    let revision = 0, imports = 0;
    let pack = new Map();
    const vector = xyz => new THREE.Vector3(...xyz);
    const rotation = xyz => new THREE.Euler(...xyz,'ZYX');

    function dispose(root) {
        root?.traverse(part => {
            part.geometry?.dispose();
            part.material?.map?.dispose();
            part.material?.dispose();
        });
    }

    function draw() {
        if (!renderer) return;
        const w = viewport.clientWidth, h = viewport.clientHeight;
        if (!w || !h) return;
        if (w !== viewportWidth || h !== viewportHeight) {
            renderer.setSize(w,h,false);
            viewportWidth = w;
            viewportHeight = h;
        }
        const aspect = w/h, extent = radius*1.10/zoom;
        camera.left = -extent*Math.max(aspect,1);
        camera.right = -camera.left;
        camera.top = extent*Math.max(1/aspect,1);
        camera.bottom = -camera.top;
        camera.near = radius;
        camera.far = radius*7;
        camera.updateProjectionMatrix();
        const target = center || new THREE.Vector3();
        camera.position.copy(target).add(new THREE.Vector3(
            Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(radius*4));
        camera.lookAt(target);
        renderer.render(scene,camera);
    }

    function init() {
        if (ready) return ready;
        ready = (async () => {
            status.textContent = '正在打开内置 Java 模型库…';
            base = await JSZip.loadAsync(entityAssets,{base64:true});
            catalog = JSON.parse(await base.file('models.json').async('string'));
            labels = JSON.parse(await base.file('texture-labels.json').async('string'));
            await motion.load();
            names = base.file('names.json') ? JSON.parse(await base.file('names.json').async('string')) : {};
            const copper = catalog['minecraft:copper_golem'];
            const copperTexture = 'minecraft:textures/entity/copper_golem/copper_golem';
            for (const pose of ['running','sitting','star']) {
                const statue = catalog['minecraft:copper_golem_'+pose];
                statue.layers.main.textureLocation = copperTexture+'_oxidized.png';
                names[statue.id] = '铜傀儡雕像（'+{running:'奔跑',sitting:'坐姿',star:'星形姿势'}[pose]+'）';
            }
            const standing = 'minecraft:copper_golem_standing';
            catalog[standing] = {id:standing,layers:{main:{...copper.layers.main,textureLocation:copperTexture+'_oxidized.png'}},
                transform:catalog['minecraft:copper_golem_running'].transform};
            names[standing] = '铜傀儡雕像（站立）';

            catalog['minecraft:player'].layers.main.textureLocation =
                'minecraft:textures/entity/player/wide/steve.png';
            catalog['minecraft:player_slim'].layers.main.textureLocation =
                'minecraft:textures/entity/player/slim/alex.png';
            const camel = catalog['minecraft:camel'];
            const husk = catalog['minecraft:camel_husk'];
            camel.layers.main.textureLocation = 'minecraft:textures/entity/camel/camel.png';
            husk.layers.main = {...camel.layers.main,textureLocation:'minecraft:textures/entity/camel/camel_husk.png'};
            husk.layers.saddle.textureLocation = 'minecraft:textures/entity/equipment/camel_husk_saddle/saddle.png';
            try {
                renderer = new THREE.WebGLRenderer({antialias:true,alpha:true});
            } catch {
                throw Error('此浏览器无法创建 WebGL 画布。');
            }
            renderer.setPixelRatio(Math.min(devicePixelRatio,2));
            scene = new THREE.Scene();
            camera = new THREE.OrthographicCamera(-1,1,1,-1,.01,100000);
            viewport.appendChild(renderer.domElement);
            if (skinPage) {
                $('skinControls').hidden = false;
                selected = $('skinModel').value;
                updateSelection();
            } else filter();
        })().catch(error => { status.textContent = '模型库无法打开。' + error.message; ready = undefined; });
        return ready;
    }

    function texturePath(location) {
        if (!location) return '';
        const [ns,path] = location.split(':',2);
        return path ? 'assets/'+ns+'/'+path : '';
    }

    function entryFor(path) {
        if (!path) return null;
        if (pack.has(path)) return {entry:pack.get(path),custom:true};
        const entry = base.file(path);
        return entry ? {entry,custom:false} : null;
    }

    function skinTexture(image) {
        const map = new THREE.Texture(image);
        map.magFilter = map.minFilter = THREE.NearestFilter;
        map.generateMipmaps = false;
        map.needsUpdate = true;
        return map;
    }

    async function mapFor(path) {
        if (skinPage && skinImage) return {map:skinTexture(skinImage),label:'自定义皮肤 · '+skinFilename};
        const source = entryFor(path);
        if (!source) return {map:null, label:path ? '缺少 · '+path : '无贴图，显示线框'};
        const bytes = source.entry instanceof File ? source.entry : await source.entry.async('blob');
        const url = URL.createObjectURL(bytes);
        try {
            const img = new Image();
            img.src = url;
            await img.decode();
            return {map:skinTexture(img),label:(source.custom ? '资源包 · ' : '原版 · ')+path};
        } catch {
            return {map:null,label:'无法解码 · '+path};
        } finally { URL.revokeObjectURL(url); }
    }

    function cubeGeometry(cube, tex) {
        const [w,h,d] = cube.size, [gx,gy,gz] = cube.grow || [0,0,0];
        let [x,y,z] = cube.origin;
        let X = x+w+gx;
        const Y = y+h+gy, Z = z+d+gz;
        x -= gx; y -= gy; z -= gz;
        if (cube.mirror) [x,X] = [X,x];
        const points = [[x,y,z],[X,y,z],[X,Y,z],[x,Y,z],[x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z]];
        const [u,v] = cube.uv;
        const A = u+d, B = A+w, C = B+d, D = C+w, U = B+w, T = v+d, S = T+h;
        const faces = [
            [[5,4,0,1],A,v,B,T], [[2,3,7,6],B,T,U,v],
            [[0,4,7,3],u,T,A,S], [[1,0,3,2],A,T,B,S],
            [[5,1,2,6],B,T,C,S], [[4,5,6,7],C,T,D,S]
        ];
        const pos = [], uv = [];
        for (const [vertices,u1,v1,u2,v2] of faces) {
            const coords = [[u2,v1],[u1,v1],[u1,v2],[u2,v2]];
            for (const i of cube.mirror ? [3,2,1,3,1,0] : [0,1,2,0,2,3]) {
                pos.push(...points[vertices[i]]);
                uv.push(coords[i][0]/(tex[0] || 1),1-coords[i][1]/(tex[1] || 1));
            }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
        geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
        return geometry;
    }

    function partGroup(part, textureSize, material) {
        const group = new THREE.Group();
        const pose = part.pose || {};
        group.position.set(...(pose.offset || [0,0,0]));
        group.rotation.copy(rotation(pose.rotation || [0,0,0]));
        group.scale.set(...(pose.scale || [1,1,1]));
        const size = part.texture || textureSize;
        for (const cube of part.cubes || []) group.add(new THREE.Mesh(cubeGeometry(cube,size),material));
        for (const [name,child] of Object.entries(part.children || {})) {
            const childGroup = partGroup(child,size,material);
            childGroup.name = name;
            group.add(childGroup);
        }
        return group;
    }

    const pandaSkins = {
        aggressive:'凶猛', brown:'棕色', lazy:'懒惰',
        playful:'顽皮', weak:'体弱', worried:'忧心'
    };

    const stateWords = {
        black:'黑色',blue:'蓝色',brown:'棕色',cyan:'青色',gray:'灰色',green:'绿色',
        light_blue:'淡蓝色',light_gray:'淡灰色',lime:'黄绿色',magenta:'品红色',orange:'橙色',
        pink:'粉红色',purple:'紫色',red:'红色',white:'白色',yellow:'黄色',
        gold:'金色',wild:'野生型',baby:'幼年',angry:'愤怒',nectar:'携带花蜜',sleep:'睡眠',
        snow:'雪地',cold:'寒带',warm:'暖带',all_black:'纯黑',british_shorthair:'英国短毛猫',
        calico:'三花猫',jellie:'杰利猫',persian:'波斯猫',ragdoll:'布偶猫',siamese:'暹罗猫',
        tabby:'虎斑猫',christmas:'圣诞节',left:'左半',right:'右半',copper:'铜箱子',
        exposed:'斑驳',weathered:'锈蚀',oxidized:'氧化',ender:'末影箱',trapped:'陷阱箱',
        break_particle:'破碎粒子',open_eye:'睁眼',wind_vertical:'垂直水流',beam:'光束',
        exploding:'爆炸',eye:'眼睛',eyes:'发光眼睛',fireball:'火球',shooting:'发射火球',
        chestnut:'栗色',creamy:'奶油色',darkbrown:'深棕色',markings:'花斑',blackdots:'黑点',
        whitedots:'白点',whitefield:'白色大片斑纹',charging:'冲锋',crackiness:'裂纹',
        high:'重度',medium:'中度',low:'轻度',coral:'珊瑚',aggressive:'凶猛',
        lazy:'懒惰',playful:'顽皮',weak:'体弱',worried:'忧心',grey:'灰色',
        spectral:'光灵',tipped:'药箭',caerbannog:'杀手兔',salt:'椒盐色',toast:'吐司',
        white_splotched:'黑白花斑',overlay:'覆盖层',outer_layer:'外层',
        bioluminescent_layer:'生物荧光层',pulsating_spots:'脉动斑点',invulnerable:'无敌',
        tame:'已驯服',ashen:'灰烬色',rusty:'锈红色',snowy:'雪白色',spotted:'斑点',
        striped:'条纹',woods:'森林型',collar:'项圈',armor:'护甲',pattern:'花纹'
    };
    const skinNames = {
        alex:'艾利克斯',ari:'阿里',efe:'埃菲',kai:'凯',makena:'马凯娜',
        noor:'努尔',sunny:'桑尼',zuri:'祖里',steve:'史蒂夫'
    };
    const prefixes = [
        'zombie_nautilus','iron_golem','copper_golem','end_crystal','brown_mooshroom','mooshroom',
        'tropical_a','tropical_b','zombie_villager','zombified_piglin','happy_ghast','ender_dragon',
        'axolotl','bee','camel','cat','chicken','dragon','enderman','fox','frog','ghast','guardian','horse',
        'llama','panda','parrot','phantom','pig','arrow','rabbit','shulker','bogged','stray','spider',
        'strider','warden','wither','wolf','drowned','vex'
    ];
    const wordKeys = Object.keys(stateWords).sort((a,b) => b.length-a.length);

    function textureLabel(path, layer, isDefault) {
        if (isDefault) return '默认贴图';
        if (labels[path]) return labels[path];
        const stem = path.split('/').at(-1).replace(/\.png$/i,'');
        if (path.includes('/player/') && skinNames[stem]) return skinNames[stem];
        const prefix = prefixes.find(key => stem === key || stem.startsWith(key+'_'));
        let remaining = prefix ? stem.slice(prefix.length).replace(/^_/,'') : stem;
        if (!remaining) return '普通';
        const words = [];
        while (remaining) {
            const key = wordKeys.find(word => remaining === word || remaining.startsWith(word+'_'));
            if (key) {
                words.push(stateWords[key]);
                remaining = remaining.slice(key.length).replace(/^_/,'');
            } else {
                const end = remaining.indexOf('_');
                const token = end < 0 ? remaining : remaining.slice(0,end);
                if (/^\d+$/.test(token)) words.push(token);
                remaining = end < 0 ? '' : remaining.slice(end+1);
            }
        }
        return words.length ? words.join(' · ') : layer ? (layerNames[layer] || '附加')+'贴图' : '自定义变体';
    }

    // A directory can contain other species, age-specific UV layouts and render passes.
    const bodyVariants = {
        axolotl:/^axolotl_(?:lucy|wild|gold|cyan|blue)$/,
        bee:/^bee(?:_angry)?(?:_nectar)?$/,
        cat:/^cat_(?:all_black|black|british_shorthair|calico|jellie|persian|ragdoll|red|siamese|tabby|white)$/,
        chicken:/^chicken_(?:temperate|warm)$/,
        copper_golem:/^copper_golem(?:_exposed|_weathered|_oxidized)?$/,
        fox:/^fox(?:_snow)?(?:_sleep)?$/,
        frog:/^frog_(?:temperate|cold|warm)$/,
        ghast:/^ghast(?:_shooting)?$/,
        horse:/^horse_(?:black|brown|chestnut|creamy|darkbrown|gray|white)$/,
        llama:/^llama_(?:brown|creamy|gray|white)$/,
        trader_llama:/^llama_(?:brown|creamy|gray|white)$/,
        parrot:/^parrot_(?:blue|green|grey|red_blue|yellow_blue)$/,
        pig:/^pig_(?:temperate|warm)$/,
        rabbit:/^rabbit_(?:black|brown|caerbannog|gold|salt|toast|white|white_splotched)$/,
        strider:/^strider(?:_cold)?$/,
        vex:/^vex(?:_charging)?$/,
        wither:/^wither(?:_invulnerable)?$/,
        wolf:/^wolf(?:_(?:ashen|black|chestnut|pale|rusty|snowy|spotted|striped|woods))?(?:_angry|_tame)?$/,
        player:/^(?:alex|ari|efe|kai|makena|noor|steve|sunny|zuri)$/,
        player_slim:/^(?:alex|ari|efe|kai|makena|noor|steve|sunny|zuri)$/
    };
    const colors = 'black|blue|brown|cyan|gray|green|light_blue|light_gray|lime|magenta|orange|pink|purple|red|white|yellow';
    const bedColor = new RegExp('^(?:'+colors+')$');
    const shulkerColor = new RegExp('^shulker_(?:'+colors+')$');

    function layerPath(model,key) {
        const location = model.layers[key].textureLocation
            || model.passes?.find(pass => pass.layer === key && pass.textureLocation)?.textureLocation;
        return texturePath(location);
    }

    function isBodyVariant(id, stem) {
        const baby = id.endsWith('_baby');
        const family = baby ? id.slice(0,-5) : id;
        if (baby !== stem.endsWith('_baby')) return false;
        if (family === 'bed_head' || family === 'bed_foot') return bedColor.test(stem);
        if (family === 'shulker' || family === 'shulker_box') return shulkerColor.test(stem);
        if (family === 'chest' || family.startsWith('double_chest_')) {
            const suffix = family === 'chest' ? '' : '_'+family.split('_').at(-1);
            return stem.endsWith(suffix)
                && /^(?:normal|christmas|trapped|copper(?:_exposed|_weathered|_oxidized)?)$/
                    .test(suffix ? stem.slice(0,-suffix.length) : stem);
        }
        const variants = /^copper_golem_(?:standing|running|sitting|star)$/.test(family) ? bodyVariants.copper_golem : bodyVariants[family];
        return variants?.test(baby ? stem.slice(0,-5) : stem) || false;
    }

    function refreshTextures(model) {
        const key = layerKey();
        const primary = layerPath(model,key);
        if (model.id === 'minecraft:copper_golem') {
            textureSelect.hidden = true;
            oxidation.hidden = false;
            return;
        }
        oxidation.hidden = true;
        textureSelect.hidden = skinPage && !!skinImage;
        if (key === 'main' && ['minecraft:panda','minecraft:panda_baby'].includes(model.id)) {
            const baby = model.id.endsWith('_baby');
            const options = Object.entries(pandaSkins).map(([key,label]) => {
                const filename = baby ? key+'_panda_baby.png' : 'panda_'+key+'.png';
                const path = 'assets/minecraft/textures/entity/panda/'+filename;
                return new Option(label+(entryFor(path)?.custom ? ' · 资源包' : ''),path);
            });
            textureSelect.replaceChildren(new Option('普通（按原版路径匹配）',''),...options);
            return;
        }
        const directory = primary.slice(0,primary.lastIndexOf('/')+1);
        const alternatives = new Set();
        if (key === 'main' && directory) {
            for (const path of [...Object.keys(base.files),...pack.keys()]) {
                if (path === primary || !path.startsWith(directory)) continue;
                const filename = path.slice(directory.length);
                if (/^[^/]+\.png$/.test(filename) && isBodyVariant(model.id.slice(10),filename.slice(0,-4))) alternatives.add(path);
            }
        }
        const options = [...alternatives].map(path => {
            const option = new Option(textureLabel(path,null,false)+(entryFor(path)?.custom ? ' · 资源包' : ''),path);
            option.title = path;
            return option;
        });
        const duplicates = new Map();
        for (const option of options) {
            const list = duplicates.get(option.text) || [];
            list.push(option);
            duplicates.set(option.text,list);
        }
        for (const list of duplicates.values()) if (list.length > 1) {
            list.forEach((option,i) => { option.text += ' '+(i+1); });
        }
        textureSelect.replaceChildren(new Option('自动匹配贴图',''),...options);
        textureSelect.hidden = !options.length || (skinPage && !!skinImage);
    }

    function previewRoot(id, key, animated = false) {
        const root = catalog[id].layers[key].root;
        if (key !== 'main') return root;
        const children = {...root.children};
        if (!animated && /^minecraft:armadillo(?:_baby)?$/.test(id)) delete children.cube;
        const baseId = id.endsWith('_no_hat') && id.slice(0,-7);
        const fullHead = baseId && catalog[baseId]?.layers.main?.root.children.head;
        if (fullHead && children.head) {
            const parts = {...fullHead.children};
            delete parts.hat;
            delete parts.hat_rim;
            children.head = {...fullHead,children:parts};
        }
        if (!animated && ['minecraft:vindicator','minecraft:evoker','minecraft:illusioner'].includes(id)) {
            delete children.left_arm;
            delete children.right_arm;
        } else if (!animated && id === 'minecraft:pillager') {
            delete children.arms;
        }
        if (['minecraft:vindicator','minecraft:evoker','minecraft:pillager'].includes(id) && children.head) {
            const parts = {...children.head.children};
            delete parts.hat;
            children.head = {...children.head,children:parts};
        }
        return {...root,children};
    }

    function applyModelTransform(group, model) {
        const transform = new THREE.Matrix4();
        for (const op of model.transform || []) {
            const m = new THREE.Matrix4();
            if (op.scale) m.makeScale(...op.scale);
            else if (op.translate) m.makeTranslation(...op.translate);
            else if (op.rotate) m.makeRotationFromEuler(rotation(op.rotate));
            transform.multiply(m);
        }
        group.matrixAutoUpdate = false;
        group.matrix.copy(transform);
    }

    async function showModel(override = '') {
        const id = selected, key = layerKey();
        const sheared = isSheep(id) && layerSelect.value.endsWith('|sheared');
        const current = ++revision;
        const model = catalog[id];
        if (!model?.layers[key]) {
            if (object) { scene.remove(object); dispose(object); object = null; }
            motion.bind('', '', []);
            status.textContent = '没有匹配的模型。';
            draw();
            return;
        }
        if (override && ![...textureSelect.options].some(o => o.value === override)) override = '';
        textureSelect.value = override;
        status.textContent = '正在读取模型贴图…';
        const passes = [{layer:key, path:override || layerPath(model,key)}];
        if (id === 'minecraft:copper_golem') {
            passes[0] = {layer:'main',path:copperPath+oxidation.value+'.png'};
            if (key === 'eyes') passes.push({
                layer:'main',path:copperPath+'_eyes'+oxidation.value+'.png',render:'eyes'
            });
        }
        if (key === 'main') for (const pass of model.passes || []) {
            const visibleWool = isSheep(id) && !sheared && pass.when === 'not_sheared';
            if ((pass.when && !visibleWool) || !model.layers[pass.layer] || pass.render === 'water_mask') continue;
            passes.push({...pass,path:texturePath(pass.textureLocation || model.layers[pass.layer].textureLocation)});
        }
        const result = new THREE.Group(), transformed = new THREE.Group();
        result.add(transformed);
        const animatedParts = [];
        function addPart(root,size,material,layer) {
            const group = partGroup(root,size,material);
            animatedParts.push({root:group,layer});
            transformed.add(group);
        }
        applyModelTransform(transformed,model);
        try {
            const maps = await Promise.all(passes.map(pass => mapFor(pass.path)));
            if (current !== revision) { for (const item of maps) item.map?.dispose(); return; }
            for (const [i,pass] of passes.entries()) {
                const layer = model.layers[pass.layer];
                const root = previewRoot(id,pass.layer,true);
                const {map} = maps[i];
                if (i && !map) continue;
                const render = pass.render || layer.render || '';
                const blend = /translucent|eyes|swirl|wind/.test(render);
                const effect = /emissive|eyes|swirl|wind/.test(render);
                const settings = {
                    color:map ? 0xffffff : 0xa8c5e6,map,wireframe:!map,
                    side:render === 'solid' || render === 'cutout_cull' || render === 'eyes' ? THREE.FrontSide : THREE.DoubleSide,
                    polygonOffset:render === 'cutout_z_offset' || render === 'eyes',polygonOffsetFactor:-1,polygonOffsetUnits:-1
                };
                // Solid texels on a translucent model still occlude adjoining meshes.
                if (map && blend && !effect) {
                    addPart(root,layer.texture,new THREE.MeshBasicMaterial({
                        ...settings,alphaTest:1
                    }),pass.layer);
                }
                const material = new THREE.MeshBasicMaterial({
                    ...settings,transparent:!!map && blend,alphaTest:blend ? 1/255 : .1,
                    depthWrite:!map || !blend
                });
                if (map && blend && !effect) material.onBeforeCompile = shader => {
                    shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>',
                        'if (diffuseColor.a >= 1.0) discard;\n#include <alphatest_fragment>');
                };
                addPart(root,layer.texture,material,pass.layer);
            }
            if (object) { scene.remove(object); dispose(object); }
            object = result;
            scene.add(object);
            const box = new THREE.Box3().setFromObject(object);
            const sphere = box.getBoundingSphere(new THREE.Sphere());
            center = sphere.center;
            radius = Math.max(1,sphere.radius);
            motion.bind(id,key,animatedParts,categoryFor(id) === 'living');
            const stateName = isSheep(id) ? (sheared ? '已剪毛' : '带羊毛') : layerNames[key];
            status.textContent = names[id]+' / '+stateName+' · '+maps[0].label+' · Java 26.1.2';
            draw();
        } catch (error) {
            dispose(result);
            if (current === revision) status.textContent = '模型预览失败。'+error.message;
        }
    }

    function familyOf(id) {
        if (categoryFor(id) !== 'living') return id;
        const adult = id.replace(/_baby(?=_no_hat$|$)/,'');
        return catalog[adult] ? adult : id;
    }

    function juvenileOf(id) {
        if (categoryFor(id) !== 'living') return '';
        const candidate = id.endsWith('_no_hat') ? id.replace(/_no_hat$/,'_baby_no_hat') : id+'_baby';
        return catalog[candidate] ? candidate : '';
    }

    function chooseModel(preferred = 'main') {
        const model = catalog[selected];
        const adult = familyOf(selected);
        const child = juvenileOf(adult);
        const variants = child ? [adult,child] : [selected];
        const options = variants.flatMap(id => {
            if (isSheep(id)) {
                const wool = new Option(id === child ? '幼年体（带羊毛）' : '成年（带羊毛）',id+'|main');
                return id === child ? [wool] : [wool,new Option('成年（已剪毛）',id+'|sheared')];
            }
            return Object.keys(catalog[id]?.layers || {}).map(key => {
                const title = id === child ? (key === 'main' ? '幼年体' : '幼年 · '+layerNames[key]) : layerNames[key];
                return new Option(title || key,id+'|'+key);
            });
        });
        layerSelect.replaceChildren(...options);
        layerSelect.hidden = options.length < 2 || skinPage;
        const desired = selected+'|'+preferred;
        layerSelect.value = options.some(option => option.value === desired) ? desired : options[0]?.value || '';
        if (model) refreshTextures(model);
        else { textureSelect.replaceChildren(); textureSelect.hidden = oxidation.hidden = true; }
        void showModel();
    }

    function categoryFor(id) {
        const name = id.slice(10);
        if (/^(?:sign\/|hanging_sign\/|bed_|copper_golem_(?:standing|running|sitting|star)$|(?:double_)?chest$|double_chest_|decorated_pot_|(?:standing|wall)_banner$)/.test(name)
            || /(?:_head|_skull|^bell|^book|^conduit|^shulker_box)$/.test(name)) return 'block';
        if (/^(?:boat(?:\/|$)|chest_boat\/|armor_stand|elytra|arrow$|bee_stinger$|end_crystal$|evoker_fangs$|happy_ghast(?:_baby)?_(?:harness|ropes)$|leash_knot$|llama_spit$|shield$|shulker_bullet$|spin_attack$|trident$|wind_charge$)/.test(name)
            || /(?:armor|minecart)$/.test(name)) return 'other';
        return 'living';
    }

    async function loadAvatar(card) {
        const id = card.dataset.model;
        const model = catalog[id];
        const key = model.layers.main ? 'main' : Object.keys(model.layers)[0];
        const generation = avatarGeneration;
        const [{map},{map:wool}] = await Promise.all([
            mapFor(layerPath(model,key)),
            isSheep(id) && model.layers.wool ? mapFor(layerPath(model,'wool')) : {map:null}
        ]);
        const scene = new THREE.Scene();
        try {
            if (!card.isConnected || generation !== avatarGeneration) return;
            if (!avatarRenderer) {
                avatarRenderer = new THREE.WebGLRenderer({alpha:true,antialias:false});
                avatarRenderer.setSize(64,64,false);
            }
            const layer = model.layers[key];
            const material = map ? new THREE.MeshBasicMaterial({map,alphaTest:.1,side:THREE.DoubleSide})
                : new THREE.MeshNormalMaterial({side:THREE.DoubleSide});
            const root = partGroup(previewRoot(id,key),layer.texture,material);
            applyModelTransform(root,model);
            scene.add(root);
            if (wool) {
                const woolLayer = model.layers.wool;
                const coat = partGroup(woolLayer.root,woolLayer.texture,
                    new THREE.MeshBasicMaterial({map:wool,alphaTest:.1,side:THREE.DoubleSide}));
                applyModelTransform(coat,model);
                scene.add(coat);
            }
            root.updateMatrixWorld(true);
            const head = categoryFor(id) === 'living' ? root.getObjectByName('head') : null;
            const box = new THREE.Box3().setFromObject(head || root);
            if (box.isEmpty()) box.setFromObject(root);
            if (box.isEmpty()) { material.dispose(); return; }
            const sphere = box.getBoundingSphere(new THREE.Sphere());
            const extent = Math.max(.5,sphere.radius)*1.02;
            const camera = new THREE.OrthographicCamera(-extent,extent,extent,-extent,.01,extent*12);
            camera.position.copy(sphere.center).add(new THREE.Vector3(.36,.21,1).multiplyScalar(extent*4));
            camera.lookAt(sphere.center);
            avatarRenderer.render(scene,camera);
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 64;
            canvas.getContext('2d').drawImage(avatarRenderer.domElement,0,0);
            card.firstElementChild.replaceChildren(canvas);
        } finally {
            dispose(scene);
            map?.dispose();
            wool?.dispose();
        }
    }

    const avatars = new IntersectionObserver(entries => {
        for (const {target,isIntersecting} of entries) {
            if (!isIntersecting) continue;
            avatars.unobserve(target);
            void loadAvatar(target).catch(() => {});
        }
    },{root:gallery,rootMargin:'80px'});

    function refreshAvatars() {
        avatarGeneration++;
        avatars.disconnect();
        for (const card of gallery.children) avatars.observe(card);
    }

    function updateSelection(preferred = 'main') {
        for (const card of gallery.children) card.setAttribute('aria-pressed',String(card.dataset.model === familyOf(selected)));
        $('entityTitle').textContent = names[selected] || '实体模型';
        chooseModel(preferred);
    }

    function filter() {
        const query = search.value.trim().toLowerCase();
        const old = selected;
        const ids = Object.keys(catalog).filter(id => {
            if (isPlayer(id) || familyOf(id) !== id || categoryFor(id) !== category.value) return false;
            const child = juvenileOf(id);
            return (id+' '+(names[id] || '')+' '+child+' '+(names[child] || '')).toLowerCase().includes(query);
        });
        if (!ids.includes(familyOf(old))) selected = !query && ids.includes('minecraft:cow') ? 'minecraft:cow' : ids[0] || '';
        gallery.replaceChildren(...ids.map(id => {
            const name = names[id] || id.slice(10);
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'entityCard';
            button.dataset.model = id;
            button.title = id;
            const avatar = document.createElement('span');
            avatar.className = 'entityAvatar';
            avatar.setAttribute('aria-hidden','true');
            avatar.textContent = name.slice(0,1);
            const caption = document.createElement('span');
            caption.textContent = name;
            button.append(avatar,caption);
            button.onclick = () => { if (selected !== id) { selected = id; updateSelection(); } };
            return button;
        }));
        gallery.scrollTop = 0;
        $('entityCount').textContent = ids.length ? ids.length+' 个模型' : '没有匹配的模型';
        refreshAvatars();
        if (old !== selected) updateSelection();
        else for (const card of gallery.children) card.setAttribute('aria-pressed',String(card.dataset.model === familyOf(selected)));
    }

    function reset() { yaw = .65; pitch = .23; zoom = 1; draw(); }
    function move(dx,dy) {
        yaw += dx;
        pitch = Math.max(-1.55,Math.min(1.55,pitch+dy));
        draw();
    }
    function magnify(factor) { zoom = Math.max(.2,Math.min(16,zoom*factor)); draw(); }

    search.oninput = category.onchange = () => { if (renderer) filter(); };
    layerSelect.onchange = () => {
        const [id,key] = layerSelect.value.split('|');
        if (id && catalog[id]) { selected = id; updateSelection(key); }
    };
    oxidation.onchange = () => void showModel();
    $('skinModel').onchange = () => { if (catalog) { selected = $('skinModel').value; updateSelection(); } };
    $('skinFile').onchange = event => { void importSkin(event.target.files[0]); event.target.value = ''; };
    $('skinClear').onclick = () => {
        skinImport++;
        skinImage = undefined;
        $('skinStatus').textContent = '';
        $('skinModel').disabled = false;
        $('skinClear').disabled = true;
        updateSelection();
    };
    textureSelect.onchange = () => void showModel(textureSelect.value);
    $('entityReset').onclick = reset;
    viewport.ondragstart = event => event.preventDefault();
    viewport.onpointerdown = event => {
        if (event.button || drag) return;
        drag = {id:event.pointerId,x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,moved:false};
        viewport.setPointerCapture(event.pointerId);
    };
    viewport.onpointermove = event => {
        if (drag?.id !== event.pointerId) return;
        if (!drag.moved && Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY) < 4) return;
        drag.moved = true;
        move((drag.x-event.clientX)*.012,(event.clientY-drag.y)*.012);
        drag.x = event.clientX;
        drag.y = event.clientY;
    };
    viewport.onpointerup = event => {
        if (drag?.id === event.pointerId && !drag.moved) motion.strikeBell();
    };
    viewport.onlostpointercapture = () => { drag = null; };
    viewport.addEventListener('wheel', event => {
        event.preventDefault();
        magnify(event.deltaY < 0 ? 1.15 : 1/1.15);
    },{passive:false});
    viewport.onkeydown = event => {
        const offsets = {ArrowLeft:[-.13,0],ArrowRight:[.13,0],ArrowUp:[0,.13],ArrowDown:[0,-.13]};
        if (offsets[event.key]) move(...offsets[event.key]);
        else if (event.key === '+' || event.key === '=') magnify(1.15);
        else if (event.key === '-') magnify(1/1.15);
        else if (event.key === '0') reset();
        else return;
        event.preventDefault();
    };
    new ResizeObserver(draw).observe(viewport);
    const packInput = $('pack'), drop = viewport, importStatus = $('importStatus');

    function refreshPack() {
        if (!renderer) return;
        refreshAvatars();
        if (!selected) return;
        refreshTextures(catalog[selected]);
        void showModel();
    }

    function expandLegacySkin(image) {
        const canvas = document.createElement('canvas');
        const scale = image.naturalWidth/64;
        canvas.width = canvas.height = image.naturalWidth;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image,0,0);
        ctx.scale(scale,scale);
        const faces = [[4,0,4,4,4],[8,0,4,4,8],[0,4,4,12,8],
            [4,4,4,12,4],[8,4,4,12,0],[12,4,4,12,12]];
        for (const [u,v,x,y] of [[0,16,16,48],[40,16,32,48]]) {
            for (const [sx,sy,w,h,dx] of faces) {
                ctx.save();
                ctx.translate(x+dx+w,y+sy);
                ctx.scale(-1,1);
                ctx.drawImage(image,(u+sx)*scale,(v+sy)*scale,w*scale,h*scale,0,0,w,h);
                ctx.restore();
            }
        }
        return canvas;
    }

    async function importSkin(file) {
        if (!file) return;
        const ticket = ++skinImport;
        const url = URL.createObjectURL(file);
        const feedback = $('skinStatus');
        try {
            const image = new Image();
            image.src = url;
            await image.decode();
            if (ticket !== skinImport) return;
            const {naturalWidth:w,naturalHeight:h} = image;
            if (!/\.png$/i.test(file.name) || w < 64 || w > 1024 || w % 64 || (h !== w && h*2 !== w)) {
                throw new Error('请选择 64×64、64×32 或等比例高清 PNG 皮肤。');
            }
            const legacy = h*2 === w;
            skinImage = legacy ? expandLegacySkin(image) : image;
            $('skinModel').disabled = legacy;
            if (legacy) selected = $('skinModel').value = 'minecraft:player';
            skinFilename = file.name;
            feedback.textContent = file.name+' · '+w+' × '+h;
            $('skinClear').disabled = false;
            if (catalog) updateSelection();
        } catch (error) {
            if (ticket === skinImport) feedback.textContent = error.message;
        } finally { URL.revokeObjectURL(url); }
    }

    async function loadPack(file, stack = [file]) {
        if (!file) return;
        const ticket = ++imports;
        importStatus.textContent = '正在读取资源包…';
        try {
            const zip = window.loomResources ? await loomResources.combine(stack,84) : await JSZip.loadAsync(file);
            const textures = new Map();
            const format = 84 * 65536;
            const encoded = (value, isMax) => Array.isArray(value)
                ? value[0]*65536 + (value[1] ?? (isMax ? 65535 : 0))
                : value*65536 + (isMax ? 65535 : 0);
            const metadata = zip.file('pack.mcmeta') || Object.values(zip.files).find(entry =>
                /^[^/]+\/pack\.mcmeta$/.test(entry.name));
            const root = metadata ? metadata.name.slice(0,-'pack.mcmeta'.length) :
                (Object.keys(zip.files).find(path => /^(?:[^/]+\/)?assets\/[^/]+\/textures\//.test(path))?.split('assets/')[0] || '');
            const info = metadata ? await metadata.async('string').then(JSON.parse).catch(() => null) : null;
            const prefixes = [root];
            for (const overlay of info?.overlays?.entries || []) {
                const legacy = overlay.formats;
                const min = overlay.min_format ?? legacy?.min_inclusive ?? (Array.isArray(legacy) ? legacy[0] : legacy);
                const max = overlay.max_format ?? legacy?.max_inclusive ?? (Array.isArray(legacy) ? legacy[1] : legacy);
                if (typeof overlay.directory === 'string' && /^[a-zA-Z0-9_.-]+$/.test(overlay.directory)
                    && encoded(min,false) <= format && format <= encoded(max,true)) {
                    prefixes.push(root+overlay.directory+'/');
                }
            }
            for (const prefix of prefixes) for (const entry of Object.values(zip.files)) {
                if (entry.dir || !entry.name.startsWith(prefix)) continue;
                const path = entry.name.slice(prefix.length);
                if (/^assets\/[^/]+\/textures\/.*\.png$/i.test(path)) textures.set(path,entry);
            }
            if (ticket !== imports) return;
            pack = textures;
            $('packName').textContent = file.name;
            importStatus.textContent = '';
            refreshPack();
        } catch (error) {
            if (ticket === imports) importStatus.textContent = '导入失败。'+error.message;
        }
    }

    function clearPack() {
        imports++;
        pack = new Map();
        $('packName').textContent = '可拖入 Java 资源包 ZIP';
        importStatus.textContent = '';
        refreshPack();
    }
    packInput.onchange = () => {
        if (packInput.files[0]) void loadPack(packInput.files[0],[...packInput.files]);
        else clearPack();
        packInput.value = '';
    };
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
        if (event.dataTransfer.files.length === 1) {
            const file = event.dataTransfer.files[0];
            if (skinPage && /\.png$/i.test(file.name)) void importSkin(file);
            else void loadPack(file);
        }
        else importStatus.textContent = '请一次导入一个资源包。';
    });
    void init();
    window.loomPackReady = true; window.dispatchEvent(new Event('loom-pack-ready'));
})();
