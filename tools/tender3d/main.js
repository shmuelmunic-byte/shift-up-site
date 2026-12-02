// מאיצים, סקשן המכרז בתלת-ממד: רנדרר בלבד.
// המצלמה (מסלול הגלילה + הטיית העכבר) מחושבת בדף עצמו, כאן רק מציירים את הסצנה עם המטריצות שמגיעות משם.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, PlaneGeometry, Color,
  MeshPhysicalMaterial, MeshBasicMaterial, TextureLoader, SRGBColorSpace, NoColorSpace,
  AgXToneMapping, PMREMGenerator, Vector3, BufferAttribute, Box3, DoubleSide, LinearMipmapLinearFilter
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const lin = (r, g, b) => new Color().setRGB(r, g, b); // ערכי Blender הם ליניאריים, כמו מרחב העבודה של three

// האורות של anim.py כמלבנים זוהרים, כדי שהלכה, הזהב והכרום ישקפו אותם כמו ב-Cycles
const LIGHTS = [
  { p: [-2.5, -3.5, 4.2], r: [45, 0, -30], s: [4, 4], w: 140, c: [1, 1, 1] },
  { p: [3.5, -3, 2.5], r: [60, 0, 45], s: [5, 5], w: 25, c: [1, 0.93, 0.85] },
  { p: [0, 4.5, 1.1], r: [-85, 0, 0], s: [6, 6], w: 90, c: [1, 0.82, 0.55] },
  { p: [3.6, 3.2, 4.2], r: [-35, 38, 0], s: [5, 5], w: 120, c: [1, 0.94, 0.86] },
];

function envScene(gain, floor, strips, ceil = 0) {
  const s = new Scene();
  s.background = lin(0.02 * 0.15, 0.018 * 0.15, 0.015 * 0.15);
  const g = new Group(); g.rotation.x = -Math.PI / 2; s.add(g); // Blender Z למעלה -> three Y למעלה
  const D = Math.PI / 180;
  for (const L of LIGHTS) {
    const rad = L.w / (Math.PI * L.s[0] * L.s[1]) * gain;
    // strips: ללכה, כל אור הופך לפסים צרים, כך שהמשטח השחור מראה השתקפויות חדות ולא סדין אפור אחיד
    const parts = strips ? [-0.3, 0, 0.3].map(o => [L.s[1] * strips, o * L.s[1]]) : [[L.s[1], 0]];
    for (const [h, off] of parts) {
      const m = new Mesh(new PlaneGeometry(L.s[0], h),
        new MeshBasicMaterial({ color: lin(L.c[0] * rad, L.c[1] * rad, L.c[2] * rad), side: DoubleSide, toneMapped: false }));
      m.geometry.translate(0, off, 0);
      m.position.set(...L.p);
      m.rotation.set(L.r[0] * D, L.r[1] * D, L.r[2] * D, 'ZYX'); // XYZ של Blender = ZYX של three
      g.add(m);
    }
  }
  // הרצפה המוארת: ב-Cycles הכרום והלכה משקפים אותה, בלעדיה הרגליים נראות שחורות עם פס דק
  // ללכה: תקרה עמומה עם שוליים כהים, כדי שגם במבט מלמעלה יהיה ברק רך ולא שחור מת
  if (strips && ceil > 0) {
    const cm = new Mesh(new PlaneGeometry(5, 2.2), new MeshBasicMaterial({ color: lin(ceil, ceil * 0.96, ceil * 0.9), side: DoubleSide, toneMapped: false }));
    cm.position.set(0.6, 0.4, 3.4); g.add(cm);
  }
  if (floor > 0) {
    const f = new Mesh(new PlaneGeometry(14, 14), new MeshBasicMaterial({ color: lin(floor, floor * 0.95, floor * 0.88), side: DoubleSide, toneMapped: false }));
    g.add(f);
  }
  return s;
}

// נורמלים חלקים לפי מיקום בלבד (מתעלם מתפרי ה-UV), כמו shade_smooth ב-Blender: הרגליים נראות כצינור ולא כקורה
function smoothByPosition(geo) {
  const p = geo.attributes.position, idx = geo.index, n = p.count, key = new Array(n), acc = new Map();
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), fn = new Vector3();
  for (let i = 0; i < n; i++) key[i] = Math.round(p.getX(i) * 2000) + '|' + Math.round(p.getY(i) * 2000) + '|' + Math.round(p.getZ(i) * 2000);
  const tri = idx ? idx.count / 3 : n / 3;
  for (let t = 0; t < tri; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(p, i0); b.fromBufferAttribute(p, i1); c.fromBufferAttribute(p, i2);
    fn.subVectors(c, b).cross(a.sub(b)); // משוקלל לפי שטח
    for (const i of [i0, i1, i2]) { const k = key[i]; const v = acc.get(k) || acc.set(k, new Vector3()).get(k); v.add(fn) }
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const v = acc.get(key[i]).clone().normalize(); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z }
  geo.setAttribute('normal', new BufferAttribute(out, 3));
}

export async function create(canvas, opt) {
  const base = opt.base, mobile = opt.mode === 'm', Q = opt.q || {};
  const r = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', premultipliedAlpha: true });
  r.setClearColor(0x000000, 0);
  r.toneMapping = AgXToneMapping; r.toneMappingExposure = Q.exposure ?? 0.85;
  r.outputColorSpace = SRGBColorSpace;

  const scene = new Scene();
  const pm = new PMREMGenerator(r);
  const envRT = pm.fromScene(envScene(Q.env ?? 2.5, Q.floor ?? 0.06), 0, 0.1, 100, { position: new Vector3(0, 0.6, 0) });
  scene.environment = envRT.texture;
  // לכרום: סביבת סטודיו עם ניגודיות (אזורים בהירים וכהים), כמו שכרום נראה באמת
  const roomRT = pm.fromScene(new RoomEnvironment(), 0.02);
  const lacRT = pm.fromScene(envScene(Q.lacGain ?? 0.7, Q.lacFloor ?? 0.01, Q.lacW ?? 0.12, Q.lacCeil ?? 0.08), 0, 0.1, 100, { position: new Vector3(0, 0.9, 0) }); pm.dispose();

  const tl = new TextureLoader();
  const tex = (f, cs, flip) => new Promise((ok, no) => tl.load(base + f, t => { t.colorSpace = cs; t.flipY = flip; t.anisotropy = 4; t.minFilter = LinearMipmapLinearFilter; t.needsUpdate = true; ok(t) }, undefined, no));
  const gl = new GLTFLoader(); gl.setMeshoptDecoder(MeshoptDecoder);
  const [gltf, lm, ao, sh, photo, meta] = await Promise.all([
    gl.loadAsync(base + 'table.glb'),
    tex('lm.webp', SRGBColorSpace, false), tex('ao.webp', NoColorSpace, false),
    tex('shadow.webp', NoColorSpace, true), tex(opt.photo, SRGBColorSpace, false),
    fetch(base + 'lm.json').then(x => x.json())
  ]);

  const lmI = meta.scale * Math.PI * (Q.lm ?? 1);
  const M = {
    // לכה שחורה מבריקה (פסנתר): השתקפויות חדות של האורות על המשטח והרגליים
    lacquer: { color: lin(0.006, 0.005, 0.005), roughness: Q.lacR ?? 0.06, clearcoat: 1, clearcoatRoughness: 0.02 },
    wood: { color: lin(0.012, 0.008, 0.006), roughness: 0.10, clearcoat: 1, clearcoatRoughness: 0.03 },
    gold: { color: lin(0.80, 0.58, 0.28), metalness: 1, roughness: 0.20 },
    // עור: חצי מט עם ברק רך (כמו ברפרנסים), לא לכה
    leather: { color: lin(0.013, 0.0115, 0.010), roughness: Q.leatherR ?? 0.5, clearcoat: 0.12, clearcoatRoughness: 0.35 },
    plastic: { color: lin(0.018, 0.017, 0.017), roughness: 0.55 },
    chrome: { color: lin(0.75, 0.74, 0.72), metalness: 1, roughness: Q.chromeR ?? 0.12 },
  };
  const cache = {}, turn = [];
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    const name = (o.material.name || '').replace(/\.\d+$/, '');
    if (name === 'photo') {
      o.material = new MeshBasicMaterial({ map: photo, color: new Color(Q.photo ?? 0.82, Q.photo ?? 0.82, Q.photo ?? 0.82) });
      turn.push(o); return;
    }
    // gltfpack שם את ה-mesh בצומת-בן בלי שם, אז השם pframe נמצא אצל ההורה (בלי זה המסגרת לא הסתובבה בנייד)
    if (/^pframe/.test(o.name) || /^pframe/.test(o.parent?.name || '')) { // המסגרת בלי אור אפוי, כדי שתוכל להסתובב בנייד
      o.material = new MeshPhysicalMaterial({ ...M.gold, aoMapIntensity: 0 }); turn.push(o); return;
    }
    if (!cache[name]) {
      const d = M[name] || M.lacquer;
      cache[name] = new MeshPhysicalMaterial({ clearcoatRoughness: 0.03, ...d, metalness: d.metalness || 0,
        lightMap: lm, lightMapIntensity: lmI, aoMap: ao, aoMapIntensity: Q.ao ?? 0.85, envMapIntensity: 1 });
      if (name === 'chrome') { cache[name].envMap = roomRT.texture; cache[name].envMapIntensity = Q.chromeEnv ?? 0.35 }
      if (name === 'lacquer' || name === 'wood') { cache[name].envMap = lacRT.texture; cache[name].envMapIntensity = Q.lacEnv ?? 1 }
    }
    if (name === 'chrome' && Q.smooth === 1) smoothByPosition(o.geometry);
    o.material = cache[name];
  });
  scene.add(gltf.scene);
  // בנייד התמונה והמסגרת מסובבות ברבע סיבוב סביב המרכז שלהן, כמו ברינדור (Blender Z = three Y)
  if (mobile) {
    scene.updateMatrixWorld(true);
    const box = new Box3(); turn.forEach(o => box.expandByObject(o));
    const pv = new Group(); box.getCenter(pv.position); scene.add(pv); pv.updateMatrixWorld(true);
    turn.forEach(o => pv.attach(o)); pv.rotation.y = Math.PI / 2;
  }

  // צל רך על הרצפה, אפוי מתופס הצל של Blender
  const fl = new Mesh(new PlaneGeometry(meta.shadow.w, meta.shadow.h),
    new MeshBasicMaterial({ color: 0x000000, transparent: true, alphaMap: sh, depthWrite: false, opacity: Q.shadow ?? 1 }));
  fl.rotation.x = -Math.PI / 2; fl.position.y = 0.001; fl.renderOrder = -1;
  scene.add(fl);

  const cam = new PerspectiveCamera(); cam.matrixAutoUpdate = false; cam.matrixWorldAutoUpdate = false;
  let w = 0, h = 0;
  return {
    size(cw, ch, dpr) { if (cw === w && ch === h) return; w = cw; h = ch; r.setPixelRatio(dpr); r.setSize(cw, ch, false) },
    render(world, proj) {
      cam.matrixWorld.fromArray(world); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      cam.projectionMatrix.fromArray(proj); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      r.render(scene, cam);
    },
    info: () => r.info.render,
  };
}
