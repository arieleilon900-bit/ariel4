// +1% vs -1% every day
(function () {
  const { scene, camera } = E.init({ fogNear: 18, fogFar: 46, hemi: 0.28 });
  E.curtain(-40, 120, 90);
  window.DURATION = 19;
  const N = 34, d = 0.46, r = 0.24, Wd = 1.25, X = 0.8;
  const stepGeo = (h) => new THREE.BoxGeometry(Wd, h, d);
  const upSteps = [], downSteps = [];
  const baseMat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, metalness: 0.05, emissive: 0x000000 });
  // shared landing
  const land = new THREE.Mesh(new THREE.BoxGeometry(3.2, 20, 1.6), baseMat(0x2a2a2e)); land.position.set(0, -10, 0.5); land.receiveShadow = true; scene.add(land);
  for (let i = 0; i < N; i++) {
    const topU = (i + 1) * r, hU = topU + 20;
    const u = new THREE.Mesh(stepGeo(hU), baseMat(0x3a3836)); u.position.set(X, topU - hU / 2, -0.3 - d / 2 - i * d); u.receiveShadow = true; u.castShadow = true; scene.add(u);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(Wd, 0.025, 0.03), new THREE.MeshBasicMaterial({ color: 0xffc46b })); edge.position.set(X, topU + 0.005, u.position.z + d / 2 - 0.015); edge.visible = false; scene.add(edge);
    upSteps.push({ m: u, edge });
    const topD = -(i + 1) * r, hD = topD + 22;
    const dn = new THREE.Mesh(stepGeo(hD), baseMat(0x2c2d31)); dn.position.set(-X, topD - hD / 2, -0.3 - d / 2 - i * d); dn.receiveShadow = true; scene.add(dn);
    const e2 = new THREE.Mesh(new THREE.BoxGeometry(Wd, 0.025, 0.03), new THREE.MeshBasicMaterial({ color: 0x8a2a24 })); e2.position.set(-X, topD + 0.005, dn.position.z + d / 2 - 0.015); e2.visible = false; scene.add(e2);
    downSteps.push({ m: dn, edge: e2 });
  }
  // lights
  const keyU = new THREE.SpotLight(0xffd9a0, 260, 16, 0.55, 0.7, 1.6); keyU.castShadow = true; keyU.shadow.mapSize.set(1024, 1024); scene.add(keyU, keyU.target);
  const keyD = new THREE.SpotLight(0x9fb6ff, 160, 16, 0.5, 0.8, 1.8); keyD.castShadow = true; scene.add(keyD, keyD.target);
  const fill = new THREE.DirectionalLight(0xffffff, 0.35); fill.position.set(6, 10, 8); scene.add(fill);

  const fu = E.figure(), fd = E.figure();
  const lu = E.label('', '#47e08a', 50), ld = E.label('', '#ff5a52', 50);
  const mk = (el, t) => { el.innerHTML = t + '<b style="display:block;text-align:center;color:#fff;font-size:76px;letter-spacing:2px;font-weight:900">1.00</b>'; return el.querySelector('b'); };
  const nu = mk(lu, '+1% A DAY'), nd = mk(ld, '−1% A DAY');
  const day = E.text('DAY 1', 'day');
  const end = E.text('Same start.<br>Different habits.', 'end'); end.style.opacity = 0;
  const hook = E.text('Same person.<br>Two choices.', 'end'); hook.style.top = '300px';

  function pathY(s, dir) { const k = Math.max(0, s - 0.15); return dir * r * k; }
  window.frame = function (t) {
    const turn = E.ease(E.seg(t, 1.6, 2.4));
    const p = E.ease(E.seg(t, 2.4, 15.2)) ;            // progress of the walk
    const s = p * (N - 0.6);                           // steps walked
    const dayN = Math.max(1, Math.round(1 + 364 * p));
    // figures
    for (const [f, dir, x] of [[fu, 1, X], [fd, -1, -X]]) {
      const z = 0.35 - (s * d);
      f.root.position.set(x, pathY(s, dir), z);
      f.root.rotation.y = E.lerp(0, Math.PI, turn);
      const walking = t > 2.3 && t < 15.3;
      const phase = s * Math.PI;
      if (walking) E.pose(f, { walk: phase, stride: 0.42, climb: dir > 0 ? 0.55 : 0, lean: dir > 0 ? 0.08 : -0.06, nod: dir > 0 ? 0 : 0.25 });
      else if (t >= 15.3) E.pose(f, dir > 0 ? { armsUp: E.ease(E.seg(t, 15.6, 16.4)) * 0.9 } : { nod: 0.45, lean: 0.12 });
      else E.pose(f, { turn: Math.sin(t * 2) * 0.15 * (1 - turn) });
    }
    // steps glow behind the climber, fade on the way down
    upSteps.forEach((st, i) => { const on = s > i + 0.2; st.edge.visible = on; st.m.material.emissive.setHex(on ? 0x3a2a12 : 0x000000); });
    downSteps.forEach((st, i) => { const v = s > i + 0.2 ? 0.55 : 1; st.edge.visible = s > i + 0.2; st.m.material.color.setRGB(0.17 * v, 0.175 * v, 0.19 * v); });
    // lights follow
    const pu = fu.root.position, pd = fd.root.position;
    keyU.position.set(pu.x - 1.5, pu.y + 6, pu.z + 2.5); keyU.target.position.copy(pu);
    keyD.position.set(pd.x - 1.6, pd.y + 5, pd.z + 2); keyD.target.position.copy(pd);
    // camera: 3/4 view, pulls back as they split
    const midY = (pu.y + pd.y) / 2, midZ = pu.z;
    const spread = pu.y - pd.y;
    const dist = 8.5 + spread * 1.6 + E.ease(E.seg(t, 15, 18.5)) * 2.5;
    camera.position.set(-4.6 - spread * 0.2, midY + 2.4 + spread * 0.1, midZ + dist);
    camera.lookAt(0, midY + 0.7 + spread * 0.07, midZ - 0.8);
    // labels & numbers
    const vu = Math.pow(1.01, dayN), vd = Math.pow(0.99, dayN);
    const shown = E.smooth(E.seg(t, 2.1, 2.6));
    E.place(lu, E.headPos(fu, 0.45), shown); E.place(ld, E.headPos(fd, 0.45), shown);
    lu.style.marginTop = ld.style.marginTop = '-70px';
    nu.textContent = vu.toFixed(2); nd.textContent = vd.toFixed(2);
    nu.style.opacity = nd.style.opacity = E.smooth(E.seg(t, 2.4, 3));
    day.textContent = 'DAY ' + dayN; day.style.opacity = E.smooth(E.seg(t, 2.2, 2.8)) * (1 - E.smooth(E.seg(t, 16, 16.6)) * 0.0);
    hook.style.opacity = E.smooth(E.seg(t, 0.2, 0.7)) * (1 - E.smooth(E.seg(t, 1.9, 2.3)));
    end.style.opacity = E.smooth(E.seg(t, 16.2, 16.9));
    end.style.top = '430px';
    E.render();
  };
})();
