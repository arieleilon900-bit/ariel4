// Shared engine: renderer, set, stick figures, labels, helpers.
const W = 1080, H = 1920;
const E = {};
E.clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
E.lerp = (a, b, t) => a + (b - a) * t;
E.smooth = (t) => { t = E.clamp(t); return t * t * (3 - 2 * t); };
E.ease = (t) => { t = E.clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
E.seg = (t, a, b) => E.clamp((t - a) / (b - a));

E.init = function (opts = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = opts.exposure || 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.getElementById('stage').appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(opts.bg || 0x070708);
  scene.fog = new THREE.Fog(opts.bg || 0x070708, opts.fogNear || 14, opts.fogFar || 40);
  const camera = new THREE.PerspectiveCamera(opts.fov || 38, W / H, 0.1, 200);
  scene.add(new THREE.HemisphereLight(0x9aa4b5, 0x0b0b0e, opts.hemi ?? 0.35));
  E.renderer = renderer; E.scene = scene; E.camera = camera;
  return { renderer, scene, camera };
};

// Background curtain: subtle vertical stripes far behind, like a dark studio.
E.curtain = function (z = -14, width = 60, height = 50, color = 0x15161a) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 64;
  const g = c.getContext('2d');
  for (let x = 0; x < 512; x++) { const v = 20 + 10 * Math.sin(x * 0.19) + 6 * Math.sin(x * 0.053); g.fillStyle = `rgb(${v},${v},${v + 3})`; g.fillRect(x, 0, 1, 64); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(4, 1);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map: tex, roughness: 1, color }));
  m.position.set(0, height / 2 - 10, z); E.scene.add(m); return m;
};

const WHITE = () => new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.55, metalness: 0, emissive: 0x2a2a2a });
function capsule(r, len, mat) { const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 14), mat); m.castShadow = true; m.position.y = -len / 2; return m; }

// Stick figure. Faces +Z. Origin on the floor between the feet.
E.figure = function (opts = {}) {
  const mat = opts.mat || WHITE();
  const s = opts.scale || 1;
  const R = 0.075, TH = 0.42, SH = 0.42, TO = 0.5, UA = 0.3, FA = 0.3;
  const root = new THREE.Group(); root.scale.setScalar(s);
  const pelvis = new THREE.Group(); pelvis.position.y = TH + SH + R; root.add(pelvis);
  const torsoPivot = new THREE.Group(); pelvis.add(torsoPivot);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(R * 1.35, TO, 6, 14), mat); torso.castShadow = true; torso.position.y = TO / 2; torsoPivot.add(torso);
  const neck = new THREE.Group(); neck.position.y = TO + 0.1; torsoPivot.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 28, 20), mat); head.castShadow = true; head.position.y = 0.2; neck.add(head);
  const limbs = {};
  function leg(side) {
    const hip = new THREE.Group(); hip.position.set(side * 0.1, 0, 0); pelvis.add(hip);
    hip.add(capsule(R, TH, mat));
    const knee = new THREE.Group(); knee.position.y = -TH; hip.add(knee);
    knee.add(capsule(R, SH, mat));
    return { hip, knee };
  }
  function arm(side) {
    const sh = new THREE.Group(); sh.position.set(side * 0.19, TO - 0.02, 0); torsoPivot.add(sh);
    sh.add(capsule(R * 0.9, UA, mat));
    const el = new THREE.Group(); el.position.y = -UA; sh.add(el);
    el.add(capsule(R * 0.9, FA, mat));
    return { sh, el };
  }
  limbs.lL = leg(1); limbs.lR = leg(-1); limbs.aL = arm(1); limbs.aR = arm(-1);
  const fig = { root, pelvis, torsoPivot, neck, head, limbs, mat, hipH: TH + SH + R, extras: [] };
  E.scene.add(root);
  E.pose(fig, {});
  return fig;
};

// Pose. p: {walk (phase rad), stride, run, sit, armsUp, armL, armR, lean, nod, turn, bob, climb}
E.pose = function (f, p) {
  const L = f.limbs;
  const ph = p.walk || 0, st = p.stride ?? (p.walk !== undefined ? 0.55 : 0), cl = p.climb || 0;
  const sw = Math.sin(ph);
  // legs: negative x rotation = forward
  const thighL = -st * sw - cl * Math.max(0, sw) * 0.7, thighR = st * sw - cl * Math.max(0, -sw) * 0.7;
  const kneeL = st * 1.1 * Math.max(0, Math.cos(ph)) + cl * Math.max(0, sw) * 1.2 + 0.05;
  const kneeR = st * 1.1 * Math.max(0, -Math.cos(ph)) + cl * Math.max(0, -sw) * 1.2 + 0.05;
  const sit = p.sit || 0;
  L.lL.hip.rotation.x = E.lerp(thighL, -1.35, sit); L.lR.hip.rotation.x = E.lerp(thighR, -1.25, sit);
  L.lL.knee.rotation.x = E.lerp(kneeL, 2.2, sit); L.lR.knee.rotation.x = E.lerp(kneeR, 2.1, sit);
  L.lL.hip.rotation.z = 0.03 + sit * 0.12; L.lR.hip.rotation.z = -0.03 - sit * 0.12;
  // arms swing opposite
  const aSw = (p.walk !== undefined ? st * 0.9 : 0) * sw;
  const up = p.armsUp || 0;
  const armL = p.armL ?? 0, armR = p.armR ?? 0; // extra forward raise (negative x)
  L.aL.sh.rotation.x = E.lerp(aSw - armL, -2.9, up) - sit * 0.9; L.aR.sh.rotation.x = E.lerp(-aSw - armR, -2.9, up) - sit * 0.9;
  L.aL.sh.rotation.z = 0.12 + up * 0.25; L.aR.sh.rotation.z = -0.12 - up * 0.25;
  L.aL.el.rotation.x = -0.25 - Math.abs(aSw) * 0.3 - sit * 0.9 - (p.elbowL || 0); L.aR.el.rotation.x = -0.25 - Math.abs(aSw) * 0.3 - sit * 0.9 - (p.elbowR || 0);
  f.torsoPivot.rotation.x = (p.lean || 0) + sit * 0.35 + (p.walk !== undefined ? 0.06 : 0) + cl * 0.15;
  f.neck.rotation.x = (p.nod || 0) + sit * 0.35;
  f.neck.rotation.y = p.turn || 0;
  // pelvis height: bob while walking, low when sitting
  const bob = p.walk !== undefined ? -Math.abs(Math.cos(ph)) * 0.035 * (st / 0.55) : 0;
  f.pelvis.position.y = E.lerp(f.hipH + bob, 0.32, sit);
  f.pelvis.position.z = sit * -0.05;
};

// HTML label that follows a 3D point.
E.label = function (text, color = '#fff', size = 54, cls = '') {
  const d = document.createElement('div'); d.className = 'lbl ' + cls; d.textContent = text; d.style.color = color; d.style.fontSize = size + 'px';
  document.getElementById('stage').appendChild(d); return d;
};
const _v = new THREE.Vector3();
E.place = function (el, pos, opacity = 1) {
  _v.copy(pos).project(E.camera);
  const x = (_v.x * 0.5 + 0.5) * W, y = (-_v.y * 0.5 + 0.5) * H;
  el.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`;
  el.style.opacity = _v.z < 1 ? opacity : 0;
};
E.headPos = function (f, up = 0.55) { E.scene.updateMatrixWorld(true); E.camera.updateMatrixWorld(true); const v = new THREE.Vector3(); f.head.getWorldPosition(v); v.y += up * f.root.scale.y; return v; };

E.text = function (html, cls = 'big') { const d = document.createElement('div'); d.className = 'txt ' + cls; d.innerHTML = html; document.getElementById('stage').appendChild(d); return d; };

E.render = function () { E.renderer.render(E.scene, E.camera); };
window.E = E;
