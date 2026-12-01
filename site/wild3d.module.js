/* Whispering Willows: live 3D wildlife scenes (three.js r170).
   One shared render loop; a scene builds only when it comes near the viewport,
   renders only while visible, and stops entirely when the visitor pauses it or prefers reduced motion. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = Math.min(screen.width, screen.height, innerWidth) < 700;
const U = { time: { value: 0 } };
/* the artifact host only serves known file types, so its copy of the models carries an extra suffix */
const SUFFIX = window.W3D_SUFFIX || '';
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = {};
const model = n => (cache[n] = cache[n] || loader.loadAsync('models/' + n + '.glb' + SUFFIX).catch(e => { delete cache[n]; throw e; }));
let hdrP;
const hdr = () => (hdrP = hdrP || new RGBELoader().loadAsync('models/rainforest_512.hdr' + SUFFIX).catch(e => { hdrP = null; throw e; }));
/* each scene starts at the moment its poster still was rendered, so the crossfade lines up */
const START = { herd: 0.6 };

/* deterministic random so every visitor sees the same forest */
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const rr = (a, b) => a + rnd() * (b - a);

/* ---------- shared materials and textures ---------- */
function canvasTex(w, h, paint, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  return t;
}
function leafLitter(x, w, h) {
  x.fillStyle = '#3a3324'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 6500; i++) {
    const r = rr(1.5, 7);
    x.fillStyle = `hsla(${rr(20, 75)},${rr(18, 45)}%,${rr(9, 26)}%,${rr(0.25, 0.7)})`;
    x.beginPath(); x.ellipse(rnd() * w, rnd() * h, r, r * rr(0.3, 0.6), rnd() * 3.2, 0, 6.3); x.fill();
  }
}
function bark(x, w, h) {
  x.fillStyle = '#463a30'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    x.fillStyle = `rgba(${rr(20, 90)},${rr(18, 70)},${rr(14, 55)},${rr(0.2, 0.55)})`;
    x.fillRect(rnd() * w, 0, rr(1, 4), h);
  }
  for (let i = 0; i < 120; i++) { x.fillStyle = `rgba(90,110,70,${rr(0.05, 0.25)})`; x.fillRect(rnd() * w, rnd() * h, rr(4, 14), rr(10, 60)); }
}
function softDot(x, w) {
  const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, w, w);
}
function shaftTex(x, w, h) {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = 'destination-in';     // soften the sides
  const hg = x.createLinearGradient(0, 0, w, 0); hg.addColorStop(0, 'rgba(0,0,0,0)'); hg.addColorStop(0.5, '#000'); hg.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = hg; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'source-over';
}
function dapple(x, w) {
  x.fillStyle = '#000'; x.fillRect(0, 0, w, w);
  for (let i = 0; i < 70; i++) {
    const r = rr(6, 26), cx = rnd() * w, cy = rnd() * w; const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, 'rgba(255,240,210,1)'); g.addColorStop(1, 'rgba(255,240,210,0)'); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 6.3); x.fill();
  }
}

/* wind sway for foliage, with the time uniform shared by every scene */
function sway(mat, amp) {
  if (mat.userData.amp) { mat.userData.amp.value = amp; return; }
  mat.userData.amp = { value: amp };
  mat.customProgramCacheKey = () => 'sway';           // every swaying material of a kind shares one program
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = U.time; sh.uniforms.uAmp = mat.userData.amp;
    sh.vertexShader = 'uniform float uTime; uniform float uAmp;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wpo = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      #ifdef USE_INSTANCING
        wpo = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      #endif
      float hh = max(position.y, 0.0); float ph = wpo.x * 0.43 + wpo.z * 0.31;
      transformed.x += sin(uTime * 1.25 + ph) * uAmp * hh * hh;
      transformed.z += cos(uTime * 0.95 + ph * 1.7) * uAmp * 0.6 * hh * hh;`);
  };
}

/* ---------- forest building blocks ---------- */
function skyDome(top, hor, bot, sunDir, sunCol, glow) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { top: { value: new THREE.Color(top) }, hor: { value: new THREE.Color(hor) }, bot: { value: new THREE.Color(bot) },
      sunDir: { value: sunDir.clone().normalize() }, sunCol: { value: new THREE.Color(sunCol) }, glow: { value: glow } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top, hor, bot, sunCol, sunDir; uniform float glow; varying vec3 vP;
      void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(hor, top, pow(clamp(h, 0.0, 1.0), 0.55)) : mix(hor, bot, pow(clamp(-h, 0.0, 1.0), 0.35));
        float s = max(dot(vP, sunDir), 0.0); c += sunCol * (pow(s, 6.0) * 0.4 + pow(s, 64.0) * 0.6) * glow;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const d = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), m); d.renderOrder = -1; return d;
}

let litter;
function ground(size, rep) {
  if (!litter) litter = canvasTex(512, 512, leafLitter);      // painted once, shared by every scene
  const map = litter.clone(); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(rep, rep);
  const g = new THREE.Mesh(new THREE.PlaneGeometry(size, size, 1, 1),
    new THREE.MeshStandardMaterial({ map, roughness: 0.97, metalness: 0, color: 0xb8b0a0 }));
  g.rotation.x = -Math.PI / 2; g.receiveShadow = true; return g;
}

function trunks(n, area, avoid, height) {
  const geo = new THREE.CylinderGeometry(0.13, 0.24, height, 9, 4, true); geo.translate(0, height / 2 - 0.3, 0);
  const mat = new THREE.MeshStandardMaterial({ map: canvasTex(128, 512, bark), roughness: 0.95, color: 0x8f877c });
  mat.map.wrapS = THREE.RepeatWrapping; mat.map.repeat.set(2, 1);
  const im = new THREE.InstancedMesh(geo, mat, n), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < n; i++) {
    let x, z; do { x = rr(area[0], area[1]); z = rr(area[2], area[3]); } while (avoid(x, z));
    const s = rnd() < 0.2 ? rr(1.8, 2.8) : rr(0.5, 1.4); e.set(rr(-0.09, 0.09), rnd() * 6.3, rr(-0.09, 0.09));
    M.compose(new THREE.Vector3(x, 0, z), q.setFromEuler(e), new THREE.Vector3(s, rr(0.85, 1.25), s)); im.setMatrixAt(i, M);
  }
  im.castShadow = false; im.receiveShadow = true; return im;
}

function bamboo(clumps, area, avoid) {
  const geo = new THREE.CylinderGeometry(0.045, 0.06, 1, 6, 1, true); geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0x9aa078, roughness: 0.8, map: canvasTex(16, 256, (x, w, h) => {
    x.fillStyle = '#8a9655'; x.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 28) { x.fillStyle = 'rgba(40,45,20,0.6)'; x.fillRect(0, y, w, 3); }
  }) });
  sway(mat, 0.0016);
  const per = 16, im = new THREE.InstancedMesh(geo, mat, clumps * per), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  let k = 0;
  for (let c = 0; c < clumps; c++) {
    let x, z; do { x = rr(area[0], area[1]); z = rr(area[2], area[3]); } while (avoid(x, z));
    for (let i = 0; i < per; i++) {
      const a = rnd() * 6.3, lean = rr(0.15, 0.45), h = rr(5, 9);
      e.set(Math.cos(a) * lean, 0, Math.sin(a) * lean);
      M.compose(new THREE.Vector3(x + Math.cos(a) * rr(0, 0.5), 0, z + Math.sin(a) * rr(0, 0.5)), q.setFromEuler(e), new THREE.Vector3(rr(0.8, 1.3), h, rr(0.8, 1.3)));
      im.setMatrixAt(k++, M);
    }
  }
  return im;
}

/* scatter a loaded glTF (all its meshes) as instanced copies */
function scatter(gltfScene, placements, opts = {}) {
  const grp = new THREE.Group(); gltfScene.updateMatrixWorld(true);
  const meshes = []; gltfScene.traverse(o => { if (o.isMesh) meshes.push(o); });
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  meshes.forEach(src => {
    const mat = src.material.clone(); if (opts.sway) sway(mat, opts.sway);
    if (opts.tint) mat.color.multiply(new THREE.Color(opts.tint));
    mat.envMapIntensity = opts.env ?? 0.8;
    const im = new THREE.InstancedMesh(src.geometry, mat, placements.length);
    placements.forEach((p, i) => {
      e.set(p.tilt || 0, p.ry || 0, 0);
      M.compose(new THREE.Vector3(p.x, p.y || 0, p.z), q.setFromEuler(e), new THREE.Vector3(p.s, p.s, p.s)).multiply(src.matrixWorld);
      im.setMatrixAt(i, M);
    });
    im.castShadow = !!opts.cast; im.receiveShadow = true; im.frustumCulled = false; grp.add(im);
  });
  return grp;
}

function shafts(n, color, area, tilt, opacity) {
  const tex = canvasTex(64, 256, shaftTex); const grp = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const m = new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, opacity: opacity * rr(0.5, 1), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(rr(1.2, 3.2), 26), m);
    p.position.set(rr(area[0], area[1]), 11, rr(area[2], area[3])); p.rotation.set(0, rr(-0.3, 0.3), tilt + rr(-0.05, 0.05));
    p.userData.base = m.opacity; p.userData.ph = rnd() * 6.3; grp.add(p);
  }
  grp.userData.tick = t => grp.children.forEach(p => { p.material.opacity = p.userData.base * (0.65 + 0.35 * Math.sin(t * 0.35 + p.userData.ph)); });
  return grp;
}

function motes(n, box, color, size, opacity) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), ph = new Float32Array(n);
  for (let i = 0; i < n; i++) { pos[i * 3] = rr(box[0], box[1]); pos[i * 3 + 1] = rr(box[2], box[3]); pos[i * 3 + 2] = rr(box[4], box[5]); ph[i] = rnd() * 6.3; }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('ph', new THREE.BufferAttribute(ph, 1));
  const m = new THREE.PointsMaterial({ map: canvasTex(64, 64, softDot), color, size, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = U.time;
    sh.vertexShader = 'uniform float uTime; attribute float ph;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n transformed += vec3(sin(uTime*0.21+ph)*0.35, sin(uTime*0.17+ph*2.1)*0.25, cos(uTime*0.19+ph)*0.3);');
  };
  const p = new THREE.Points(g, m); p.frustumCulled = false; return p;
}

/* an animated glTF character.
   bones: { 'name prefix': scale } resizes parts of the skeleton after every animation step,
   e.g. smaller ears turn the African-bodied elephant model into an Asian one. */
async function creature(name, { scale = 1, clip = 0, timeScale = 1, sub, strip, tint, env = 1, tusks = true, bones } = {}) {
  const g = await model(name);
  const obj = cloneSkinned(g.scene); obj.scale.setScalar(scale);
  obj.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      o.material = o.material.clone(); o.material.envMapIntensity = env;
      if (tint && o.material.map) o.material.color.multiply(new THREE.Color(tint));
      const m = o.material;
      if (/SKIN/i.test(m.name)) { m.metalness = 0; m.roughness = 0.92; }      // hide, not bronze
      if (m.transparent && m.opacity === 0) { o.visible = false; o.castShadow = false; }
      /* most Asian elephant cows are tuskless: their tusks shrink to the small "tushes" at the lip */
      if (!tusks && o.morphTargetDictionary && 'tush' in o.morphTargetDictionary) o.morphTargetInfluences[o.morphTargetDictionary.tush] = 1;
    }
  });
  const mixer = new THREE.AnimationMixer(obj);
  let c = g.animations[clip];
  if (sub) c = THREE.AnimationUtils.subclip(c, c.name + '-sub', sub[0], sub[1], 30);
  if (strip) { c = c.clone(); c.tracks = c.tracks.filter(t => !strip(t)); }
  if (bones) {
    /* resize bones inside this creature's own copy of the clip; a bone the clip does not scale is resized once */
    c = c.clone(); const done = new Set();
    for (const t of c.tracks) {
      const [bn, prop] = t.name.split('.'); const k = Object.keys(bones).find(p => bn.startsWith(p));
      if (k && prop === 'scale') { t.values = t.values.map(v => v * bones[k]); done.add(bn); }
    }
    obj.traverse(o => { const k = Object.keys(bones).find(p => o.name.startsWith(p)); if (o.isBone && k && !done.has(o.name)) o.scale.multiplyScalar(bones[k]); });
  }
  const action = mixer.clipAction(c); action.timeScale = timeScale; action.play();
  mixer.setTime(rnd() * c.duration);
  const holder = new THREE.Group(); holder.add(obj);
  return { holder, obj, mixer, clip: c };
}

/* the elephant model is life-size and its walk covers 1.23 m a second, so this keeps the feet planted */
const WALK = 1.23;
const ASIAN = { 'DEF-ear_root': 0.6 };                     // Asian elephants have much smaller ears
const CALF = { 'DEF-ear_root': 0.6, 'DEF-head': 1.16, 'DEF-trunk_01': 0.84 };   // a calf's head is big for its body, its trunk short
const elephant = (sc, speed, o = {}) => creature('elephant', { scale: sc, timeScale: speed / (WALK * sc), bones: ASIAN, ...o });

/* ---------- the scene: the full-width elephant herd band (the wildlife reels are photographs) ---------- */
const SCENES = {
  /* full-width band: a herd crossing a misty clearing at dusk, crows overhead */
  async herd(S) {
    const sunDir = new THREE.Vector3(-0.9, 0.18, -0.55);
    S.scene.add(skyDome('#5d6157', '#d8b98f', '#6e6450', sunDir, '#ffcf8a', 1));
    S.scene.fog = new THREE.FogExp2(new THREE.Color('#bfa483'), 0.034);
    S.scene.add(new THREE.HemisphereLight(0xf2d6ae, 0x2f3524, 0.7));
    const sun = new THREE.DirectionalLight(0xffc98a, 2.6); sun.position.copy(sunDir).multiplyScalar(30); sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 10, bottom: -6, near: 1, far: 80 }); sun.shadow.mapSize.set(small ? 512 : 1024, small ? 512 : 1024); sun.shadow.bias = -0.0006; sun.shadow.radius = 4;
    S.scene.add(sun);
    S.scene.add(ground(240, 60));
    S.scene.add(trunks(small ? 50 : 80, [-60, 60, -70, -8], (x, z) => false, 18));
    S.scene.add(trunks(10, [-26, 26, 5, 9], (x, z) => Math.abs(x) < 7, 18));
    const [fern, fernLo, shrub, rock] = await Promise.all([model('fern_02'), model('fern_lo'), model('shrub_lo'), model('rock_lo')]);
    const fp = [], fb = [], sp = [], rp = [];
    for (let i = 0; i < (small ? 34 : 60); i++) { const z = rr(1.6, 7.5); fp.push({ x: rr(-12.5, 12.5), z, s: rr(1.1, 2.2), ry: rnd() * 6.3 }); }
    for (let i = 0; i < (small ? 40 : 70); i++) fb.push({ x: rr(-18, 18), z: rr(-12, -4.6), s: rr(1.4, 2.6), ry: rnd() * 6.3 });
    for (let i = 0; i < (small ? 40 : 80); i++) sp.push({ x: rr(-26, 26), z: rr(-22, -5.5), s: rr(2.2, 4.2), ry: rnd() * 6.3 });
    for (let i = 0; i < 7; i++) rp.push({ x: rr(-20, 20), z: rr(0.5, 5), s: rr(0.22, 0.45), ry: rnd() * 6.3 });
    S.scene.add(scatter(fern.scene, fp, { sway: 0.05, env: 0.6 }), scatter(fernLo.scene, fb, { sway: 0.05, env: 0.6 }), scatter(shrub.scene, sp, { sway: 0.025, env: 0.5 }), scatter(rock.scene, rp, { env: 0.5 }),
      bamboo(small ? 8 : 14, [-30, 30, -26, -10], () => false));
    S.scene.add(shafts(7, 0xffd29a, [-18, 14, -18, -6], -0.55, 0.09));
    S.scene.add(motes(small ? 120 : 260, [-16, 16, 0.3, 6, -6, 6], 0xffe2b0, 0.08, 0.55));

    /* the herd: a tusker, a cow and a calf that keeps pace with its mother; another cow grazes further back */
    const units = [
      { name: 'lead', scale: 0.83, z: -1.6, x0: -2.5 },
      { name: 'mother', scale: 0.79, z: -3.6, x0: 6.5 },
      { name: 'calf', scale: 0.4, z: -2.0, x0: 7.9 },
    ];
    const SPEED = 1.05; // metres a second, a calm walk
    for (const u of units) {
      const c = await elephant(u.scale, SPEED, { tint: '#ddd6cc', tusks: u.name === 'lead', bones: u.name === 'calf' ? CALF : ASIAN });
      c.holder.rotation.y = -Math.PI / 2; c.holder.position.set(u.x0, 0.0, u.z);
      Object.assign(u, c); S.scene.add(c.holder); S.mixers.push(c.mixer);
    }
    const grazer = await elephant(0.78, 0, { clip: 1, timeScale: 0.9, tint: '#d4cdc2', tusks: false });
    grazer.holder.position.set(small ? 3.2 : 5.4, 0, -8.5); grazer.holder.rotation.y = 0.75;
    S.scene.add(grazer.holder); S.mixers.push(grazer.mixer);
    const crows = [];
    for (let i = 0; i < 2; i++) {
      const c = await creature('crow', { scale: 0.012, sub: [246, 300], timeScale: 1 });
      c.holder.rotation.y = -Math.PI / 2; S.scene.add(c.holder); S.mixers.push(c.mixer);
      crows.push({ ...c, off: i * 9 + 3, y: rr(6.5, 8.5), z: rr(-14, -9) });
    }
    S.frame = (aspect) => {
      const W = aspect > 1.6 ? 21 : aspect > 1.1 ? 15 : 9.5, d = 15;
      S.camera.fov = THREE.MathUtils.clamp(2 * Math.atan(W / (2 * d * aspect)) * 180 / Math.PI, 20, 62);
      S.camera.position.set(0, aspect < 1 ? 2.1 : 1.7, d); S.half = W / 2;
    };
    S.update = (dt, t) => {
      const lim = S.half + 7;
      for (const u of units) {
        const x = THREE.MathUtils.euclideanModulo(u.x0 - SPEED * t + lim, 2 * lim) - lim;
        u.holder.position.x = x;
      }
      crows.forEach(c => {
        const x = THREE.MathUtils.euclideanModulo(lim + 10 - 7 * (t + c.off), 2 * (lim + 10)) - (lim + 10);
        c.holder.position.set(x, c.y + Math.sin(t * 0.8 + c.off) * 0.4, c.z);
      });
      S.camera.position.x = Math.sin(t * 0.11) * 0.35; S.camera.lookAt(0, 1.55, -2);
    };
  },
};

/* ---------- host management ----------
   One WebGL renderer serves every scene: shaders compile once, textures upload once.
   Each scene renders into the top-left of the shared drawing buffer and is copied into its own canvas. */
const hosts = [];
let R = null, envTex = null, bufW = 0, bufH = 0;
const MAXDPR = small ? 1.5 : 1.75, MAXPX = small ? 0.6e6 : 1.3e6;
async function makeEnv() { const pm = new THREE.PMREMGenerator(R); envTex = pm.fromEquirectangular(await hdr()).texture; pm.dispose(); }
function renderer() {
  if (R) return R;
  R = new THREE.WebGLRenderer({ antialias: (devicePixelRatio || 1) < 1.5, powerPreference: 'high-performance' });
  R.debug.checkShaderErrors = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.0;
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.setPixelRatio(1); R.setScissorTest(true);
  R.domElement.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    hosts.forEach(S => { S.ready = false; S.el.classList.remove('live'); if (S.btn) S.btn.hidden = true; });
  });
  R.domElement.addEventListener('webglcontextrestored', async () => {
    try {
      await makeEnv(); bufW = bufH = 0;
      for (const S of hosts) {
        if (S.cv) { S.scene.environment = envTex; S.ready = true; if (S.btn) S.btn.hidden = false; resize(S); S.el.classList.add('live'); }
        else if (S.built) { S.built = false; build(S); }
      }
      kick();
    } catch (err) { console.warn(err); }
  });
  return R;
}
function makeHost(el) {
  const kind = el.dataset.scene, box = el.closest('.reel, .herd-band');
  const btn = box && box.querySelector('.vid-toggle');
  const S = { el, kind, btn, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(35, 1.6, 0.03, 400), mixers: [], t: 0,
    paused: reduce, vis: false, ready: false, built: false, q: 1, dpr: 1, dw: 0, dh: 0 };
  hosts.push(S);
  if (btn) {
    setBtn(S);
    /* with reduced motion nothing loads until the visitor asks for it */
    btn.addEventListener('click', () => { S.paused = !S.paused; setBtn(S); if (!S.paused) { build(S); kick(); } });
  }
  return S;
}
function setBtn(S) {
  if (!S.btn) return;
  S.btn.setAttribute('aria-pressed', S.paused ? 'true' : 'false');
  S.btn.setAttribute('aria-label', S.btn.getAttribute('aria-label').replace(/^(Pause|Play)/, S.paused ? 'Play' : 'Pause'));
}
let queue = Promise.resolve();
function build(S) { if (S.built) return; S.built = true; queue = queue.then(() => buildNow(S)); }
async function buildNow(S) {
  try {
    const r = renderer();
    if (!envTex) await makeEnv();
    S.scene.environment = envTex; S.scene.environmentIntensity = 0.55;
    if (!S.update) await SCENES[S.kind](S);
    if (!S.cv) {
      S.cv = document.createElement('canvas'); S.cv.setAttribute('aria-hidden', 'true'); S.ctx = S.cv.getContext('2d', { alpha: false });
      S.el.appendChild(S.cv);
      new ResizeObserver(() => resize(S)).observe(S.el);
    }
    resize(S);
    S.t = START[S.kind] || 0; S.mixers.forEach(m => m.setTime(S.t)); S.update(0, S.t);
    /* compile shaders without blocking where the browser allows it; never wait forever */
    await Promise.race([r.compileAsync(S.scene, S.camera), new Promise(res => setTimeout(res, 5000))]);
    if (r.getContext().isContextLost()) { S.built = false; return; }
    S.ready = true;
    draw(S);                                   // one still frame, always
    requestAnimationFrame(() => S.el.classList.add('live'));
    kick();
  } catch (err) {
    console.warn('3D scene unavailable, keeping the still image', err);
    S.built = false;
    if (S.btn) S.btn.hidden = true;
  }
}
function resize(S) {
  const w = S.el.clientWidth, h = S.el.clientHeight; if (!w || !h) return;
  S.dpr = Math.min(MAXDPR * S.q, devicePixelRatio || 1, Math.sqrt(MAXPX / (w * h)));
  S.dw = Math.round(w * S.dpr); S.dh = Math.round(h * S.dpr);
  if (S.cv) { S.cv.width = S.dw; S.cv.height = S.dh; }
  S.camera.aspect = w / h; S.frame && S.frame(w / h); S.camera.updateProjectionMatrix();
  if (S.ready) { S.update(0, S.t); draw(S); }
}
function draw(S) {
  const r = R; if (!r || !S.dw || !S.dh || !S.ready) return;
  if (S.dw > bufW || S.dh > bufH) { bufW = Math.max(bufW, S.dw); bufH = Math.max(bufH, S.dh); r.setSize(bufW, bufH, false); }
  const y = bufH - S.dh;                       // three's viewport origin is bottom-left
  r.setViewport(0, y, S.dw, S.dh); r.setScissor(0, y, S.dw, S.dh);
  U.time.value = S.t;                          // foliage and motes follow this scene's own clock
  r.render(S.scene, S.camera);
  S.ctx.drawImage(r.domElement, 0, 0, S.dw, S.dh, 0, 0, S.dw, S.dh);
}

/* the display's own frame interval, so a 30 Hz battery-saver cap does not read as "slow" */
let base = 0;
{ const probe = []; let t0 = performance.now(); const p = t => { probe.push(t - t0); t0 = t; if (probe.length < 20) requestAnimationFrame(p); else base = probe.sort((a, b) => a - b)[10] / 1000; }; requestAnimationFrame(p); }
let running = false, last = 0, slow = 0;
function kick() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(loop); } }
function loop(now) {
  const raw = (now - last) / 1000, dt = Math.min(raw, 0.05); last = now;
  let any = false;
  for (const S of hosts) {
    if (!S.ready || !S.vis || S.paused || document.hidden) continue;
    any = true; S.t += dt;
    S.mixers.forEach(m => m.update(dt)); S.update(dt, S.t);
    draw(S);
  }
  /* frames that take half again the display interval are slow; after ~1s of them, render fewer pixels */
  if (any && base) {
    if (raw > base * 1.5 && raw < 0.25) {
      if (++slow > 45) {
        slow = 0;
        const S = hosts.filter(h => h.ready && h.vis && !h.paused).sort((a, b) => b.dw * b.dh - a.dw * a.dh)[0];
        if (S && S.q > 0.55) { S.q = Math.max(0.5, S.q - 0.15); resize(S); }
      }
    } else slow = Math.max(0, slow - 1);
  }
  if (any) requestAnimationFrame(loop); else running = false;
}

const els = Array.prototype.slice.call(document.querySelectorAll('.w3d[data-scene]'));
if (els.length) {
  const ok = !!(window.WebGL2RenderingContext || window.WebGLRenderingContext);
  const list = els.map(makeHost);
  if (ok) {
    list.forEach(S => { if (S.btn) S.btn.hidden = false; });   // buttons only appear once the 3D code is here
    if (!reduce) {
      const near = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { near.unobserve(e.target); build(list[els.indexOf(e.target)]); } }), { rootMargin: '1400px 0px' });
      els.forEach(el => near.observe(el));
      /* on a desktop with a good connection, prepare the herd while the visitor reads the top of the page */
      const conn = navigator.connection;
      const eager = !small && !(conn && (conn.saveData || /(^|-)(2g|3g)$/.test(conn.effectiveType || '')));
      const idle = window.requestIdleCallback || (f => setTimeout(f, 1200));
      if (eager) addEventListener('load', () => idle(() => build(list[0]), { timeout: 2500 }));
    }
    const vis = new IntersectionObserver(es => es.forEach(e => { const S = list[els.indexOf(e.target)]; S.vis = e.isIntersecting; if (S.vis) kick(); }), { rootMargin: '60px 0px' });
    els.forEach(el => vis.observe(el));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
    /* zooming or moving to another screen changes the pixel ratio */
    const watchDpr = () => matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => { list.forEach(resize); watchDpr(); }, { once: true });
    watchDpr();
  }
  /* test and poster hooks */
  window.__wild3d = { hosts: list, renderer: () => R,
    still(kind, scale, t) {
      const S = list.find(h => h.kind === kind), w = S.el.clientWidth, h = S.el.clientHeight;
      S.dpr = scale; S.dw = Math.round(w * scale); S.dh = Math.round(h * scale); S.cv.width = S.dw; S.cv.height = S.dh;
      S.t = t; S.mixers.forEach(m => m.setTime(t)); S.update(0, t); draw(S);
      const url = S.cv.toDataURL('image/jpeg', 0.8); resize(S); return url;
    } };
}
