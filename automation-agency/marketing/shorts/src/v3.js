// The comfort zone
(function () {
  const { scene, camera } = E.init({ fogNear: 12, fogFar: 38, hemi: 0.3, exposure: 1.15 });
  window.DURATION = 17;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x1c1c20, roughness: 0.85 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const ring = (r, c) => { const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.035, r, 96), new THREE.MeshBasicMaterial({ color: c, transparent: true })); m.rotation.x = -Math.PI / 2; m.position.y = 0.01; scene.add(m); return m; };
  const R1 = 1.25, GZ = -9.5, R2 = 3.6;
  const ring1 = ring(R1, 0xffcf8a), ring2 = ring(R2, 0x5fe39a); ring2.position.z = GZ; ring2.material.opacity = 0;
  const spot1 = new THREE.SpotLight(0xffd9a6, 220, 20, 0.2, 0.25, 1.2); spot1.position.set(0, 9, 0.2); spot1.target.position.set(0, 0, 0); spot1.castShadow = true; spot1.shadow.mapSize.set(1024, 1024); scene.add(spot1, spot1.target);
  const spot2 = new THREE.SpotLight(0xd8ffe6, 0, 30, 0.42, 0.3, 1.1); spot2.position.set(0, 12, GZ + 0.5); spot2.target.position.set(0, 0, GZ); spot2.castShadow = true; scene.add(spot2, spot2.target);
  const glow = new THREE.PointLight(0xffd9a6, 0, 6, 1.5); scene.add(glow);
  // footstep tiles that light up on the way out
  const tiles = []; for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.36), new THREE.MeshBasicMaterial({ color: 0xffc977, transparent: true, opacity: 0 })); m.rotation.x = -Math.PI / 2; m.position.set((i % 2 ? 0.14 : -0.14), 0.012, -R1 - 0.35 - i * 0.62); scene.add(m); tiles.push(m); }
  const f = E.figure();
  const lz = E.label('COMFORT ZONE', '#ffcf8a', 46), lg = E.label('GROWTH', '#5fe39a', 62);
  const hook = E.text('Nothing grows<br>in here.', 'end'); hook.style.top = '260px';
  const end = E.text('Step out.<br>The light follows.', 'end'); end.style.opacity = 0; end.style.top = '1420px';
  const outZ = -R1 - 0.25, farZ = GZ + 0.6;
  window.frame = function (t) {
    // path of the figure along z (walking away from camera = facing -z)
    let z = 0, walking = false, ph = 0, pose = {};
    if (t < 2.6) { z = 0; pose = { turn: Math.sin(t * 1.6) * 0.6 }; f.root.rotation.y = E.lerp(0, Math.PI, E.ease(E.seg(t, 2.0, 2.6))); }
    else if (t < 4.0) { const k = E.seg(t, 2.6, 4.0); z = E.lerp(0, outZ + 0.15, k); walking = true; ph = (-z) * Math.PI / 0.62; f.root.rotation.y = Math.PI; }
    else if (t < 5.6) { const back = E.smooth(E.seg(t, 4.2, 4.8)) - E.smooth(E.seg(t, 5.0, 5.6)); z = outZ + 0.15 + back * 0.35; pose = { turn: E.smooth(E.seg(t, 4.3, 4.9)) * 0.9 * (1 - E.smooth(E.seg(t, 5.1, 5.6))), nod: 0.15 }; f.root.rotation.y = Math.PI; }
    else if (t < 11.2) { const k = E.seg(t, 5.6, 11.2); z = E.lerp(outZ + 0.15, farZ, k); walking = true; ph = (-z) * Math.PI / 0.62; f.root.rotation.y = Math.PI; }
    else { z = farZ; f.root.rotation.y = E.lerp(Math.PI, Math.PI * 2, E.ease(E.seg(t, 12.3, 13.2))); pose = { armsUp: E.ease(E.seg(t, 13.2, 13.9)) * 0.9 }; }
    f.root.position.set(0, 0, z);
    if (walking) E.pose(f, { walk: ph, stride: 0.5, lean: t > 5.6 && t < 7 ? 0.12 : 0.04 }); else E.pose(f, pose);
    // tiles light as the figure passes
    tiles.forEach((m) => { m.material.opacity = z < m.position.z + 0.1 ? 0.85 : 0; });
    glow.position.set(0, 0.6, z); glow.position.y = 2.2; glow.intensity = t > 2.6 && t < 11.4 ? 6 : 0;
    // growth circle lights up
    const gk = E.ease(E.seg(t, 11.2, 12.2));
    spot2.intensity = 420 * gk; ring2.material.opacity = gk; ring2.scale.setScalar(0.4 + 0.6 * gk);
    ring1.material.opacity = 1 - 0.5 * gk;
    // camera: behind and above, then cranes up to reveal both circles
    const crane = E.ease(E.seg(t, 11.6, 16));
    const followZ = Math.min(z, 0);
    camera.position.set(E.lerp(2.2, 3.5, crane), E.lerp(3.6, 15, crane), E.lerp(followZ + 7.2, 6, crane));
    camera.lookAt(0, E.lerp(0.9, 0, crane), E.lerp(followZ - 1.2, GZ * 0.55, crane));
    // labels
    E.place(lz, new THREE.Vector3(0, 0.05, R1 + 0.05), E.smooth(E.seg(t, 0.4, 1)) * (1 - 0.4 * gk));
    lz.style.marginTop = '-30px';
    E.place(lg, new THREE.Vector3(0, 0.05, GZ + R2), gk);
    lg.style.marginTop = '120px';
    hook.style.opacity = E.smooth(E.seg(t, 0.4, 0.9)) * (1 - E.smooth(E.seg(t, 3.3, 3.8)));
    end.style.opacity = E.smooth(E.seg(t, 14.3, 15));
    E.render();
  };
})();
