function createEntityMotion(render) {
    const panel = document.getElementById('entityMotion');
    const picker = document.getElementById('entityClip');
    const play = document.getElementById('entityPlay');
    const replay = document.getElementById('entityReplay');
    const seek = document.getElementById('entityTime');
    const rest = document.getElementById('entityRest');
    const names = {
        walk:'行走',walk_cycle:'行走循环',walk_sample:'行走',swim:'游泳',swim_cycle:'游泳循环',
        idle:'待机',resting:'休息',fly:'飞行',flying:'飞行',hover:'悬停',dash:'冲刺',
        attack:'攻击',bite:'咬击',jump:'跳跃',hop:'跳跃',sit:'坐下',sit_pose:'坐姿',
        eat:'进食',death:'死亡',dance:'跳舞',row:'划船',row_left:'左桨',row_right:'右桨',
        open:'打开',close:'合上',open_idle:'打开后待机',sway:'摆动',shake:'摇晃',
        ring_east:'向东敲钟',ring_north:'向北敲钟',ring_south:'向南敲钟',ring_west:'向西敲钟',
        crystal_cycle:'旋转与浮动',procedural:'动作预览（程序动画）',
        armadillo_baby_walk:'行走',armadillo_baby_peek:'探头',armadillo_baby_roll_up:'缩入壳中',
        armadillo_baby_roll_out:'伸展身体',roll_up:'缩入壳中',roll_out:'伸展身体',peek:'探头',roar:'咆哮',emerge:'钻出',sonic_boom:'音波攻击',stunned:'眩晕'
    };
    let catalog = {}, clips = {}, targets = [], tracks = [], resetNodes = [];
    let modelId, layer, clip, time = 0, frame = 0, last, playing = false;
    const scratch = [0,0,0];
    let engaged = false;
    const isZombie = id => /^minecraft:(?:zombie|husk|drowned|zombie_villager)(?:_baby)?(?:_no_hat)?$/.test(id);

    function sample(keys,t) {
        if (t <= keys[0].time) return keys[0].value;
        if (t >= keys.at(-1).time) return keys.at(-1).value;
        let lo = 0, hi = keys.length - 1;
        while (hi - lo > 1) {
            const mid = (lo+hi) >> 1;
            if (keys[mid].time <= t) lo = mid;
            else hi = mid;
        }
        const a = keys[lo], b = keys[hi], f = (t-a.time)/(b.time-a.time);
        const end = b.pre || b.value;
        if (b.interpolation === 'catmullrom') {
            const previous = keys[Math.max(0,lo-1)].value;
            const next = keys[Math.min(keys.length-1,hi+1)].value;
            for (let i=0;i<3;i++) {
                const p = previous[i], q = a.value[i], r = b.value[i], s = next[i];
                scratch[i] = .5*(2*q + f*((r-p)+f*((2*p-5*q+4*r-s)+f*(3*q-3*r+s-p))));
            }
        } else {
            for (let i=0;i<3;i++) scratch[i] = a.value[i]+(end[i]-a.value[i])*f;
        }
        return scratch;
    }

    function crystalPose(t) {
        const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),t*Math.PI/3);
        const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.SQRT1_2,0,Math.SQRT1_2),Math.PI/3);
        const bob = (Math.sin(t*4)+1)/2;
        for (const {parts} of targets) {
            const outer = parts.get('outer_glass'), inner = parts.get('inner_glass'), cube = parts.get('cube');
            if (!outer || !inner || !cube) continue;
            outer.position.y = outer.userData.restPosition.y+((bob*bob+bob)*.4-1.4)*8;
            outer.quaternion.copy(yaw).multiply(tilt);
            inner.quaternion.copy(tilt).multiply(yaw);
            cube.quaternion.copy(tilt).multiply(yaw);
        }
    }

    function armadilloPose() {
        if (!/^minecraft:armadillo(?:_baby)?$/.test(modelId)) return;
        const action = engaged ? picker.value : '';
        const tucked = action.endsWith('peek') || (action.endsWith('roll_up') && time > .25)
            || (action.endsWith('roll_out') && time < 1.3);
        for (const {parts} of targets) {
            const shell = parts.get('cube');
            if (shell) shell.visible = tucked;
            for (const name of ['left_hind_leg','right_hind_leg','tail']) {
                const part = parts.get(name);
                if (part) part.visible = !tucked;
            }
            for (const child of parts.get('body')?.children || []) {
                if (child.isMesh) child.visible = !tucked;
            }
        }
    }

    function proceduralPose(t) {
        const id = modelId.slice(10);
        const phase = t*Math.PI;
        for (const {parts} of targets) {
            const rotate = (name,axis,delta) => {
                const node = parts.get(name);
                if (node) node.rotation[axis] += delta;
            };
            const move = (name,axis,delta) => {
                const node = parts.get(name);
                if (node) node.position[axis] += delta;
            };
            if (['allay','vex','ender_dragon'].includes(id)) {
                const dragon = id === 'ender_dragon';
                const beat = Math.sin(phase*(dragon ? 2 : 8));
                rotate('left_wing',dragon ? 'z' : 'y',beat*.55);
                rotate('right_wing',dragon ? 'z' : 'y',-beat*.55);
                rotate('left_wing_tip','z',beat*.25);
                rotate('right_wing_tip','z',-beat*.25);
                move('root','y',Math.sin(phase*2)*1.7);
            } else if (id === 'slime' || id === 'magma_cube') {
                const hop = Math.max(0,-Math.sin(phase*2));
                const squash = Math.max(0,Math.sin(phase*2))*.16;
                const root = parts.get('root');
                root.scale.y -= squash;
                root.scale.x += squash*.5;
                root.scale.z += squash*.5;
                root.position.y -= hop*4+8*squash;
                for (let i=0;i<8;i++) move('cube'+i,'y',(i-3.5)*hop*.35);
            } else if (id === 'blaze') {
                for (let i=0;i<12;i++) {
                    const rod = parts.get('part'+i);
                    if (!rod) continue;
                    const {x,y,z} = rod.userData.restPosition;
                    const spin = phase*2*(i<4 ? 1 : i<8 ? -1 : 2);
                    rod.position.set(x*Math.cos(spin)-z*Math.sin(spin),y+Math.sin(phase*2+i)*.7,
                        x*Math.sin(spin)+z*Math.cos(spin));
                }
                rotate('head','y',Math.sin(phase)*.2);
            } else if (id === 'wither') {
                rotate('left_head','y',Math.sin(phase*2)*.36);
                rotate('right_head','y',Math.cos(phase*2)*.36);
                rotate('ribcage','x',Math.cos(phase*2)*.08);
                rotate('tail','x',Math.cos(phase*2)*.18);
                move('root','y',Math.sin(phase*2)*1.3);
            } else {
                const step = Math.sin(phase*4)*.45;
                rotate('left_leg','x',step);
                rotate('right_leg','x',-step);
                rotate('left_arm','x',-step*.75);
                rotate('right_arm','x',step*.75);
                for (const name of ['left_front_leg','right_hind_leg']) rotate(name,'x',step);
                for (const name of ['right_front_leg','left_hind_leg']) rotate(name,'x',-step);
                rotate('head','y',Math.sin(phase*2)*.12);
                move('root','y',-Math.abs(step)*.6);
            }
        }
    }

    function zombieRestPose() {
        if (!isZombie(modelId)) return;
        for (const {parts} of targets) for (const [name,y] of [['left_arm',.1],['right_arm',-.1]]) {
            const arm = parts.get(name);
            if (arm) arm.rotation.set(-Math.PI/2.25,y,0,arm.rotation.order);
        }
    }

    function pose() {
        for (const node of resetNodes) {
            node.position.copy(node.userData.restPosition);
            node.rotation.copy(node.userData.restRotation);
            node.scale.copy(node.userData.restScale);
        }
        if (picker.value === 'crystal_cycle') crystalPose(engaged ? time : 0);
        if (engaged && picker.value === 'procedural') proceduralPose(time);
        armPose(engaged ? picker.value : '');
        armadilloPose();
        if (!engaged) zombieRestPose();
        for (const {node,property,keys} of engaged ? tracks : []) {
            const [x,y,z] = sample(keys,time);
            node[property].x += x;
            node[property].y += y;
            node[property].z += z;
        }
        seek.value = picker.value === 'crystal_cycle' ? time % clip.length : time;
        updateButtons();
        render();
    }

    function tick(now) {
        if (!playing) return;
        const movement = /(?:^|_)(?:walk|run|sprint|dash)(?:_|$)/.test(picker.value);
        const speed = movement ? .6 : 1;
        const delta = last === undefined ? 0 : Math.min(.1,(now-last)/1000)*speed;
        last = now;
        time += delta;
        if (clip.loop) { if (picker.value !== 'crystal_cycle') time %= clip.length; }
        else if (time >= clip.length) {
            time = clip.length;
            running(false);
        }
        pose();
        if (playing) frame = requestAnimationFrame(tick);
    }

    function updateButtons() {
        const bell = modelId === 'minecraft:bell';
        rest.hidden = !engaged;
        replay.hidden = !bell && !engaged;
        play.hidden = bell && !engaged;
    }

    function running(value) {
        cancelAnimationFrame(frame);
        last = undefined;
        playing = value;
        play.textContent = playing ? '暂停' : '播放';
        if (playing) frame = requestAnimationFrame(tick);
    }

    function armPose(name = '') {
        const crossed = /^minecraft:(vindicator|evoker|illusioner)$/.test(modelId) && !name.startsWith('walk');
        if (!crossed && !/^minecraft:(vindicator|evoker|illusioner|pillager)$/.test(modelId)) return;
        for (const {layer,parts} of targets) if (layer === 'main') {
            for (const [part,visible] of [['arms',crossed],['left_arm',!crossed],['right_arm',!crossed]]) {
                const node = parts.get(part);
                if (node) node.visible = visible;
            }
        }
    }

    function selectClip(name,start,offset = 0,previewed = start) {
        running(false);
        clip = clips[name];
        if (!clip) return;
        picker.value = name;
        engaged = previewed;
        time = name === 'crystal_cycle' ? offset : Math.min(offset,clip.length);
        seek.max = clip.length;
        tracks = [];
        const reset = new Set(resetNodes);
        for (const target of targets) {
            const source = target.layer === (clip.layer || 'main') ? clip
                : clips[name+'_'+target.layer];
            if (!source || target.layer !== (source.layer || 'main')) continue;
            for (const [bone,channels] of Object.entries(source.bones || {})) {
                const node = target.parts.get(bone);
                if (!node) continue;
                reset.add(node);
                for (const [property,keys] of Object.entries(channels)) {
                    if (keys.length && ['position','rotation','scale'].includes(property)) tracks.push({node,property,keys});
                }
            }
        }
        resetNodes = [...reset];
        pose();
        if (start) running(true);
    }

    picker.onchange = () => selectClip(picker.value,false);
    play.onclick = () => {
        if (playing) running(false);
        else if (!clip.loop && time >= clip.length) selectClip(picker.value,true);
        else { engaged = true; pose(); running(true); }
    };
    function restart() { selectClip(picker.value,true); }
    replay.onclick = restart;
    rest.onclick = () => selectClip(picker.value,false);
    seek.oninput = () => { running(false); engaged = true; time = Number(seek.value); pose(); };

    return {
        async load() {
            const zip = await JSZip.loadAsync(entityAnimations,{base64:true});
            catalog = JSON.parse(await zip.file('animations.json').async('string'));
        },
        bind(id,key,parts,living = false) {
            const resume = modelId === id && layer === key && clip
                ? {name:picker.value,time,playing,engaged} : null;
            running(false);
            modelId = id;
            layer = key;
            targets = parts.map(({layer,root}) => {
                const nodes = new Map([['root',root]]);
                root.traverse(node => {
                    if (node !== root && node.name && !nodes.has(node.name)) nodes.set(node.name,node);
                    node.userData.restPosition = node.position.clone();
                    node.userData.restRotation = node.rotation.clone();
                    node.userData.restScale = node.scale.clone();
                });
                return {layer,parts:nodes};
            });
            clips = catalog[id] || (id === 'minecraft:camel_husk' ? catalog['minecraft:camel'] : null) || {};
            if (id === 'minecraft:end_crystal') clips = {crystal_cycle:{length:6,loop:true}};
            const options = Object.entries(clips).filter(([,value]) => value.length > 0 &&
                targets.some(target => target.layer === (value.layer || 'main')));
            const main = options.filter(([,value]) => (value.layer || 'main') === key);
            let visible = main.length && key !== 'main' ? main
                : options.filter(([name,value]) => !value.layer || value.layer === 'main' ||
                    !Object.keys(clips).some(base => name === base+'_'+value.layer));
            if (!visible.length && living && key === 'main') {
                clips = {...clips,procedural:{length:2,loop:true}};
                visible = [['procedural',clips.procedural]];
            }
            panel.hidden = !visible.length;
            picker.replaceChildren(...visible.map(([name]) => new Option(names[name] || name,name)));
            resetNodes = clips.procedural ? targets.flatMap(target => [...target.parts.values()]) : id === 'minecraft:end_crystal'
                ? targets.flatMap(target => ['outer_glass','inner_glass','cube'].map(name => target.parts.get(name)).filter(Boolean)) : [];
            if (isZombie(id)) {
                resetNodes.push(...targets.flatMap(target => ['left_arm','right_arm'].map(name => target.parts.get(name)).filter(Boolean)));
            }
            clip = undefined;
            engaged = false;
            if (!visible.length) { armPose(); zombieRestPose(); return; }
            const initial = visible.find(([name,value]) => name.includes('idle') && value.loop)
                || visible.find(([,value]) => value.loop) || visible[0];
            const chosen = resume && visible.some(([name]) => name === resume.name);
            picker.hidden = visible.length <= 1;
            panel.querySelector('label').hidden = picker.hidden;
            selectClip(chosen ? resume.name : initial[0], chosen ? resume.playing : false,
                chosen ? resume.time : 0, chosen ? resume.engaged : false);
            replay.textContent = id === 'minecraft:bell' ? '敲钟' : '重播';
        },
        strikeBell() { if (modelId === 'minecraft:bell' && clip) restart(); }
    };
}
