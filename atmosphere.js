const TAU = Math.PI * 2;

function nightSkyTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.Color(0x0a162b);
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, '#040a18');
  grad.addColorStop(0.45, '#0c1f3d');
  grad.addColorStop(0.76, '#152e50');
  grad.addColorStop(1, '#091426');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const glow = ctx.createRadialGradient(180, 325, 10, 180, 325, 180);
  glow.addColorStop(0, '#2e4e6e48');
  glow.addColorStop(1, '#2e4e6e00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function softGlowTexture(THREE, inner = 'rgba(255,255,255,1)', mid = 'rgba(255,236,190,0.65)', outer = 'rgba(255,210,120,0)') {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
  g.addColorStop(0, inner);
  g.addColorStop(0.35, mid);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function addPointField(THREE, scene, isSnow, random, time, pixelScale) {
  const count = isSnow ? 520 : 900;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    if (isSnow) {
      positions[i * 3] = (random() - 0.5) * 24;
      positions[i * 3 + 1] = 0.05 + random() * 9.5;
      positions[i * 3 + 2] = (random() - 0.5) * 24;
      sizes[i] = 0.016 + random() ** 2 * 0.038;
    } else {
      const dist = 34 + random() * 14;
      const theta = random() * TAU;
      const y = 0.06 + random() * 0.94;
      const r = Math.sqrt(Math.max(0, 1 - y * y)) * dist;
      positions[i * 3] = Math.sin(theta) * r;
      positions[i * 3 + 1] = y * dist - 1.5;
      positions[i * 3 + 2] = Math.cos(theta) * r;
      sizes[i] = 0.06 + random() ** 4 * 0.16;
    }
    phases[i] = random() * TAU;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const mat = new THREE.ShaderMaterial({
    defines: isSnow ? { SNOW: 1 } : {},
    uniforms: {
      uTime: time,
      uScale: pixelScale,
      uColor: { value: new THREE.Color(isSnow ? 0xe5f1ff : 0xdbe6ff) }
    },
    vertexShader: `
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      uniform float uScale;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        #ifdef SNOW
          p.y = 0.05 + mod(p.y - 0.05 - uTime * (0.28 + aPhase * 0.04), 9.5);
          p.x += sin(uTime * 0.38 + aPhase) * 0.28;
          p.z += cos(uTime * 0.26 + aPhase) * 0.16;
          vAlpha = 0.62 * smoothstep(0.05, 0.55, p.y) * (1.0 - smoothstep(8.7, 9.55, p.y));
        #else
          vAlpha = 0.42 + 0.32 * sin(aPhase + uTime * 0.65);
        #endif
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z), 1.0, 7.5);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        vec2 d = gl_PointCoord * 2.0 - 1.0;
        float fade = 1.0 - smoothstep(0.05, 0.92, dot(d, d));
        gl_FragColor = vec4(uColor, vAlpha * fade);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const points = new THREE.Points(geo, mat);
  points.name = isSnow ? 'Snowfall' : 'Starfield';
  points.frustumCulled = false;
  scene.add(points);
  return points;
}

function createShootingStars(THREE, scene, random) {
  const glowTex = softGlowTexture(THREE, 'rgba(255,255,255,1)', 'rgba(205,232,255,0.75)', 'rgba(130,190,255,0)');
  const POOL = 4;
  const meteors = [];

  for (let i = 0; i < POOL; i++) {
    // Tapered glowing ribbon tail + bright head sprite
    const segs = 12;
    const positions = new Float32Array((segs + 1) * 2 * 3);
    const colors = new Float32Array((segs + 1) * 2 * 3);
    const indices = [];
    for (let s = 0; s < segs; s++) {
      const a = s * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);

    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      fog: false
    });

    const tail = new THREE.Mesh(geo, mat);
    tail.frustumCulled = false;
    tail.visible = false;
    scene.add(tail);

    const headMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false
    });
    const head = new THREE.Sprite(headMat);
    head.visible = false;
    head.scale.set(0.95, 0.95, 1);
    scene.add(head);

    meteors.push({
      active: false,
      age: 0,
      duration: 1.3,
      start: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      tailLen: 4.5,
      segs,
      tail,
      head,
      positions,
      colors,
      geo,
      mat,
      headMat,
      bright: false
    });
  }

  let nextSpawn = 1.6;

  function spawn(bright = false) {
    const m = meteors.find((x) => !x.active) || meteors[0];
    m.active = true;
    m.age = 0;
    m.bright = bright;
    m.duration = bright ? 1.65 : 1.05 + random() * 0.55;
    m.tailLen = bright ? 6.2 : 3.6 + random() * 2.1;

    const fromRight = bright ? true : random() > 0.3;
    const x = bright ? 8.2 : (fromRight ? 5.5 + random() * 9.0 : -12.0 - random() * 5.0);
    const y = bright ? 8.1 : 6.0 + random() * 4.4;
    const z = bright ? -14.5 : -14.5 - random() * 9.5;
    m.start.set(x, y, z);

    const dirX = fromRight ? -(8.5 + random() * 3.5) : (8.5 + random() * 3.5);
    const dirY = -(2.4 + random() * 1.4);
    const dirZ = (random() - 0.5) * 1.0;
    m.vel.set(dirX, dirY, dirZ);

    m.tail.visible = true;
    m.head.visible = true;
  }

  const tmpHead = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpSide = new THREE.Vector3();
  const tmpPt = new THREE.Vector3();

  function update(dt) {
    nextSpawn -= dt;
    if (nextSpawn <= 0) {
      spawn(false);
      nextSpawn = 3.2 + random() * 3.4;
    }

    for (const m of meteors) {
      if (!m.active) continue;
      m.age += dt;
      const t = m.age / m.duration;
      if (t >= 1) {
        m.active = false;
        m.tail.visible = false;
        m.head.visible = false;
        continue;
      }

      const fade = Math.sin(t * Math.PI);
      const alpha = fade * (m.bright ? 1.0 : 0.85);
      tmpHead.copy(m.start).addScaledVector(m.vel, m.age);
      m.head.position.copy(tmpHead);
      const hScale = (m.bright ? 1.35 : 0.85) * (0.7 + 0.5 * fade);
      m.head.scale.set(hScale, hScale, 1);
      m.headMat.opacity = alpha;

      tmpDir.copy(m.vel).normalize();
      tmpSide.set(-tmpDir.y, tmpDir.x, 0).normalize();

      const maxHalfWidth = m.bright ? 0.14 : 0.095;
      for (let s = 0; s <= m.segs; s++) {
        const u = s / m.segs; // 0 = head, 1 = tail tip
        const w = maxHalfWidth * (1 - u);
        tmpPt.copy(tmpHead).addScaledVector(tmpDir, -u * m.tailLen);
        const idx = s * 2 * 3;
        m.positions[idx] = tmpPt.x + tmpSide.x * w;
        m.positions[idx + 1] = tmpPt.y + tmpSide.y * w;
        m.positions[idx + 2] = tmpPt.z;
        m.positions[idx + 3] = tmpPt.x - tmpSide.x * w;
        m.positions[idx + 4] = tmpPt.y - tmpSide.y * w;
        m.positions[idx + 5] = tmpPt.z;

        const cFade = (1 - u) ** 1.45;
        const r = cFade * (m.bright ? 1.0 : 0.92);
        const g = cFade * (m.bright ? 0.95 : 0.96);
        const b = cFade * 1.0;
        m.colors[idx] = r; m.colors[idx + 1] = g; m.colors[idx + 2] = b;
        m.colors[idx + 3] = r; m.colors[idx + 4] = g; m.colors[idx + 5] = b;
      }
      m.geo.attributes.position.needsUpdate = true;
      m.geo.attributes.color.needsUpdate = true;
      m.mat.opacity = alpha;
    }
  }

  return { update, trigger: () => spawn(true) };
}

function buildReindeer(THREE, isRudolph) {
  const g = new THREE.Group();
  const brown = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.85 });
  const antlerMat = new THREE.MeshStandardMaterial({ color: 0xb9946b, roughness: 0.72 });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.34, 4, 8), brown);
  body.rotation.z = Math.PI / 2;
  g.add(body);

  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.22, 4, 6), brown);
  neck.position.set(0.24, 0.16, 0);
  neck.rotation.z = -0.35;
  g.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 8), brown);
  head.scale.set(1.25, 0.92, 0.85);
  head.position.set(0.32, 0.27, 0);
  g.add(head);

  const noseMat = isRudolph
    ? new THREE.MeshStandardMaterial({
      color: 0xff2c2c,
      emissive: 0xff2626,
      emissiveIntensity: 4.0,
      roughness: 0.25
    })
    : dark;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(isRudolph ? 0.048 : 0.028, 8, 8), noseMat);
  nose.position.set(0.45, 0.26, 0);
  g.add(nose);

  // Antlers
  for (const side of [-1, 1]) {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.24, 5), antlerMat);
    stem.position.set(0.28, 0.42, side * 0.055);
    stem.rotation.z = 0.25;
    stem.rotation.x = side * 0.38;
    g.add(stem);
    const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.12, 5), antlerMat);
    prong.position.set(0.32, 0.45, side * 0.09);
    prong.rotation.z = -0.55;
    prong.rotation.x = side * 0.45;
    g.add(prong);
  }

  // Animated leaping legs
  const legs = [];
  const legPos = [
    [0.16, -0.14, 0.08],
    [0.16, -0.14, -0.08],
    [-0.16, -0.14, 0.08],
    [-0.16, -0.14, -0.08]
  ];
  legPos.forEach(([lx, ly, lz], i) => {
    const pivot = new THREE.Group();
    pivot.position.set(lx, ly + 0.08, lz);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.24, 3, 5), dark);
    leg.position.y = -0.12;
    pivot.add(leg);
    g.add(pivot);
    legs.push({ pivot, front: i < 2 });
  });

  // Tail puff
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), new THREE.MeshStandardMaterial({ color: 0xe8d9c5, roughness: 0.9 }));
  tail.position.set(-0.27, 0.07, 0);
  g.add(tail);

  g.userData.legs = legs;
  return g;
}

function createSantaFlyby(THREE, scene, random) {
  const rig = new THREE.Group();
  rig.name = 'SantaFlyby';

  // Sleigh
  const redMat = new THREE.MeshStandardMaterial({ color: 0xb81d2e, roughness: 0.35, metalness: 0.15, emissive: 0x3b060c, emissiveIntensity: 0.45 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c45f, roughness: 0.25, metalness: 0.85, emissive: 0x704c12, emissiveIntensity: 0.55 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf6f3ee, roughness: 0.82, emissive: 0x33302c, emissiveIntensity: 0.3 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xffd1b0, roughness: 0.72 });
  const sackMat = new THREE.MeshStandardMaterial({ color: 0x9e5e2e, roughness: 0.88 });

  const sleigh = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.32, 0.56), redMat);
  hull.position.set(0, 0.14, 0);
  sleigh.add(hull);

  const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.56), redMat);
  backrest.position.set(-0.4, 0.34, 0);
  backrest.rotation.z = 0.22;
  sleigh.add(backrest);

  const trim = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.06, 0.6), goldMat);
  trim.position.set(0, 0.3, 0);
  sleigh.add(trim);

  // Runners
  for (const side of [-1, 1]) {
    const runner = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.04, 0.045), goldMat);
    runner.position.set(0.05, -0.1, side * 0.25);
    sleigh.add(runner);
    const curl = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.022, 6, 12, Math.PI * 1.15), goldMat);
    curl.position.set(0.58, 0.02, side * 0.25);
    curl.rotation.z = -Math.PI * 0.5;
    sleigh.add(curl);
  }

  // Gift sack
  const sack = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), sackMat);
  sack.scale.set(1, 1.15, 0.95);
  sack.position.set(-0.22, 0.42, 0);
  sleigh.add(sack);

  // Santa
  const santa = new THREE.Group();
  santa.position.set(0.14, 0.4, 0);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.22, 5, 8), redMat);
  santa.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), skinMat);
  head.position.set(0.02, 0.28, 0);
  santa.add(head);
  const beard = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 6), whiteMat);
  beard.position.set(0.08, 0.21, 0);
  santa.add(beard);
  const hatBrim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.032, 6, 12), whiteMat);
  hatBrim.rotation.x = Math.PI / 2;
  hatBrim.position.set(0.01, 0.36, 0);
  santa.add(hatBrim);
  const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.28, 8), redMat);
  hatCone.position.set(-0.04, 0.49, 0);
  hatCone.rotation.z = 0.45;
  santa.add(hatCone);
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 6), whiteMat);
  pom.position.set(-0.12, 0.6, 0);
  santa.add(pom);
  sleigh.add(santa);

  rig.add(sleigh);

  // 3 leaping reindeer team leading along +X
  const deer = [];
  const offsets = [
    { x: 1.35, y: 0.12, z: 0.22, rudolph: false },
    { x: 1.35, y: 0.12, z: -0.22, rudolph: false },
    { x: 2.35, y: 0.22, z: 0, rudolph: true }
  ];
  offsets.forEach((o) => {
    const d = buildReindeer(THREE, o.rudolph);
    d.position.set(o.x, o.y, o.z);
    rig.add(d);
    deer.push({ mesh: d, baseY: o.y, phase: random() * TAU });
  });

  // Glowing golden reins connecting sleigh to reindeer
  const reinMat = new THREE.LineBasicMaterial({ color: 0xfad782, transparent: true, opacity: 0.78 });
  for (const d of deer) {
    const rGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0.42, 0.3, d.mesh.position.z * 0.4),
      new THREE.Vector3(d.mesh.position.x + 0.25, d.mesh.position.y + 0.18, d.mesh.position.z)
    ]);
    rig.add(new THREE.Line(rGeo, reinMat));
  }

  // Slight soft warm glow sprite behind Rudolph's nose
  const rudolphGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softGlowTexture(THREE, 'rgba(255,90,90,1)', 'rgba(255,40,40,0.45)', 'rgba(255,20,20,0)'),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false
  }));
  rudolphGlow.position.set(2.35 + 0.45, 0.22 + 0.26, 0);
  rudolphGlow.scale.set(0.6, 0.6, 1);
  rig.add(rudolphGlow);

  rig.scale.setScalar(0.72);
  rig.visible = false;
  scene.add(rig);

  // Magic golden stardust trail following the sleigh
  const MAX_TRAIL = 140;
  const tPos = new Float32Array(MAX_TRAIL * 3);
  const tLife = new Float32Array(MAX_TRAIL);
  const tVel = new Float32Array(MAX_TRAIL * 3);
  for (let i = 0; i < MAX_TRAIL; i++) tPos[i * 3 + 1] = -999;

  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  const trailMat = new THREE.PointsMaterial({
    size: 0.26,
    map: softGlowTexture(THREE, 'rgba(255,248,215,1)', 'rgba(255,212,112,0.7)', 'rgba(255,180,60,0)'),
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false
  });
  const trail = new THREE.Points(trailGeo, trailMat);
  trail.frustumCulled = false;
  scene.add(trail);

  let active = false;
  let age = 0;
  let duration = 12.0;
  let cooldown = 2.4;
  let trailCursor = 0;
  let emitAcc = 0;
  let goingRight = true;
  const worldTrailOrigin = new THREE.Vector3();

  function launch(force = false) {
    if (active && !force) return;
    active = true;
    age = 0;
    duration = 11.5;
    goingRight = !goingRight;
    rig.visible = true;
  }

  function update(dt) {
    // Update golden trail particles always so they fade naturally after exit
    let anyTrail = false;
    for (let i = 0; i < MAX_TRAIL; i++) {
      if (tLife[i] <= 0) {
        tPos[i * 3 + 1] = -999;
        continue;
      }
      anyTrail = true;
      tLife[i] = Math.max(0, tLife[i] - dt * 0.55);
      tPos[i * 3] += tVel[i * 3] * dt;
      tPos[i * 3 + 1] += tVel[i * 3 + 1] * dt;
      tPos[i * 3 + 2] += tVel[i * 3 + 2] * dt;
    }

    if (!active) {
      cooldown -= dt;
      if (cooldown <= 0) launch(false);
    } else {
      age += dt;
      const p = age / duration;
      if (p >= 1) {
        active = false;
        rig.visible = false;
        cooldown = 16.0;
      } else {
        const spanX = 16.5;
        const x = goingRight ? (-spanX + p * spanX * 2) : (spanX - p * spanX * 2);
        const y = 4.65 + Math.sin(p * Math.PI) * 1.45 + Math.sin(age * 2.2) * 0.14;
        const z = -12.8 - Math.sin(p * Math.PI) * 1.8;
        rig.position.set(x, y, z);
        rig.rotation.y = goingRight ? 0 : Math.PI;
        rig.rotation.z = Math.cos(p * Math.PI) * 0.08;

        // Galloping deer animation
        deer.forEach((d, idx) => {
          const gPhase = age * 7.5 + d.phase + idx * 0.7;
          d.mesh.position.y = d.baseY + Math.sin(gPhase) * 0.06;
          d.mesh.rotation.z = Math.cos(gPhase) * 0.14;
          for (const l of d.mesh.userData.legs) {
            l.pivot.rotation.z = (l.front ? 1 : -1) * Math.sin(gPhase) * 0.65;
          }
        });

        // Emit golden dust from behind sleigh
        emitAcc += dt;
        while (emitAcc > 0.032) {
          emitAcc -= 0.032;
          worldTrailOrigin.set(goingRight ? -0.45 : 0.45, 0.08, 0).multiplyScalar(0.72).add(rig.position);
          const i = trailCursor;
          trailCursor = (trailCursor + 1) % MAX_TRAIL;
          tPos[i * 3] = worldTrailOrigin.x + (random() - 0.5) * 0.25;
          tPos[i * 3 + 1] = worldTrailOrigin.y + (random() - 0.5) * 0.22;
          tPos[i * 3 + 2] = worldTrailOrigin.z + (random() - 0.5) * 0.2;
          tVel[i * 3] = (random() - 0.5) * 0.22;
          tVel[i * 3 + 1] = -0.18 + random() * 0.25;
          tVel[i * 3 + 2] = (random() - 0.5) * 0.15;
          tLife[i] = 1.0;
          anyTrail = true;
        }
      }
    }

    if (anyTrail) trailGeo.attributes.position.needsUpdate = true;
  }

  return { update, trigger: () => launch(true) };
}

function createChimneySmoke(THREE, scene, random) {
  const MAX = 28;
  const origin = new THREE.Vector3(-6.132, 4.24, -7.511);
  const tex = softGlowTexture(THREE, 'rgba(220,230,245,0.42)', 'rgba(195,210,232,0.2)', 'rgba(180,200,225,0)');
  const puffs = [];

  for (let i = 0; i < MAX; i++) {
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const sp = new THREE.Sprite(mat);
    sp.visible = false;
    scene.add(sp);
    puffs.push({
      sp,
      mat,
      age: (i / MAX) * 5.2,
      life: 4.6 + random() * 1.4,
      driftX: 0.28 + random() * 0.22,
      driftZ: -0.06 + (random() - 0.5) * 0.14,
      rise: 0.42 + random() * 0.16,
      wobble: random() * TAU
    });
  }

  function update(dt) {
    for (const p of puffs) {
      p.age += dt;
      if (p.age >= p.life) p.age -= p.life;
      const u = p.age / p.life;
      p.sp.visible = true;
      p.sp.position.set(
        origin.x + u * p.life * p.driftX + Math.sin(p.age * 1.3 + p.wobble) * 0.12 * u,
        origin.y + u * p.life * p.rise,
        origin.z + u * p.life * p.driftZ + Math.cos(p.age * 1.1 + p.wobble) * 0.08 * u
      );
      const s = 0.28 + u * 1.15;
      p.sp.scale.set(s, s, 1);
      p.mat.opacity = Math.sin(u * Math.PI) * 0.48 * (1 - u * 0.35);
    }
  }

  return {
    update,
    setOrigin: (vec) => origin.copy(vec)
  };
}

function createParticleTitle(THREE, camera, random, time, pixelScale) {
  const w = 1100;
  const h = 220;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { resize: () => {} };

  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'italic 600 106px Georgia, "Palatino Linotype", "Times New Roman", serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Merry Christmas', w / 2, h / 2);

  const img = ctx.getImageData(0, 0, w, h).data;
  const positions = [];
  const colors = [];
  const sizes = [];
  const phases = [];

  const gold = new THREE.Color(0xf7cf7e);
  const champagne = new THREE.Color(0xfff1cf);
  const amber = new THREE.Color(0xffb85c);
  const tmp = new THREE.Color();

  const step = 3;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const a = img[(y * w + x) * 4 + 3];
      if (a < 100) continue;
      const nx = (x - w / 2) / w;
      const ny = -(y - h / 2) / w;
      const jx = (random() - 0.5) * (step * 0.55) / w;
      const jy = (random() - 0.5) * (step * 0.55) / w;
      const jz = (random() - 0.5) * 0.012;
      positions.push(nx + jx, ny + jy, jz);

      const mix = random();
      if (mix < 0.55) tmp.copy(gold).lerp(champagne, mix / 0.55);
      else tmp.copy(champagne).lerp(amber, (mix - 0.55) / 0.45);
      colors.push(tmp.r, tmp.g, tmp.b);
      sizes.push(0.036 + random() ** 2 * 0.044);
      phases.push(random() * TAU);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));

  const titleScale = { value: 1 };
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: time,
      uScale: titleScale
    },
    vertexShader: `
      attribute vec3 color;
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      uniform float uScale;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.72 + aPhase) * 0.0012;
        p.y += cos(uTime * 0.85 + aPhase * 1.15) * 0.0015;
        vColor = color;
        vAlpha = 0.72 + 0.28 * sin(uTime * 2.1 + aPhase * 1.7);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z), 1.4, 6.2);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 d = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(d, d);
        if (r2 > 1.0) discard;
        float glow = exp(-r2 * 2.8);
        gl_FragColor = vec4(vColor * 1.25, vAlpha * glow);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    fog: false
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'ParticleTitle';
  points.renderOrder = 20;
  points.frustumCulled = false;

  const group = new THREE.Group();
  group.position.set(0, 0, -8);
  group.add(points);
  if (camera) camera.add(group);

  function resize(cam, height, buttonsBottom) {
    if (!cam) return;
    const dist = 8;
    const visH = 2 * Math.tan((cam.fov * Math.PI) / 360) * dist;
    const visW = visH * (cam.aspect || 1);
    const narrow = cam.aspect < 0.85;
    const targetW = Math.min(visW * (narrow ? 0.89 : 0.56), visH * 0.96);
    const top = narrow ? Math.max(0.11, (buttonsBottom + 30) / height) : 0.11;
    titleScale.value = pixelScale.value * (narrow ? cam.aspect * 0.8 : 1);
    group.scale.setScalar(targetW);
    group.position.set(0, visH * (0.5 - top), -dist);
  }

  return { resize };
}

export function buildAtmosphere(THREE, scene, camera) {
  scene.background = nightSkyTexture(THREE);
  scene.fog = new THREE.FogExp2(0x0c1b33, 0.02);

  const time = { value: 0 };
  const pixelScale = { value: 1 };
  let seed = 202612;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  addPointField(THREE, scene, false, random, time, pixelScale);
  addPointField(THREE, scene, true, random, time, pixelScale);

  const meteors = createShootingStars(THREE, scene, random);
  const santa = createSantaFlyby(THREE, scene, random);
  const smoke = createChimneySmoke(THREE, scene, random);
  const title = createParticleTitle(THREE, camera, random, time, pixelScale);

  function update(dt) {
    time.value += dt;
    meteors.update(dt);
    santa.update(dt);
    smoke.update(dt);
  }

  return {
    time,
    pixelScale,
    update,
    triggerMeteor: meteors.trigger,
    triggerSanta: santa.trigger,
    setChimneyPosition: smoke.setOrigin,
    resizeTitle: title.resize
  };
}
