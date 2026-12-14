// 스프링클러 헤드 3D + 물리 기반 작동 모형
// 단위: m, s, kW, ℃  (교육용 근사 모형)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';

const $ = (id) => document.getElementById(id);
const T0 = 20;            // 실내 초기 온도
const G = 9.81;

/* ---------------- 입력값 ---------------- */
const BULB = [
  { t: 57, c: 0xf06a10, n: '주황' }, { t: 68, c: 0xc8101a, n: '빨강' }, { t: 79, c: 0xe8c010, n: '노랑' },
  { t: 93, c: 0x169a3a, n: '초록' }, { t: 141, c: 0x1f55d0, n: '파랑' }, { t: 182, c: 0x9a3ad0, n: '자주' }
];
const LINK = [{ t: 72 }, { t: 96 }, { t: 139 }];
const GROWTH = { slow: 0.00293, medium: 0.01172, fast: 0.0469, ultra: 0.1876 }; // kW/s² (t² 화재)
const RTI = { std: 135, fast: 30 };   // (m·s)^½
const ui = { type: 'bulb', rate: 68, resp: 'std', growth: 'medium', H: 3.0, r: 1.5, P: 0.1, speed: 30, slowmo: false, view: 'close', labels: true };

/* ---------------- 렌더러·장면 ---------------- */
const stage = $('stage');
const labelsEl = $('labels');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b1d21);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
scene.environmentIntensity = 0.75;

const camera = new THREE.PerspectiveCamera(35, 1, 0.005, 60);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
// 휴대폰: 기본은 한 손가락 스크롤이 페이지를 움직이게 두고, '3D 회전 켜기'를 눌렀을 때만 회전·확대
const coarse = matchMedia('(pointer:coarse)').matches;
function setTouchRot(on) {
  controls.enabled = on;
  renderer.domElement.style.touchAction = on ? 'none' : 'pan-y';
  const b = document.getElementById('touchRot');
  if (b) { b.classList.toggle('on', on); b.textContent = on ? '3D 회전 끄기' : '3D 회전 켜기'; }
  const h = document.getElementById('hint');
  if (h) h.textContent = on ? '한 손가락 회전 · 두 손가락 확대' : '';
}
if (coarse) {
  setTouchRot(false);
  document.getElementById('touchRot').onclick = () => setTouchRot(!controls.enabled);
}

const hemi = new THREE.HemisphereLight(0xffffff, 0x8a8a84, 0.6); scene.add(hemi);
const key = new THREE.DirectionalLight(0xfff4e6, 1.4);
key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0002;
scene.add(key, key.target);
const fireLight = new THREE.PointLight(0xff8a3a, 0, 0, 2); fireLight.castShadow = false; scene.add(fireLight);

/* ---------------- 절차적 텍스처 ---------------- */
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; if (repeat) t.repeat.set(repeat, repeat);
  t.anisotropy = 8; return t;
}
function noise(ctx, w, h, n, a, colA, colB) {
  for (let i = 0; i < n; i++) { ctx.fillStyle = Math.random() < .5 ? colA : colB; ctx.globalAlpha = Math.random() * a; const s = Math.random() * 2.2 + .4; ctx.fillRect(Math.random() * w, Math.random() * h, s, s); }
  ctx.globalAlpha = 1;
}
// 600mm 텍스 천장재 + T-bar
const ceilTex = canvasTex(512, 512, (ctx, w, h) => {
  ctx.fillStyle = '#e7e5df'; ctx.fillRect(0, 0, w, h);
  noise(ctx, w, h, 26000, .35, '#b9b5ab', '#ffffff');
  for (let i = 0; i < 260; i++) { ctx.strokeStyle = 'rgba(150,145,135,.35)'; ctx.lineWidth = .8; ctx.beginPath(); const x = Math.random() * w, y = Math.random() * h; ctx.moveTo(x, y); ctx.bezierCurveTo(x + 4, y + 3, x + 6, y - 2, x + 10 + Math.random() * 8, y + Math.random() * 4); ctx.stroke(); }
  ctx.fillStyle = '#f4f4f2'; ctx.fillRect(0, 0, w, 10); ctx.fillRect(0, 0, 10, h);
  ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.fillRect(10, 10, w - 10, 2); ctx.fillRect(10, 10, 2, h - 10);
});
const floorTex = canvasTex(512, 512, (ctx, w, h) => {
  ctx.fillStyle = '#8c8e8f'; ctx.fillRect(0, 0, w, h);
  noise(ctx, w, h, 40000, .25, '#6d6f70', '#a9abac');
});

/* ---------------- 실내 ---------------- */
const room = new THREE.Group(); scene.add(room);
function buildRoom() {
  room.clear();
  const H = ui.H, L = 10;
  const ceilMat = new THREE.MeshStandardMaterial({ map: ceilTex, roughness: .95, metalness: 0 });
  ceilMat.map.repeat.set(L / 0.6, L / 0.6);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(L, L), ceilMat);
  ceil.rotation.x = Math.PI / 2; ceil.position.y = H; ceil.receiveShadow = true; room.add(ceil);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(L, L), new THREE.MeshStandardMaterial({ map: floorTex, roughness: .55, metalness: 0 }));
  fl.material.map.repeat.set(5, 5);
  fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; room.add(fl);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe9e8e4, roughness: .9 });
  [[0, H / 2, -L / 2, 0], [-L / 2, H / 2, 0, Math.PI / 2], [L / 2, H / 2, 0, -Math.PI / 2]].forEach(([x, y, z, ry]) => {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(L, H), wallMat); w.position.set(x, y, z); w.rotation.y = ry; w.receiveShadow = true; room.add(w);
  });
  // 천장 조명 패널(600x600)
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfffaf0, emissiveIntensity: 2.2 });
  [[-2.4, -1.8], [2.4, -1.8], [-2.4, 2.4], [2.4, 2.4]].forEach(([x, z]) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(.58, .58), lampMat); p.rotation.x = Math.PI / 2; p.position.set(x, H - 0.002, z); room.add(p);
  });
  // 가연물: 나무 팔레트 + 종이상자
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: .85 });
  const fuel = new THREE.Group();
  for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(.9, .03, .12), wood); b.position.set(0, .13, -.4 + i * .2); b.castShadow = b.receiveShadow = true; fuel.add(b); }
  for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(.1, .1, 1.0), wood); b.position.set(-.4 + i * .4, .06, 0); b.castShadow = true; fuel.add(b); }
  const box = new THREE.Mesh(new THREE.BoxGeometry(.45, .35, .4), new THREE.MeshStandardMaterial({ color: 0x9a7650, roughness: .9 }));
  box.position.set(.1, .32, .05); box.castShadow = true; fuel.add(box); fuel.userData.box = box;
  fuel.position.set(ui.r, 0, 0); room.add(fuel); room.userData.fuel = fuel;
  // 배관(천장 속, 헤드로 내려오는 가지관)
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(.0125, .0125, .25, 24), new THREE.MeshStandardMaterial({ color: 0xb33a2a, roughness: .5, metalness: .2 }));
  pipe.position.set(0, H + .13, 0); room.add(pipe);
  key.position.set(-3, H + 2, 4); key.target.position.set(0, H * .5, 0);
  key.shadow.camera.left = -6; key.shadow.camera.right = 6; key.shadow.camera.top = 6; key.shadow.camera.bottom = -6;
  head.position.set(0, ui.H, 0);
}

/* ---------------- 헤드 (실제 치수 근사, 하향형 K80) ---------------- */
const brass = new THREE.MeshPhysicalMaterial({ color: 0xc9a050, metalness: 1, roughness: .26, clearcoat: .25, clearcoatRoughness: .3 });
const brassDark = new THREE.MeshPhysicalMaterial({ color: 0xa8823c, metalness: 1, roughness: .38 });
const copper = new THREE.MeshPhysicalMaterial({ color: 0xc0805a, metalness: 1, roughness: .3 });
const enamel = new THREE.MeshPhysicalMaterial({ color: 0xf2f2ee, roughness: .35, clearcoat: .6, clearcoatRoughness: .2, side: THREE.DoubleSide });
const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: .02, transmission: 1, ior: 1.5, thickness: .0012, specularIntensity: 1 });
const liquidMat = new THREE.MeshPhysicalMaterial({ color: 0xc8101a, roughness: .12, clearcoat: 1, clearcoatRoughness: .05, sheen: 0 });
const bubbleMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: .95, roughness: .08 });
const head = new THREE.Group(); scene.add(head);
const parts = {};
function lathe(pts, mat, seg = 48) { return new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg), mat); }
function buildHead() {
  head.clear();
  // 장식판(에스커천)
  const esc = lathe([[.0135, .0], [.03, .0], [.032, -.0012], [.0305, -.0028], [.016, -.0045], [.0135, -.0045]], enamel, 72);
  head.add(esc);
  // 나사부(1/2" 테이퍼 나사, 링 형태로 근사)
  const th = []; for (let i = 0; i <= 10; i++) { const y = .002 - i * .0007; th.push([i % 2 ? .0104 : .0108, y]); }
  th.unshift([.0098, .0024]); th.push([.0098, -.0055]);
  const thread = lathe(th, brassDark, 48); head.add(thread);
  // 육각 렌치부
  const hex = new THREE.Mesh(new THREE.CylinderGeometry(.0128, .0128, .0075, 6), brass); hex.position.y = -.0092; head.add(hex);
  const chamf = lathe([[.0, -.0055], [.0121, -.0055], [.0128, -.0059], [.0128, -.0126], [.0118, -.0132], [.0, -.0132]], brass, 6); chamf.visible = false; head.add(chamf);
  // 프레임 몸통 링 + 오리피스
  const boss = lathe([[.0055, -.013], [.0108, -.013], [.0112, -.0142], [.0104, -.0175], [.0062, -.0178], [.0055, -.017]], brass, 48); head.add(boss);
  const bore = new THREE.Mesh(new THREE.CylinderGeometry(.0055, .0055, .0003, 32), new THREE.MeshStandardMaterial({ color: 0x1a1308, roughness: .6 })); bore.position.y = -.0172; head.add(bore);
  // 프레임 팔(사각 단면 3×4.5mm)
  const armShape = new THREE.Shape();
  const aw = .0014, ad = .0023, rr = .0005;
  armShape.moveTo(-aw + rr, -ad); armShape.lineTo(aw - rr, -ad); armShape.quadraticCurveTo(aw, -ad, aw, -ad + rr); armShape.lineTo(aw, ad - rr); armShape.quadraticCurveTo(aw, ad, aw - rr, ad); armShape.lineTo(-aw + rr, ad); armShape.quadraticCurveTo(-aw, ad, -aw, ad - rr); armShape.lineTo(-aw, -ad + rr); armShape.quadraticCurveTo(-aw, -ad, -aw + rr, -ad);
  for (const s of [1, -1]) {
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(.0098 * s, -.0165, 0), new THREE.Vector3(.0118 * s, -.024, 0), new THREE.Vector3(.0112 * s, -.034, 0),
      new THREE.Vector3(.0082 * s, -.0435, 0), new THREE.Vector3(.0042 * s, -.0482, 0)]);
    const g = new THREE.ExtrudeGeometry(armShape, { steps: 60, bevelEnabled: false, extrudePath: path });
    const m = new THREE.Mesh(g, brass); m.castShadow = true; head.add(m);
  }
  // 허브(하중 조절 나사부)
  const hub = lathe([[0, -.0468], [.0026, -.0468], [.0047, -.0478], [.0049, -.0505], [.0039, -.0518], [0, -.0518]], brass, 40); head.add(hub);
  const screw = new THREE.Mesh(new THREE.CylinderGeometry(.0016, .0016, .0035, 16), brassDark); screw.position.y = -.0455; head.add(screw);
  const cup2 = lathe([[0, -.0436], [.0019, -.0436], [.0021, -.0442], [0, -.0442]], brassDark, 24); head.add(cup2);
  // 디플렉터(지름 27mm, 18개 톱니)
  const ds = new THREE.Shape(); const N = 18;
  for (let i = 0; i < N; i++) {
    const a0 = i / N * Math.PI * 2, a1 = (i + .6) / N * Math.PI * 2, a2 = (i + 1) / N * Math.PI * 2;
    const P = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
    const pts = [P(.0128, a0 + .015), P(.0135, a0 + .05), P(.0135, a1 - .05), P(.0128, a1 - .015), P(.0086, a1), P(.0086, a2)];
    pts.forEach(([x, y], k) => (i === 0 && k === 0) ? ds.moveTo(x, y) : ds.lineTo(x, y));
  }
  const hole = new THREE.Path(); hole.absarc(0, 0, .0016, 0, Math.PI * 2, true); ds.holes.push(hole);
  const defl = new THREE.Mesh(new THREE.ExtrudeGeometry(ds, { depth: .0009, bevelEnabled: true, bevelThickness: .00015, bevelSize: .00015, bevelSegments: 2 }), brass);
  defl.rotation.x = Math.PI / 2; defl.position.y = -.0518; defl.castShadow = true; head.add(defl); parts.deflector = defl;
  // 캡 + 접시스프링 씰
  const cap = new THREE.Group();
  cap.add(lathe([[0, 0], [.0058, 0], [.0058, -.0007], [.0032, -.0012], [.0026, -.0026], [0, -.0026]], copper, 40));
  cap.add(lathe([[0, .0002], [.0059, .0002], [.0059, 0], [0, 0]], new THREE.MeshPhysicalMaterial({ color: 0xd9d4c8, roughness: .5, metalness: .3 }), 40));
  cap.position.y = -.0178; head.add(cap); parts.cap = cap;
  // 감열체
  parts.bulb = new THREE.Group(); head.add(parts.bulb);
  parts.link = new THREE.Group(); head.add(parts.link);
  if (ui.type === 'bulb') {
    const yTop = -.0204, yBot = -.0436, len = yTop - yBot; // 23.2 mm
    const prof = [[0.0001, 0], [.0011, .0004], [.0019, .0016], [.0025, .0042], [.0025, len - .0048], [.0019, len - .0018], [.0011, len - .0005], [.0001, len]];
    const glass = lathe(prof, glassMat, 40); glass.position.y = yBot; glass.renderOrder = 2;
    const liq = lathe(prof.map(([r, y]) => [Math.max(.00005, r - .00045), Math.min(len - .0012, Math.max(.0008, y))]), liquidMat, 32); liq.position.y = yBot;
    const bub = new THREE.Mesh(new THREE.SphereGeometry(.00125, 20, 14), bubbleMat); bub.position.y = yBot + len - .0034;
    parts.bulb.add(liq, bub, glass); parts.bubble = bub; parts.liquid = liq;
    const b = BULB.find(x => x.t === ui.rate); liquidMat.color.setHex(b ? b.c : 0xc8101a);
  } else {
    // 퓨지블링크: 레버 2개 + 땜납으로 붙인 링크판 2장
    const lev = new THREE.MeshPhysicalMaterial({ color: 0x9aa0a6, metalness: 1, roughness: .3 });
    const l1 = new THREE.Mesh(new THREE.BoxGeometry(.0012, .026, .003), lev); l1.position.set(-.0012, -.031, 0); l1.rotation.z = -.06;
    const l2 = new THREE.Mesh(new THREE.BoxGeometry(.0012, .017, .003), lev); l2.position.set(.0016, -.027, 0); l2.rotation.z = .1;
    const pA = new THREE.Mesh(new THREE.BoxGeometry(.009, .006, .0004), new THREE.MeshPhysicalMaterial({ color: 0x8a8f94, metalness: 1, roughness: .35 }));
    const pB = pA.clone(); pA.position.set(.0068, -.0335, .0012); pB.position.set(.0068, -.0335, .0017);
    const solder = new THREE.Mesh(new THREE.BoxGeometry(.0082, .0052, .0001), new THREE.MeshPhysicalMaterial({ color: 0xd6d6d0, metalness: 1, roughness: .2 }));
    solder.position.set(.0068, -.0335, .00145);
    parts.link.add(l1, l2, pA, pB, solder); parts.solder = solder;
  }
  head.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  head.position.set(0, ui.H, 0);
}

/* ---------------- 입자 셰이더 (크기·투명도 개별) ---------------- */
function spriteTex(inner, outer) {
  return canvasTex(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, inner); g.addColorStop(.45, outer); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  });
}
function particleSystem(n, tex, blending) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: tex }, scale: { value: 500 }, maxSize: { value: 512 } },
    vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying float vA; varying vec3 vC;
      uniform float scale; uniform float maxSize; void main(){ vA=alpha; vC=color; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=min(size*scale/-mv.z, maxSize); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform sampler2D map; varying float vA; varying vec3 vC; void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(vC*t.rgb, t.a*vA); }`,
    transparent: true, depthWrite: false, blending
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false;
  const p = { n, pos, col, size, alpha, geo, pts, vel: new Float32Array(n * 3), life: new Float32Array(n), max: new Float32Array(n), next: 0 };
  return p;
}
const flameTex = canvasTex(128, 128, (ctx) => {
  // 아래가 넓고 위로 뾰족한 불꽃 조각 + 잡음
  for (let k = 0; k < 3; k++) {
    const g = ctx.createRadialGradient(64, 80, 2, 64, 70, 56);
    g.addColorStop(0, 'rgba(255,255,235,.9)'); g.addColorStop(.35, 'rgba(255,190,90,.55)'); g.addColorStop(.75, 'rgba(255,90,10,.15)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(64, 4 + k * 6); ctx.bezierCurveTo(100 - k * 6, 50, 112, 120, 64, 124); ctx.bezierCurveTo(16, 120, 28 + k * 6, 50, 64, 4 + k * 6); ctx.fill();
  }
});
const flameP = particleSystem(1400, flameTex, THREE.AdditiveBlending);
const smokeP = particleSystem(900, spriteTex('rgba(255,255,255,.55)', 'rgba(255,255,255,.18)'), THREE.NormalBlending);
flameP.pts.renderOrder = 3;
// 물방울(실제 지름으로 그리는 구형 입자: 가장자리 반사 하이라이트)
const dropTex = canvasTex(64, 64, (ctx) => {
  const g = ctx.createRadialGradient(26, 24, 1, 32, 32, 31);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(225,238,250,.55)'); g.addColorStop(.75, 'rgba(150,180,210,.45)'); g.addColorStop(.92, 'rgba(240,248,255,.9)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(32, 32, 31, 0, Math.PI * 2); ctx.fill();
});
const dropP = particleSystem(16000, dropTex, THREE.NormalBlending); dropP.pts.material.uniforms.maxSize.value = 7;
dropP.col.fill(1); dropP.geo.attributes.color.needsUpdate = true; scene.add(dropP.pts);
scene.add(flameP.pts, smokeP.pts);

/* ---------------- 물방울 (줄무늬로 표현한 탄도 입자) ---------------- */
const WN = 16000;
const water = { pos: new Float32Array(WN * 3), vel: new Float32Array(WN * 3), k: new Float32Array(WN), d: new Float32Array(WN), alive: new Uint8Array(WN), next: 0 };
const wLine = new Float32Array(WN * 6);
const wGeo = new THREE.BufferGeometry(); wGeo.setAttribute('position', new THREE.BufferAttribute(wLine, 3));
const wMesh = new THREE.LineSegments(wGeo, new THREE.LineBasicMaterial({ color: 0x86a6c6, transparent: true, opacity: .7, depthWrite: false }));
wMesh.frustumCulled = false; scene.add(wMesh);
// 오리피스→디플렉터 사이의 물기둥
const jet = new THREE.Mesh(new THREE.CylinderGeometry(.0048, .0052, .034, 24, 1, true),
  new THREE.MeshStandardMaterial({ color: 0xe3efff, roughness: .05, metalness: .1, transparent: true, opacity: .55 }));
jet.visible = false; scene.add(jet);


// 파편
const debris = [];
const shardGeo = new THREE.TetrahedronGeometry(.0011);
const dropGeo = new THREE.SphereGeometry(.0006, 8, 6);

/* ---------------- 상태 ---------------- */
const S = {};
function resetState() {
  Object.assign(S, { running: false, t: 0, Q: 0, Tg: T0, u: 0, Te: T0, active: false, tAct: null, QAct: 0, hist: [], lastHist: -1, capV: 0 });
  for (const d of debris) scene.remove(d.m); debris.length = 0;
  water.alive.fill(0); wLine.fill(0); wGeo.attributes.position.needsUpdate = true;
  for (const p of [flameP, smokeP]) { p.life.fill(0); p.alpha.fill(0); p.geo.attributes.alpha.needsUpdate = true; }
  jet.visible = false;
  if (typeof dropP !== 'undefined') { dropP.alpha.fill(0); dropP.geo.attributes.alpha.needsUpdate = true; }
}

/* ---------------- 물리 ---------------- */
// Alpert(1972) 천장 제트 상관식
function ceilingJet(Q, H, r) {
  if (Q <= 0) return { dT: 0, u: 0 };
  const rH = r / H;
  const dT = rH <= 0.18 ? 16.9 * Math.pow(Q, 2 / 3) / Math.pow(H, 5 / 3) : 5.38 * Math.pow(Q / r, 2 / 3) / H;
  const u = rH <= 0.15 ? 0.96 * Math.pow(Q / H, 1 / 3) : 0.195 * Math.pow(Q, 1 / 3) * Math.sqrt(H) / Math.pow(r, 5 / 6);
  return { dT, u };
}
function flowLpm() { return 80 * Math.sqrt(10 * ui.P); }          // Q = K√(10P), K=80
function jetVel() { const A = Math.PI * Math.pow(0.0111 / 2, 2); return flowLpm() / 60000 / A; } // 오리피스 11.1mm
function fireDiameter(Q) { return Math.max(.25, Math.sqrt(4 * Math.max(Q, 1) / (Math.PI * 500))); } // 단위면적 열방출 500 kW/m²
function flameHeight(Q) { const D = fireDiameter(Q); return Math.max(0, 0.235 * Math.pow(Q, 0.4) - 1.02 * D); } // Heskestad

function stepPhysics(dt) {
  S.t += dt;
  if (!S.active) S.Q = Math.min(GROWTH[ui.growth] * S.t * S.t, 3000);
  else {
    // Evans(1993) 살수 억제 모델: Q = Q_act·exp(-(t-t_act)/(3·RDD^-1.85)), RDD ≈ 살수량/방호면적(12 m²) × 0.6
    const RDD = Math.max(.02, flowLpm() / 60 / 12 * 0.6); // mm/s
    const tau = 3 * Math.pow(RDD, -1.85);
    S.Q = S.QAct * Math.exp(-(S.t - S.tAct) / tau);
  }
  const j = ceilingJet(S.Q, ui.H, Math.max(ui.r, .05));
  S.Tg = T0 + j.dT; S.u = j.u;
  // RTI 모델: dTe/dt = √u / RTI · (Tg − Te)
  S.Te += Math.sqrt(S.u) / RTI[ui.resp] * (S.Tg - S.Te) * dt;
  if (!S.active && S.Te >= ui.rate) activate();
  if (S.t - S.lastHist >= 1) { S.hist.push([S.t, S.Tg, S.Te, S.Q]); S.lastHist = S.t; if (S.hist.length > 3000) S.hist.shift(); }
}

function activate() {
  S.active = true; S.tAct = S.t; S.QAct = S.Q;
  setStep(2);
  const base = head.position;
  if (ui.type === 'bulb') {
    parts.bulb.visible = false;
    for (let i = 0; i < 70; i++) {
      const glassy = i % 3 !== 0;
      const m = new THREE.Mesh(glassy ? shardGeo : dropGeo, glassy ? glassMat : liquidMat);
      m.scale.setScalar(.5 + Math.random());
      const y = -.021 - Math.random() * .022, a = Math.random() * Math.PI * 2;
      m.position.set(base.x + Math.cos(a) * .0015, base.y + y, base.z + Math.sin(a) * .0015);
      const sp = 1.5 + Math.random() * 3.5; // 내부 압력 해제로 튀는 속도 (m/s)
      debris.push({ m, v: new THREE.Vector3(Math.cos(a) * sp, (Math.random() - .3) * 1.5, Math.sin(a) * sp), w: new THREE.Vector3(Math.random() * 40, Math.random() * 40, 0), k: glassy ? .6 : 2 });
      scene.add(m);
    }
  } else {
    parts.solder.visible = false;
    parts.link.children.forEach((c, i) => {
      if (c === parts.solder) return;
      const m = c; const wp = new THREE.Vector3(); m.getWorldPosition(wp); scene.attach(m);
      debris.push({ m, v: new THREE.Vector3((Math.random() - .2) * 1.2, -.5 - Math.random(), (Math.random() - .5)), w: new THREE.Vector3(Math.random() * 15, Math.random() * 15, Math.random() * 15), k: .1 });
    });
  }
  // 캡: 수압으로 아래로 밀려나 떨어짐
  scene.attach(parts.cap);
  debris.push({ m: parts.cap, v: new THREE.Vector3(.35, -Math.min(6, jetVel() * .4), .2), w: new THREE.Vector3(18, 0, 9), k: .05 });
  jet.visible = true; jet.position.set(base.x, base.y - .0348, base.z);
}

// 물방울 생성: 디플렉터 충돌 후 방사형 분사
function emitWater(n) {
  const vj = jetVel();
  const hp = head.position;
  for (let c = 0; c < n; c++) {
    const i = water.next = (water.next + 1) % WN;
    const a = Math.random() * Math.PI * 2;
    const sector = ((a / (Math.PI * 2)) * 18) % 1;
    const inSlot = sector > .6;
    const d = .35 + 2.0 * Math.pow(Math.random(), 1.7);               // 물방울 지름 mm
    const vt = Math.min(9, 4.2 * Math.pow(d, .72));                     // 종단속도 근사 m/s
    water.k[i] = G / (vt * vt); water.d[i] = d / 1000;
    let elev, sp, r0;
    if (inSlot) { elev = -(0.6 + Math.random() * 0.6); sp = vj * (.55 + Math.random() * .25); r0 = .0095; }
    else { elev = -(.04 + Math.random() * 0.45); sp = vj * (.7 + Math.random() * .25); r0 = .0135; }
    const ch = Math.cos(elev);
    water.vel[i * 3] = Math.cos(a) * ch * sp; water.vel[i * 3 + 1] = Math.sin(elev) * sp; water.vel[i * 3 + 2] = Math.sin(a) * ch * sp;
    water.pos[i * 3] = hp.x + Math.cos(a) * r0; water.pos[i * 3 + 1] = hp.y - .0525; water.pos[i * 3 + 2] = hp.z + Math.sin(a) * r0;
    water.alive[i] = 1;
  }
}
function stepWater(dt) {
  const p = water.pos, v = water.vel;
  for (let i = 0; i < WN; i++) {
    if (!water.alive[i]) { wLine[i * 6 + 1] = -99; wLine[i * 6 + 4] = -99; dropP.alpha[i] = 0; continue; }
    const j = i * 3;
    const sp = Math.hypot(v[j], v[j + 1], v[j + 2]);
    const k = water.k[i] * sp;
    v[j] -= k * v[j] * dt; v[j + 1] -= (G + k * v[j + 1]) * dt; v[j + 2] -= k * v[j + 2] * dt;
    p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt;
    const far = ui.view === 'close' && (Math.abs(p[j]) > .6 || Math.abs(p[j + 2]) > .6 || p[j + 1] < ui.H - .6);
    if (far || p[j + 1] <= 0.002 || Math.abs(p[j]) > 4.9 || Math.abs(p[j + 2]) > 4.9) { water.alive[i] = 0; dropP.alpha[i] = 0; continue; }
    dropP.pos[j] = p[j]; dropP.pos[j + 1] = p[j + 1]; dropP.pos[j + 2] = p[j + 2]; dropP.size[i] = water.d[i]; { const rr = Math.hypot(p[j] - head.position.x, p[j + 2] - head.position.z); dropP.alpha[i] = rr < .05 ? 0 : Math.min(.75, (rr - .05) * 12); }
    const tail = (ui.slowmo ? 1 / 2000 : 1 / 500); // 셔터 1/500초(슬로모션은 고속촬영 1/2000초) 동안의 잔상 길이
    const o = i * 6;
    wLine[o] = p[j]; wLine[o + 1] = p[j + 1]; wLine[o + 2] = p[j + 2];
    wLine[o + 3] = p[j] - v[j] * tail; wLine[o + 4] = p[j + 1] - v[j + 1] * tail; wLine[o + 5] = p[j + 2] - v[j + 2] * tail;
  }
  wGeo.attributes.position.needsUpdate = true;
  dropP.geo.attributes.position.needsUpdate = true; dropP.geo.attributes.alpha.needsUpdate = true; dropP.geo.attributes.size.needsUpdate = true;
}

/* ---------------- 불꽃·연기 ---------------- */
function spawn(p, x, y, z, vx, vy, vz, life, size, r, g, b, a) {
  const i = p.next = (p.next + 1) % p.n;
  p.pos[i * 3] = x; p.pos[i * 3 + 1] = y; p.pos[i * 3 + 2] = z;
  p.vel[i * 3] = vx; p.vel[i * 3 + 1] = vy; p.vel[i * 3 + 2] = vz;
  p.life[i] = life; p.max[i] = life; p.size[i] = size; p.col[i * 3] = r; p.col[i * 3 + 1] = g; p.col[i * 3 + 2] = b; p.alpha[i] = a;
}
let flameAcc = 0, smokeAcc = 0, jetAcc = 0;
function stepFireVisual(dt) {
  const Q = S.Q, fx = ui.r;
  const fuel = room.userData.fuel;
  if (Q > 1) {
    const D = fireDiameter(Q), L = Math.max(.35, flameHeight(Q));
    const wPlume = 1.9 * Math.pow(Q, 1 / 5);   // 화염 영역 상승속도 근사 (m/s)
    flameAcc += dt * Math.min(1400, 150 + Q * 1.6);
    while (flameAcc > 1) {
      flameAcc--;
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * D * .45;
      const life = L / wPlume * (.6 + Math.random() * .6);
      spawn(flameP, fx + Math.cos(a) * rr, .42, Math.sin(a) * rr, (Math.random() - .5) * .2, wPlume * (.7 + Math.random() * .5), (Math.random() - .5) * .2, life, Math.min(.5, .1 + D * .28) * (.7 + Math.random() * .6), 1, .7 + Math.random() * .2, .3, .5);
    }
    // 연기: 플룸을 타고 올라가 천장에서 방사형으로 퍼짐
    smokeAcc += dt * Math.min(120, 8 + Q * .12);
    while (smokeAcc > 1) {
      smokeAcc--;
      const a = Math.random() * Math.PI * 2;
      spawn(smokeP, fx + (Math.random() - .5) * D * .6, .4 + L, (Math.random() - .5) * D * .6, Math.cos(a) * .1, 1.2 + Math.random() * .8, Math.sin(a) * .1, 14 + Math.random() * 8, .6 + Math.random() * .6, .22, .21, .2, .0);
    }
  }
  // 헤드 주변을 지나는 천장 제트 연기 (속도 u)
  jetAcc += dt * (S.Tg > T0 + 3 ? 40 : 0);
  while (jetAcc > 1) {
    jetAcc--;
    const hp = head.position;
    spawn(smokeP, hp.x + .35, hp.y - .01 - Math.random() * .08, hp.z + (Math.random() - .5) * .3, -S.u, 0, (Math.random() - .5) * .05, .35 / Math.max(.05, S.u) + .2, .05 + Math.random() * .07, .42, .41, .40, 0);
  }
  for (const p of [flameP, smokeP]) {
    for (let i = 0; i < p.n; i++) {
      if (p.life[i] <= 0) { p.alpha[i] = 0; continue; }
      p.life[i] -= dt;
      const j = i * 3; const age = 1 - p.life[i] / p.max[i];
      if (p === flameP) {
        p.pos[j] += (fx - p.pos[j]) * dt * 1.5; p.pos[j + 2] += (0 - p.pos[j + 2]) * dt * 1.5;
        p.pos[j] += p.vel[j] * dt; p.pos[j + 1] += p.vel[j + 1] * dt; p.pos[j + 2] += p.vel[j + 2] * dt;
        p.alpha[i] = Math.sin(Math.PI * Math.min(1, age * 1.15)) * .42 * (1 - age * .5);
        p.col[j] = 1 - age * .25; p.col[j + 1] = Math.max(.12, .78 - age * .9); p.col[j + 2] = Math.max(.02, .4 - age * .6);
        p.size[i] *= (1 - dt * .6);
      } else {
        let vx = p.vel[j], vy = p.vel[j + 1], vz = p.vel[j + 2];
        if (p.pos[j + 1] >= ui.H - .25 && vy > 0) { // 천장 도달 → 천장 제트로 전환
          const dx = p.pos[j] - fx, dz = p.pos[j + 2], rr = Math.hypot(dx, dz) + .01;
          const cj = ceilingJet(S.Q, ui.H, Math.max(rr, .1));
          vx = dx / rr * cj.u; vz = dz / rr * cj.u; vy = 0; p.pos[j + 1] = ui.H - .12 - Math.random() * .1;
          p.vel[j] = vx; p.vel[j + 1] = vy; p.vel[j + 2] = vz;
        }
        p.pos[j] += vx * dt; p.pos[j + 1] += vy * dt; p.pos[j + 2] += vz * dt;
        p.size[i] += dt * (p.size[i] < .2 ? .05 : .35);
        const fade = Math.min(1, age * 6) * (1 - age);
        p.alpha[i] = fade * (p.size[i] < .2 ? Math.min(.3, (S.Tg - T0) / 200) : .5);
      }
    }
    p.geo.attributes.position.needsUpdate = true; p.geo.attributes.alpha.needsUpdate = true;
    p.geo.attributes.size.needsUpdate = true; p.geo.attributes.color.needsUpdate = true;
  }
  fireLight.position.set(fx, .9, 0);
  fireLight.intensity = Q > 1 ? Math.min(18, 3 + Q * .03) * (.85 + .15 * Math.sin(performance.now() / 60)) : 0;
  if (fuel) { const b = fuel.userData.box; const burn = Math.min(1, S.t / 400); b.material.color.setRGB(.6 - burn * .5, .46 - burn * .4, .31 - burn * .28); }
}

/* ---------------- 파편 ---------------- */
function stepDebris(dt) {
  for (const d of debris) {
    if (d.rest) continue;
    const sp = d.v.length();
    d.v.y -= G * dt; d.v.multiplyScalar(1 - Math.min(.5, d.k * sp * dt));
    d.m.position.addScaledVector(d.v, dt);
    d.m.rotation.x += d.w.x * dt; d.m.rotation.y += d.w.y * dt; d.m.rotation.z += d.w.z * dt;
    if (d.m.position.y < .003) { d.m.position.y = .003; d.v.set(0, 0, 0); d.rest = true; }
  }
}

/* ---------------- 카메라 ---------------- */
function setView(v) {
  ui.view = v;
  document.querySelectorAll('#viewBtns button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  if (v === 'close') {
    camera.near = .003; camera.far = 30;
    camera.position.set(.09, ui.H - .085, .13); controls.target.set(0, ui.H - .045, 0);
    controls.minDistance = .05; controls.maxDistance = 1.2;
  } else {
    camera.near = .02; camera.far = 60;
    camera.position.set(-2.2, 1.5, 5.6); controls.target.set(ui.r * .45, ui.H * .5, 0);
    controls.minDistance = 1; controls.maxDistance = 12;
  }
  // 실내 전경은 화염 대비 실내 조명을 낮춘 노출(화재 현장 촬영과 비슷하게)
  scene.environmentIntensity = v === 'close' ? .75 : .32; hemi.intensity = v === 'close' ? .6 : .22; key.intensity = v === 'close' ? 1.4 : .55;
  camera.updateProjectionMatrix(); controls.update();
  labelsEl.style.display = ui.labels ? '' : 'none';
}

/* ---------------- 라벨 ---------------- */
const LABELS = [
  { t: '나사부(배관 연결)', p: [.012, -.002, 0] },
  { t: '오리피스·캡(물길 마개)', p: [.006, -.0185, 0], dyn: 'cap' },
  { t: '유리벌브(감열체)', p: [.0026, -.031, 0], dyn: 'el' },
  { t: '프레임', p: [-.0118, -.028, 0], left: true },
  { t: '디플렉터(반사판)', p: [.0135, -.052, 0] },
];
LABELS.forEach(l => { const d = document.createElement('div'); d.className = 'lbl' + (l.left ? ' left' : ''); d.textContent = l.t; labelsEl.appendChild(d); l.el = d; });
const v3 = new THREE.Vector3();
const RLABELS = [{ t: '스프링클러 헤드', f: () => [0, ui.H - .06, 0] }, { t: '화원(나무 팔레트·상자)', f: () => [ui.r + .3, .5, 0] }];
RLABELS.forEach(l => { const d = document.createElement('div'); d.className = 'lbl'; d.textContent = l.t; labelsEl.appendChild(d); l.el = d; });
function drawRoomLabels() {
  const w = stage.clientWidth, h = stage.clientHeight;
  for (const l of RLABELS) { v3.set(...l.f()).project(camera); l.el.style.display = v3.z < 1 ? '' : 'none'; l.el.style.left = ((v3.x + 1) / 2 * w) + 'px'; l.el.style.top = ((1 - v3.y) / 2 * h) + 'px'; }
}
function drawLabels() {
  if (!ui.labels) return;
  for (const l of LABELS) l.el.style.display = 'none';
  for (const l of RLABELS) l.el.style.display = 'none';
  if (ui.view === 'room') { drawRoomLabels(); return; }
  const w = stage.clientWidth, h = stage.clientHeight;
  LABELS[2].el.textContent = ui.type === 'bulb' ? '유리벌브(감열체)' : '퓨지블링크(감열체)';
  for (const l of LABELS) {
    let show = true;
    if ((l.dyn === 'el' || l.dyn === 'cap') && S.active) show = false;
    v3.set(l.p[0], l.p[1], l.p[2]).add(head.position).project(camera);
    l.el.style.display = show && v3.z < 1 ? '' : 'none';
    l.el.style.left = ((v3.x + 1) / 2 * w) + 'px'; l.el.style.top = ((1 - v3.y) / 2 * h) + 'px';
  }
}

/* ---------------- 그래프 ---------------- */
const chart = $('chart'), cx = chart.getContext('2d');
function drawChart() {
  const dpr = Math.min(devicePixelRatio, 2), W = chart.clientWidth, Hh = chart.clientHeight;
  if (chart.width !== W * dpr) { chart.width = W * dpr; chart.height = Hh * dpr; }
  cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, Hh);
  const pad = { l: 40, r: 12, t: 12, b: 24 };
  const tMax = Math.max(120, Math.ceil((S.t + 20) / 60) * 60);
  const yMax = Math.max(ui.rate * 1.5, 100, ...S.hist.map(h => h[1] + 10));
  const X = t => pad.l + t / tMax * (W - pad.l - pad.r), Y = v => Hh - pad.b - (v - 0) / yMax * (Hh - pad.t - pad.b);
  cx.font = '11px sans-serif'; cx.fillStyle = '#64748b'; cx.strokeStyle = '#e5e7eb'; cx.lineWidth = 1;
  for (let v = 0; v <= yMax; v += yMax > 300 ? 100 : 50) { cx.beginPath(); cx.moveTo(pad.l, Y(v)); cx.lineTo(W - pad.r, Y(v)); cx.stroke(); cx.fillText(v + '℃', 4, Y(v) + 4); }
  const step = tMax > 600 ? 120 : 60;
  for (let t = 0; t <= tMax; t += step) cx.fillText(Math.floor(t / 60) + '분', X(t) - 8, Hh - 6);
  cx.setLineDash([5, 4]); cx.strokeStyle = '#dc2626'; cx.beginPath(); cx.moveTo(pad.l, Y(ui.rate)); cx.lineTo(W - pad.r, Y(ui.rate)); cx.stroke(); cx.setLineDash([]);
  cx.fillStyle = '#dc2626'; cx.fillText('표시온도 ' + ui.rate + '℃', W - pad.r - 80, Y(ui.rate) - 4);
  const line = (idx, color) => { cx.strokeStyle = color; cx.lineWidth = 2; cx.beginPath(); S.hist.forEach((h, i) => { const x = X(h[0]), y = Y(h[idx]); i ? cx.lineTo(x, y) : cx.moveTo(x, y); }); cx.stroke(); };
  line(1, '#f59e0b'); line(2, '#b91c1c');
  if (S.active) { cx.strokeStyle = '#2563eb'; cx.beginPath(); cx.moveTo(X(S.tAct), pad.t); cx.lineTo(X(S.tAct), Hh - pad.b); cx.stroke(); cx.fillStyle = '#2563eb'; cx.fillText('작동', X(S.tAct) + 4, pad.t + 10); }
}

/* ---------------- UI ---------------- */
function fmtTime(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return m + '분 ' + String(s).padStart(2, '0') + '초'; }
function setStep(k) { document.querySelectorAll('#steps li').forEach((li, i) => li.className = i < k ? 'done' : (i === k ? 'now' : '')); }
const selRate = $('selRate');
function fillRates() {
  const list = ui.type === 'bulb' ? BULB : LINK;
  selRate.innerHTML = list.map(r => `<option value="${r.t}">${r.t} ℃${r.n ? ` (${r.n})` : ''}</option>`).join('');
  if (!list.some(r => r.t === ui.rate)) ui.rate = list[ui.type === 'bulb' ? 1 : 0].t;
  selRate.value = ui.rate;
}
function fullReset() {
  resetState(); buildHead(); buildRoom(); setView(ui.view); setStep(0);
  $('btnFire').textContent = '화재 시작'; $('btnFire').disabled = false;
  $('stepBreak').textContent = ui.type === 'bulb' ? '감열체 온도가 표시온도에 이르면 벌브 속 액체가 팽창해 유리가 파열' : '감열체 온도가 표시온도에 이르면 링크의 땜납(가용합금)이 녹아 분리';
  lockInputs(false); updHud(); drawChart();
}
function lockInputs(lock) { ['rngH', 'rngR', 'selRate'].forEach(id => $(id).disabled = lock); document.querySelectorAll('#segType button').forEach(b => b.disabled = lock); }
function seg(id, keyName, after) {
  document.querySelectorAll('#' + id + ' button').forEach(b => b.onclick = () => {
    document.querySelectorAll('#' + id + ' button').forEach(x => x.classList.toggle('on', x === b));
    ui[keyName] = b.dataset.v; after && after();
  });
}
seg('segType', 'type', () => { fillRates(); fullReset(); });
seg('segResp', 'resp');
document.querySelectorAll('#viewBtns button').forEach(b => b.onclick = () => setView(b.dataset.v));
selRate.onchange = () => { ui.rate = +selRate.value; fullReset(); };
$('selGrow').onchange = e => ui.growth = e.target.value;
$('selSpeed').onchange = e => ui.speed = +e.target.value;
$('chkSlow').onchange = e => ui.slowmo = e.target.checked;
$('chkLabel').onchange = e => { ui.labels = e.target.checked; setView(ui.view); };
const bindRange = (id, keyName, outId, fmt, after) => { const el = $(id); const f = () => { ui[keyName] = +el.value; $(outId).textContent = fmt(ui[keyName]); after && after(); }; el.oninput = f; f(); };
bindRange('rngH', 'H', 'valH', v => v.toFixed(1) + ' m', () => { if (!S.running) fullReset(); });
bindRange('rngR', 'r', 'valR', v => v.toFixed(1) + ' m', () => { if (!S.running) fullReset(); });
bindRange('rngP', 'P', 'valP', v => v.toFixed(2) + ' MPa → ' + Math.round(flowLpm()) + ' L/min');
{ const sf = $('stageFire'), bf = $('btnFire');
  sf.onclick = () => bf.click();
  new MutationObserver(() => { sf.textContent = bf.textContent; sf.disabled = bf.disabled; }).observe(bf, { childList: true, characterData: true, subtree: true, attributes: true }); }
$('btnFire').onclick = () => {
  if (!S.running) { S.running = true; lockInputs(true); $('btnFire').textContent = '일시정지'; if (!S.active) setStep(1); }
  else { S.running = false; $('btnFire').textContent = '계속'; }
};
$('btnReset').onclick = fullReset;

function updHud() {
  $('hQ').textContent = Math.round(S.Q) + ' kW';
  $('hTg').textContent = S.Tg.toFixed(1) + ' ℃';
  $('hU').textContent = S.u.toFixed(2) + ' m/s';
  $('hTe').textContent = S.Te.toFixed(1) + ' ℃';
  $('barEl').style.width = Math.min(100, (S.Te - T0) / (ui.rate - T0) * 100) + '%';
  $('hT').textContent = fmtTime(S.t);
  $('hAct').textContent = S.active ? fmtTime(S.tAct) + ' (' + Math.round(S.QAct) + ' kW)' : '—';
  $('hFlow').textContent = S.active ? Math.round(flowLpm()) + ' L/min · ' + jetVel().toFixed(1) + ' m/s' : '—';
}

function resize() { const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); flameP.pts.material.uniforms.scale.value = smokeP.pts.material.uniforms.scale.value = dropP.pts.material.uniforms.scale.value = h / (2 * Math.tan(camera.fov * Math.PI / 360)); }
addEventListener('resize', resize);

/* ---------------- 루프 ---------------- */
fillRates(); fullReset(); resize();
const clock = new THREE.Clock(); let hudAcc = 0;
function tick() {
  const dtReal = Math.min(clock.getDelta(), 1 / 20);
  if (S.running) {
    const simDt = dtReal * ui.speed;
    const n = Math.ceil(simDt / 0.25);
    for (let i = 0; i < n; i++) stepPhysics(simDt / n);
    if (S.active && S.t - S.tAct > 45) setStep(4), document.querySelector('#steps li:last-child').className = 'done';
    else if (S.active && S.t - S.tAct > 0.5 / ui.speed) setStep(3);
  }
  // 물·파편·불꽃은 실제 시간(슬로모션 선택 시 1/8)
  const dtV = S.running ? dtReal * (ui.slowmo ? 0.125 : 1) : 0;
  if (dtV > 0) {
    // 클로즈업에서는 화면 안(헤드 반경 0.6m)만 계산하는 대신 입자를 훨씬 촘촘히 뿌림
    if (S.active) emitWater(Math.round(dtV * (ui.view === 'close' ? 150000 : 7000) * Math.min(3, flowLpm() / 80)));
    stepWater(dtV); stepDebris(dtV); stepFireVisual(dtV);
  }
  // 벌브 속 기포: 액체 팽창으로 줄어듦
  if (parts.bubble && !S.active) parts.bubble.scale.setScalar(Math.max(.05, Math.cbrt(1 - Math.min(1, (S.Te - T0) / (ui.rate - T0)))));
  if (parts.solder && !S.active) parts.solder.material.color.lerpColors(new THREE.Color(0xd6d6d0), new THREE.Color(0xb8b8b0), Math.min(1, (S.Te - T0) / (ui.rate - T0)));
  hudAcc += dtReal; if (hudAcc > .1) { hudAcc = 0; updHud(); drawChart(); }
  controls.update(); renderer.render(scene, camera); drawLabels();
  requestAnimationFrame(tick);
}
tick();
window.__sprinkler = S; window.__ui = ui;
