// One more swing: digger quits one block before the gold, comes back, breaks through.
(function () {
  const { scene, camera, renderer } = E.init({ fogNear: 20, fogFar: 60, hemi: 0.22, bg: 0x050506 });
  window.DURATION = 20;
  // rock texture: jittered polygons
  function rockTex(base) {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    g.fillStyle = '#222'; g.fillRect(0, 0, 512, 512);
    const N = 8, P = [];
    for (let y = 0; y <= N; y++) { P[y] = []; for (let x = 0; x <= N; x++) { const e = x === 0 || x === N || y === 0 || y === N; P[y][x] = [x * 64 + (e ? 0 : (rnd() - .5) * 40), y * 64 + (e ? 0 : (rnd() - .5) * 40)]; } }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const q = [P[y][x], P[y][x + 1], P[y + 1][x + 1], P[y + 1][x]];
      const v = base + Math.floor((rnd() - .5) * 26);
      g.fillStyle = `rgb(${v},${v},${v + 2})`; g.strokeStyle = 'rgba(0,0,0,.85)'; g.lineWidth = 4;
      g.beginPath(); q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); g.stroke();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  const rt = rockTex(46);
  const rockMat = (rx, ry) => { const t = rt.clone(); t.needsUpdate = true; t.repeat.set(rx, ry); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, flatShading: true }); };
  const TH = 2.3, CW = 0.5, NC = 14, GX = NC * CW; // gold starts at x = GX
  const floor = new THREE.Mesh(new THREE.BoxGeometry(40, 8, 2), rockMat(20, 4)); floor.position.set(GX - 20, -4, 0); floor.receiveShadow = true; scene.add(floor);
  const ceil = new THREE.Mesh(new THREE.BoxGeometry(40, 8, 2), rockMat(20, 4)); ceil.position.set(GX - 20 + 0.0, TH + 4, 0); scene.add(ceil);
  // under/over the gold
  const fl2 = new THREE.Mesh(new THREE.BoxGeometry(10, 8, 2), rockMat(5, 4)); fl2.position.set(GX + 5, -4, 0); scene.add(fl2);
  const ce2 = new THREE.Mesh(new THREE.BoxGeometry(10, 8, 2), rockMat(5, 4)); ce2.position.set(GX + 5, TH + 4, 0); scene.add(ce2);
  // back wall of the tunnel
  const back = new THREE.Mesh(new THREE.PlaneGeometry(40, TH), new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 1 })); back.position.set(GX - 20, TH / 2, -0.95); back.receiveShadow = true; scene.add(back);
  // columns still to dig
  const cols = [];
  for (let i = 0; i < NC; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(CW, TH, 2), rockMat(0.5, 2.3 / 2)); m.position.set(i * CW + CW / 2, TH / 2, 0); m.castShadow = m.receiveShadow = true; scene.add(m); cols.push(m); }
  // gold vein
  const gt = rockTex(200); gt.repeat.set(2, 1);
  const goldMat = new THREE.MeshStandardMaterial({ map: gt, color: 0xffb54a, emissive: 0xff8a1c, emissiveIntensity: 0.9, roughness: 0.4, metalness: 0.3 });
  const gold = new THREE.Mesh(new THREE.BoxGeometry(4, TH, 2), goldMat); gold.position.set(GX + 2, TH / 2, 0); scene.add(gold);
  const seam = new THREE.Mesh(new THREE.PlaneGeometry(0.05, TH), new THREE.MeshBasicMaterial({ color: 0xffd27a })); seam.position.set(GX, TH / 2, 1.01); scene.add(seam);
  const goldLight = new THREE.PointLight(0xffa340, 6, 9, 1.4); goldLight.position.set(GX + 0.3, TH / 2, 1.4); scene.add(goldLight);
  const lamp = new THREE.SpotLight(0xfff2e0, 55, 14, 0.5, 0.6, 1.5); lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); scene.add(lamp, lamp.target);
  // digger with orange headband and a pickaxe
  const f = E.figure();
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.035, 10, 32), new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.5, emissive: 0x401800 }));
  band.rotation.x = Math.PI / 2 - 0.25; band.position.y = 0.06; f.head.add(band);
  const pick = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.8 }), steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.35, metalness: 0.8 });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.95, 10), wood); handle.position.y = -0.4; handle.castShadow = true; pick.add(handle);
  const hub = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.09), steel); hub.position.y = -0.88; pick.add(hub);
  for (const sgn of [1, -1]) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.36, 10), steel); c.rotation.z = -sgn * (Math.PI / 2 - 0.25); c.position.set(sgn * 0.2, -0.86 - 0.03, 0); c.castShadow = true; pick.add(c); }
  // debris
  const debris = []; let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const dMat = new THREE.MeshStandardMaterial({ color: 0x5a5a5e, roughness: 1, flatShading: true });
  const strikes = []; for (let i = 0; i < NC - 1; i++) strikes.push(1.4 + i * 0.5);
  const FINAL = 15.9;
  [...strikes, FINAL].forEach((ts, k) => { const n = k === strikes.length ? 18 : 6; for (let j = 0; j < n; j++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05 + rnd() * (n > 6 ? 0.12 : 0.06), 0), n > 6 ? goldMat : dMat); m.visible = false; scene.add(m); debris.push({ m, ts, col: k, vx: -0.6 - rnd() * 2.2 * (n > 6 ? 2 : 1), vy: 1 + rnd() * 3, vz: (rnd() - .5) * 1.5, y0: 0.4 + rnd() * 1.6, rs: rnd() * 10 }); } });
  const rays = document.createElement('div'); rays.style.cssText = 'position:absolute;left:0;top:0;width:2600px;height:2600px;margin:-1300px 0 0 -1300px;border-radius:50%;background:repeating-conic-gradient(from 0deg,rgba(255,190,90,.55) 0deg 3deg,rgba(255,190,90,0) 3deg 11deg);-webkit-mask:radial-gradient(circle,#000 0,#000 18%,transparent 62%);mix-blend-mode:screen;opacity:0;pointer-events:none';
  document.getElementById('stage').appendChild(rays);
  const flash = document.createElement('div'); flash.style.cssText = 'position:absolute;inset:0;background:radial-gradient(circle at 60% 52%,rgba(255,200,120,.9),rgba(255,150,40,.25) 40%,transparent 70%);mix-blend-mode:screen;opacity:0;pointer-events:none'; document.getElementById('stage').appendChild(flash);
  const hook = E.text('How close<br>are you?', 'end'); hook.style.top = '260px';
  const mid = E.text('He quit<br>one swing away.', 'end'); mid.style.top = '260px'; mid.style.opacity = 0;
  const end = E.text('Keep digging.', 'end'); end.style.top = '300px'; end.style.opacity = 0;

  const xAt = (i) => i * CW - 0.62; // figure x when digging column i
  const DROP = 8.5, WALK0 = 9.6, WALK1 = 11.8, BACK0 = 13.4, BACK1 = 14.9;
  const xFar = xAt(NC - 1) - 3.2;
  window.frame = function (t) {
    // dig progress
    const done = strikes.filter(s => t >= s).length; // columns removed
    cols.forEach((m, i) => { m.visible = i >= done && !(i === NC - 1 && t >= FINAL); });
    // figure x and facing
    let x, face = Math.PI / 2, walk = null, swing = -1, lean = 0, nod = 0, armsUp = 0, holding = true;
    const digX = (k) => { const i = Math.min(k, NC - 1); return xAt(i); };
    if (t < strikes[0] - 0.45) { x = digX(0); }
    else if (t < DROP) {
      // step forward after each strike
      let k = done; const last = done ? strikes[done - 1] : -9; const st = E.smooth(E.seg(t, last + 0.12, last + 0.35));
      x = E.lerp(digX(Math.max(k - 1, 0)), digX(k), done ? st : 1);
      const next = strikes[done]; if (next !== undefined) swing = E.seg(t, next - 0.45, next + 0.05);
      if (next === undefined) { swing = -1; }
    } else if (t < WALK0) { x = digX(NC - 1); lean = E.ease(E.seg(t, DROP, DROP + 0.6)) * 0.35; nod = lean * 1.4; holding = t < DROP + 0.25; }
    else if (t < BACK0) {
      const k = E.seg(t, WALK0, WALK1); x = E.lerp(digX(NC - 1), xFar, E.smooth(k)); face = E.lerp(Math.PI / 2, -Math.PI / 2, E.ease(E.seg(t, WALK0, WALK0 + 0.5)));
      if (t < WALK1) walk = (digX(NC - 1) - x) * Math.PI / 0.55; nod = 0.4; holding = false;
      if (t > WALK1) { nod = E.lerp(0.4, 0, E.seg(t, 12.3, 12.7)); }
    } else if (t < BACK1) {
      face = E.lerp(-Math.PI / 2, Math.PI / 2, E.ease(E.seg(t, BACK0, BACK0 + 0.4)));
      const k = E.seg(t, BACK0 + 0.35, BACK1 - 0.2); x = E.lerp(xFar, digX(NC - 1), E.smooth(k)); walk = (x - xFar) * Math.PI / 0.7; holding = false; lean = 0.12;
    } else if (t < FINAL + 0.3) {
      x = digX(NC - 1); holding = t > 15.15; lean = t < 15.15 ? Math.sin(E.seg(t, BACK1, 15.15) * Math.PI) * 0.6 : 0;
      if (t > 15.15) swing = E.seg(t, FINAL - 0.6, FINAL + 0.05);
    } else { x = digX(NC - 1) + E.smooth(E.seg(t, 16.6, 17.6)) * 0.9; armsUp = E.ease(E.seg(t, 16.4, 17)) * 0.9; holding = false; walk = t > 16.6 && t < 17.6 ? (x - digX(NC - 1)) * Math.PI / 0.5 : null; }
    f.root.position.set(x, 0, 0.1); f.root.rotation.y = face;
    if (walk !== null) E.pose(f, { walk, stride: 0.5, lean, nod, armsUp });
    else E.pose(f, { lean, nod, armsUp });
    // swing arms: windup then strike
    const L = f.limbs;
    if (swing >= 0 && swing <= 1) {
      const up = swing < 0.75 ? E.smooth(swing / 0.75) : 1 - E.smooth((swing - 0.75) / 0.25) * 1.25;
      const a = E.lerp(-0.9, -3.0, up);
      L.aL.sh.rotation.x = L.aR.sh.rotation.x = a; L.aL.sh.rotation.z = 0.35; L.aR.sh.rotation.z = -0.35;
      L.aL.el.rotation.x = L.aR.el.rotation.x = -0.3 - 0.4 * up; f.torsoPivot.rotation.x = 0.1 - 0.15 * up + (swing > 0.75 ? 0.25 : 0);
    } else if (holding && armsUp === 0) { L.aR.sh.rotation.x = -0.5; L.aR.el.rotation.x = -0.6; }
    // pickaxe: in hand, or lying on the floor
    if (holding) { if (pick.parent !== L.aR.el) { L.aR.el.add(pick); } pick.position.set(0.06, -0.3, 0); pick.rotation.set(0, Math.PI / 2, -Math.PI / 2 + 0.2); pick.scale.setScalar(1); }
    else { if (pick.parent !== scene) scene.add(pick); const fx = digX(NC - 1) + 0.35; const k = E.seg(t, DROP + 0.25, DROP + 0.7); pick.position.set(fx, E.lerp(1.1, 0.06, k * k), 0.4); pick.rotation.set(0, 0, E.lerp(-1.2, -Math.PI / 2 - 0.05, k)); if (t > BACK1 && t <= 15.15) { } }
    if (t > FINAL + 0.3 && !holding) { pick.position.set(digX(NC - 1) + 0.2, 0.06, 0.4); pick.rotation.set(0, 0, -Math.PI / 2 - 0.05); }
    // debris
    debris.forEach(d => { const dt = t - d.ts; if (dt < 0 || dt > 1.3) { d.m.visible = false; return; } d.m.visible = true; const cx = d.col * CW + 0.05 + (d.col === strikes.length ? (NC - 1) * CW - d.col * CW : 0);
      d.m.position.set(cx + d.vx * dt, Math.max(0.05, d.y0 + d.vy * dt - 4.9 * dt * dt), d.vz * dt + 0.3); d.m.rotation.set(d.rs + dt * 6, dt * 5, 0); });
    // light
    const br = E.smooth(E.seg(t, FINAL, FINAL + 0.4));
    goldLight.intensity = 6 + 4 * E.smooth(E.seg(t, 9.8, 11.5)) + br * 60;
    goldLight.distance = 9 + br * 14; goldMat.emissiveIntensity = 0.9 + br * 1.5;
    seam.material.opacity = 1;
    lamp.position.set(x + 0.5, TH + 3, 4); lamp.target.position.set(x, 0.8, 0);
    renderer.toneMappingExposure = 1.1 + br * 0.35 - E.smooth(E.seg(t, FINAL + 0.4, 17)) * 0.15;
    // camera: tight side view, pulls back to show how close the gold is
    const reveal = E.ease(E.seg(t, 9.8, 12)) * (1 - E.ease(E.seg(t, 13.2, 14.6)) * 0.55);
    const camX = E.lerp(x + 0.9, (xFar + GX) / 2 + 0.6, reveal);
    const camZ = E.lerp(8.2, 13, reveal) + br * 1.2;
    camera.position.set(camX, 1.25 + reveal * 0.2, camZ); camera.lookAt(camX, 1.05, 0);
    // rays at the breach
    const v = new THREE.Vector3(GX - CW / 2, 1.1, 1).project(camera);
    rays.style.left = ((v.x * .5 + .5) * 1080) + 'px'; rays.style.top = ((-v.y * .5 + .5) * 1920) + 'px';
    rays.style.opacity = 0.6 * br * (1 - 0.35 * E.smooth(E.seg(t, 17, 19))); rays.style.transform = `rotate(${t * 6}deg) scale(${0.6 + br * 0.5})`;
    flash.style.opacity = E.smooth(E.seg(t, FINAL, FINAL + 0.15)) * (1 - E.smooth(E.seg(t, FINAL + 0.3, FINAL + 1.6)) * 0.75);
    hook.style.opacity = E.smooth(E.seg(t, 0.2, 0.6)) * (1 - E.smooth(E.seg(t, 2.6, 3.1)));
    mid.style.opacity = E.smooth(E.seg(t, 11.2, 11.7)) * (1 - E.smooth(E.seg(t, 13.1, 13.5)));
    end.style.opacity = E.smooth(E.seg(t, 17.2, 17.8));
    E.render();
  };
})();
