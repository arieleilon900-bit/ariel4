// Intensity vs Consistency: two towers
(function () {
  const { scene, camera } = E.init({ fogNear: 16, fogFar: 44, hemi: 0.3 });
  E.curtain(-18, 80, 70);
  window.DURATION = 18;
  const floor = new THREE.Mesh(new THREE.BoxGeometry(9, 1, 6), new THREE.MeshStandardMaterial({ color: 0x222226, roughness: 0.9 }));
  floor.position.y = -0.5; floor.receiveShadow = true; scene.add(floor);
  const BW = 0.85, BH = 0.3, XI = -1.45, XC = 1.45, TZ = -1.1;
  const blockMat = () => new THREE.MeshStandardMaterial({ color: 0xd9cfbf, roughness: 0.55, emissive: 0x1a140c });
  function makeBlock(x) { const m = new THREE.Mesh(new THREE.BoxGeometry(BW, BH * 0.96, BW), blockMat()); m.castShadow = m.receiveShadow = true; m.position.set(x, -50, TZ); scene.add(m); return m; }
  // schedules
  const intT = []; for (let i = 0; i < 10; i++) intT.push(2.0 + i * 0.17);
  const conT = []; for (let t = 2.0; t < 15.2; t += 0.4) conT.push(t);
  const intB = intT.map(() => makeBlock(XI)), conB = conT.map(() => makeBlock(XC));
  const FALL = [9, 8, 7]; // top blocks of intensity tower that topple at t=9
  const key = new THREE.SpotLight(0xffe2b8, 300, 40, 0.6, 0.6, 1.2); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0x9fb4ff, 0.6); rim.position.set(-6, 8, -6); scene.add(rim);
  const fi = E.figure(), fc = E.figure();
  fi.root.position.set(XI + 0.95, 0, -0.2); fc.root.position.set(XC - 0.95, 0, -0.2);
  const li = E.label('INTENSITY', '#ff7a45', 42), lc = E.label('CONSISTENCY', '#69b4ff', 42);
  const ni = E.label('0', '#fff', 84), nc = E.label('0', '#fff', 84);
  const day = E.text('DAY 1', 'day');
  const hook = E.text('10 blocks in one day<br>or 1 block every day?', 'end'); hook.style.top = '250px'; hook.style.fontSize = '64px';
  const end = E.text('Show up.<br>Every day.', 'end'); end.style.opacity = 0; end.style.top = '1380px';

  function drop(m, x, i, t0, t) {
    const k = E.seg(t, t0, t0 + 0.28); const y = i * BH + BH / 2;
    if (t < t0) { m.position.y = -50; return; }
    const e = k * k; m.position.set(x, y + (1 - e) * 4.5, TZ); m.rotation.set(0, (1 - e) * 0.6, 0);
  }
  window.frame = function (t) {
    intB.forEach((m, i) => {
      drop(m, XI, i, intT[i], t);
      const fi_ = FALL.indexOf(i);
      if (fi_ >= 0 && t > 9) { const k = E.ease(E.seg(t, 9 + fi_ * 0.12, 10 + fi_ * 0.12)); const y0 = i * BH + BH / 2;
        m.position.set(XI - k * (1.6 + fi_ * 0.5), E.lerp(y0, BH / 2 + (fi_ === 2 ? BH : 0), k) + Math.sin(k * Math.PI) * 0.6, TZ + k * (0.9 - fi_ * 0.5)); m.rotation.set(k * 1.2, k * (0.8 + fi_), k * 1.57); }
    });
    conB.forEach((m, i) => drop(m, XC, i, conT[i], t));
    const nI = intT.filter(x => t > x + 0.28).length - (t > 9.6 ? 3 : 0);
    const nC = conT.filter(x => t > x + 0.28).length;
    // intensity pose: frantic, then collapses and sits
    const sitK = E.ease(E.seg(t, 4.2, 5.2));
    if (t < 4.2) E.pose(fi, { armsUp: t > 1.9 ? 0.5 + 0.5 * Math.sin(t * 22) : 0, lean: t > 1.9 ? 0.1 : 0 });
    else E.pose(fi, { sit: sitK, nod: 0.5 * sitK, armL: 0.3, armR: 0.3 });
    fi.root.rotation.y = 0.35;
    // consistency: calm placing gesture each block
    let g = 0; for (const x of conT) { const k = E.seg(t, x - 0.12, x + 0.3); if (k > 0 && k < 1) g = Math.sin(k * Math.PI); }
    E.pose(fc, { armR: t > 1.9 && t < 15.3 ? 1.6 * g : 0, elbowR: 0.4 * g, turn: -0.2 * g, armsUp: E.ease(E.seg(t, 15.6, 16.2)) * 0.85 });
    fc.root.rotation.y = -0.35;
    // camera rises with the tall tower
    const topC = nC * BH;
    const pull = E.ease(E.seg(t, 2, 15.5));
    const camY = 1.6 + topC * 0.45, dist = 9 + topC * 0.95 + E.ease(E.seg(t, 15, 17.5)) * 1.5;
    camera.position.set(0.6, camY + 1.2, dist);
    camera.lookAt(0, 1.1 + topC * 0.42, -0.6);
    key.position.set(1.5, Math.max(8, topC + 5), 5); key.target.position.set(0, topC * 0.3, TZ);
    // labels
    const sh = E.smooth(E.seg(t, 1.6, 2.1));
    E.place(li, new THREE.Vector3(XI, Math.max(nI, 0) * BH + 0.35, TZ), sh); E.place(lc, new THREE.Vector3(XC, nC * BH + 0.35, TZ), sh);
    li.style.marginTop = lc.style.marginTop = '-95px';
    ni.textContent = nI; nc.textContent = nC;
    E.place(ni, new THREE.Vector3(XI, Math.max(nI, 0) * BH + 0.35, TZ), sh); E.place(nc, new THREE.Vector3(XC, nC * BH + 0.35, TZ), sh);
    day.textContent = 'DAY ' + Math.max(1, nC); day.style.opacity = sh;
    hook.style.opacity = E.smooth(E.seg(t, 0.15, 0.6)) * (1 - E.smooth(E.seg(t, 1.6, 2)));
    end.style.opacity = E.smooth(E.seg(t, 16, 16.7));
    E.render();
  };
})();
