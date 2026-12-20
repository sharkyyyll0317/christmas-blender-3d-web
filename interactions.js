import { playBell, playGiftChord, playStockingSparkle, startMusicIfAllowed } from './audio.js';

const BLESSINGS = [
  '愿小木屋的暖光穿过冬夜，照亮你新一年的每一段旅程。圣诞快乐！',
  '愿雪落无声，好运有声；平安喜乐，常伴左右。Merry Christmas!',
  '愿这一树星光与铃声，把所有温暖和惊喜都带到你身边。',
  '愿冬日有热可可，心中有光亮，所念皆如愿。',
  '愿每一个平凡的日子，都像圣诞夜一样闪闪发光。'
];

const LIGHT_MODES = [
  { name: '彩灯：温暖常亮', mode: 'steady' },
  { name: '彩灯：呼吸脉动', mode: 'breathe' },
  { name: '彩灯：节日闪烁', mode: 'sparkle' }
];

function createSparkleTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(255,244,210,0.85)');
  g.addColorStop(0.6, 'rgba(255,206,120,0.28)');
  g.addColorStop(1, 'rgba(255,200,100,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function createSparkleSystem(THREE, scene) {
  const MAX = 220;
  const positions = new Float32Array(MAX * 3);
  const velocities = new Float32Array(MAX * 3);
  const life = new Float32Array(MAX);
  const maxLife = new Float32Array(MAX);
  const colors = new Float32Array(MAX * 3);
  for (let i = 0; i < MAX; i++) life[i] = 0;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.24,
    map: createSparkleTexture(THREE),
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  let cursor = 0;
  function burst(origin, count = 28, palette = [0xffe08a, 0xfff4d2, 0xffb76b]) {
    const tmp = new THREE.Color();
    for (let k = 0; k < count; k++) {
      const i = cursor;
      cursor = (cursor + 1) % MAX;
      positions[i * 3] = origin.x + (Math.random() - 0.5) * 0.18;
      positions[i * 3 + 1] = origin.y + (Math.random() - 0.5) * 0.14;
      positions[i * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.18;
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.55 + Math.random() * 1.45;
      velocities[i * 3] = Math.cos(angle) * speed * 0.7;
      velocities[i * 3 + 1] = 0.95 + Math.random() * 1.5;
      velocities[i * 3 + 2] = Math.sin(angle) * speed * 0.7;
      maxLife[i] = life[i] = 0.85 + Math.random() * 0.7;
      tmp.setHex(palette[k % palette.length]);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }

  function update(dt) {
    let any = false;
    for (let i = 0; i < MAX; i++) {
      if (life[i] <= 0) {
        positions[i * 3 + 1] = -999;
        continue;
      }
      any = true;
      life[i] = Math.max(0, life[i] - dt);
      velocities[i * 3 + 1] -= 2.3 * dt;
      positions[i * 3] += velocities[i * 3] * dt;
      positions[i * 3 + 1] += velocities[i * 3 + 1] * dt;
      positions[i * 3 + 2] += velocities[i * 3 + 2] * dt;
    }
    points.visible = any;
    if (any) geo.attributes.position.needsUpdate = true;
  }

  return { burst, update };
}

function collectEmissiveMaterials(THREE, root) {
  const list = [];
  const seen = new Set();
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m || seen.has(m)) continue;
      if (m.emissive && (m.emissiveIntensity > 0 || m.emissive.getHex() !== 0)) {
        seen.add(m);
        list.push({ mat: m, base: m.emissiveIntensity || 1 });
      }
    }
  });
  return list;
}

export function bindSceneInteractions({
  THREE,
  canvas,
  scene,
  camera,
  groups,
  lights,
  onToast,
  signal
}) {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const sparkles = createSparkleSystem(THREE, scene);

  const dialog = document.querySelector('#gift-card');
  const giftText = document.querySelector('#gift-blessing');
  const closeGift = document.querySelector('#close-gift');
  const hint = document.querySelector('#swipe-hint');

  let downPos = null;
  let audioBooted = false;
  let lightModeIndex = 1; // default: breathe
  let cabinBoost = 1.0;
  let lampBoost = 1.0;
  let giftLidOpen = false;
  let giftLidAngle = 0;
  let blessingCursor = 0;
  let time = 0;

  const swings = new Map(); // object -> { amp, phase, speed, axis, baseRot, bounceY, baseY }
  const pickTargets = [];

  function registerTarget(obj, kind) {
    if (!obj) return;
    obj.userData.interactKind = kind;
    obj.traverse((child) => {
      if (child.isMesh) {
        child.userData.interactRoot = obj;
        child.userData.interactKind = kind;
        pickTargets.push(child);
      }
    });
  }

  for (const b of groups.bells) registerTarget(b, 'bell');
  for (const s of groups.stockings) registerTarget(s, 'stocking');
  for (const g of groups.gifts) registerTarget(g, 'gift');
  registerTarget(groups.giftLid, 'gift');
  registerTarget(groups.star, 'lights');
  registerTarget(groups.lightsObj, 'lights');
  registerTarget(groups.heroTree, 'lights');
  registerTarget(groups.ornaments, 'lights');
  registerTarget(groups.cabin, 'cabin');
  registerTarget(groups.cabinGlow, 'cabin');
  registerTarget(groups.snowman, 'snowman');
  registerTarget(groups.lamp, 'lamp');
  registerTarget(groups.lampGlow, 'lamp');
  registerTarget(groups.sled, 'sled');
  registerTarget(groups.sledGlow, 'sled');

  const bulbMats = groups.lightsObj ? collectEmissiveMaterials(THREE, groups.lightsObj) : [];
  const starMats = groups.star ? collectEmissiveMaterials(THREE, groups.star) : [];
  const cabinMats = groups.cabinGlow ? collectEmissiveMaterials(THREE, groups.cabinGlow) : [];
  const lampMats = groups.lampGlow ? collectEmissiveMaterials(THREE, groups.lampGlow) : [];
  const sledMats = groups.sledGlow ? collectEmissiveMaterials(THREE, groups.sledGlow) : [];

  function triggerSwing(obj, amp = 0.24, speed = 7.5, axis = 'z', bounceY = 0) {
    if (!obj) return;
    if (!obj.userData.baseRot) {
      obj.userData.baseRot = obj.rotation.clone();
      obj.userData.basePos = obj.position.clone();
    }
    swings.set(obj, { amp, phase: 0, speed, axis, bounceY });
  }

  function showBlessing() {
    giftText.textContent = BLESSINGS[blessingCursor % BLESSINGS.length];
    blessingCursor++;
    if (dialog && !dialog.open) dialog.showModal();
  }

  if (closeGift && dialog) {
    closeGift.addEventListener('click', () => {
      giftLidOpen = false;
      dialog.close();
    }, { signal });
    dialog.addEventListener('cancel', () => {
      giftLidOpen = false;
    }, { signal });
  }

  function worldCenter(obj) {
    const box = new THREE.Box3().setFromObject(obj);
    return box.getCenter(new THREE.Vector3());
  }

  function pickAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pickTargets, false);
    if (!hits.length) return null;
    const hit = hits[0];
    return {
      root: hit.object.userData.interactRoot,
      kind: hit.object.userData.interactKind,
      point: hit.point
    };
  }

  function handleInteraction(hit) {
    const { root, kind, point } = hit;
    if (hint) hint.style.opacity = '0.68';

    if (kind === 'bell') {
      triggerSwing(root, 0.34, 9.5, 'z', 0);
      sparkles.burst(point, 18, [0xffdd78, 0xfff5d4]);
      void playBell();
      onToast?.('叮当～ 圣诞铃响');
    } else if (kind === 'stocking') {
      triggerSwing(root, 0.28, 7.2, 'z', 0);
      sparkles.burst(worldCenter(root).add(new THREE.Vector3(0, 0.12, 0)), 32, [0xffe08a, 0xffc6c6, 0xffffff]);
      void playStockingSparkle();
      onToast?.('圣诞袜撒下金色星尘');
    } else if (kind === 'gift') {
      if (groups.giftLid && (root === groups.gift01 || root === groups.giftLid)) {
        giftLidOpen = true;
      }
      triggerSwing(root === groups.giftLid ? groups.gift01 : root, 0.1, 8.5, 'z', 0.12);
      sparkles.burst(worldCenter(root).add(new THREE.Vector3(0, 0.18, 0)), 44, [0xffe08a, 0xff9f8c, 0x9effc7, 0xffffff]);
      void playGiftChord();
      showBlessing();
    } else if (kind === 'lights') {
      lightModeIndex = (lightModeIndex + 1) % LIGHT_MODES.length;
      sparkles.burst(point, 22, [0xffe494, 0xffb37a, 0x9cdfff]);
      void playStockingSparkle();
      onToast?.(LIGHT_MODES[lightModeIndex].name);
    } else if (kind === 'cabin') {
      cabinBoost = cabinBoost > 1.2 ? 1.0 : 1.75;
      void playBell();
      sparkles.burst(point, 20, [0xffd27a, 0xfff1c9]);
      onToast?.(cabinBoost > 1.2 ? '小木屋暖灯：明亮' : '小木屋暖灯：柔和');
    } else if (kind === 'snowman') {
      triggerSwing(root, 0.16, 8.2, 'z', 0.14);
      sparkles.burst(worldCenter(root).add(new THREE.Vector3(0, 0.45, 0)), 26, [0xeaf5ff, 0xffe4a8]);
      void playStockingSparkle();
      onToast?.('雪人向你挥手啦');
    } else if (kind === 'lamp' || kind === 'sled') {
      lampBoost = lampBoost > 1.2 ? 1.0 : 1.85;
      void playStockingSparkle();
      sparkles.burst(point, 18, [0xffcb6e, 0xfff1cc]);
      onToast?.(lampBoost > 1.2 ? '庭院灯火：温暖加亮' : '庭院灯火：柔暖');
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    downPos = e.isPrimary && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
    if (!audioBooted) {
      audioBooted = true;
      void startMusicIfAllowed();
    }
  }, { signal });

  canvas.addEventListener('pointermove', (e) => {
    if (downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) >= 8) downPos = null;
    if (e.buttons || e.pointerType === 'touch') return;
    const hit = pickAt(e.clientX, e.clientY);
    canvas.classList.toggle('is-pickable', Boolean(hit));
  }, { signal });

  canvas.addEventListener('pointercancel', () => { downPos = null; }, { signal });

  canvas.addEventListener('pointerup', (e) => {
    if (downPos?.id !== e.pointerId) return;
    const dx = e.clientX - downPos.x;
    const dy = e.clientY - downPos.y;
    downPos = null;
    if (Math.hypot(dx, dy) >= 8) return; // drag, not click
    const hit = pickAt(e.clientX, e.clientY);
    if (hit) handleInteraction(hit);
  }, { signal });

  function update(dt) {
    time += dt;
    sparkles.update(dt);

    // Swing & bounce animations
    for (const [obj, s] of swings.entries()) {
      s.phase += dt * s.speed;
      const decay = Math.exp(-s.phase * 0.28);
      if (decay < 0.015) {
        obj.rotation.copy(obj.userData.baseRot);
        obj.position.copy(obj.userData.basePos);
        swings.delete(obj);
        continue;
      }
      const wave = Math.sin(s.phase) * decay;
      obj.rotation[s.axis] = obj.userData.baseRot[s.axis] + wave * s.amp;
      if (s.bounceY > 0) {
        obj.position.y = obj.userData.basePos.y + Math.abs(wave) * s.bounceY;
      }
    }

    // Main gift box lid open/close hinge animation
    if (groups.giftLid) {
      const targetAngle = giftLidOpen ? -1.45 : 0;
      giftLidAngle += (targetAngle - giftLidAngle) * Math.min(1, dt * 6.5);
      if (!groups.giftLid.userData.baseLidRot) {
        groups.giftLid.userData.baseLidRot = groups.giftLid.rotation.clone();
      }
      groups.giftLid.rotation.x = groups.giftLid.userData.baseLidRot.x + giftLidAngle;
    }

    // Light pulse modes
    const mode = LIGHT_MODES[lightModeIndex].mode;
    bulbMats.forEach((entry, idx) => {
      let factor = 1.0;
      if (mode === 'breathe') factor = 0.85 + 0.45 * Math.sin(time * 2.1 + idx * 1.4);
      else if (mode === 'sparkle') factor = 0.55 + 0.95 * (0.5 + 0.5 * Math.sin(time * 7.5 + idx * 2.7));
      else factor = 1.15;
      entry.mat.emissiveIntensity = entry.base * factor;
    });
    for (const entry of starMats) {
      entry.mat.emissiveIntensity = entry.base * (0.9 + 0.25 * Math.sin(time * 1.8));
    }
    for (const entry of cabinMats) {
      entry.mat.emissiveIntensity = entry.base * cabinBoost * (0.96 + 0.04 * Math.sin(time * 3.3));
    }
    for (const entry of lampMats) {
      entry.mat.emissiveIntensity = entry.base * lampBoost * (0.92 + 0.08 * Math.sin(time * 6.1));
    }
    for (const entry of sledMats) {
      entry.mat.emissiveIntensity = entry.base * lampBoost * (0.9 + 0.1 * Math.sin(time * 5.2));
    }
    if (lights.cabin) lights.cabin.intensity = 4.8 * cabinBoost;
    if (lights.lamp) lights.lamp.intensity = 4.2 * lampBoost;
    if (lights.sled) lights.sled.intensity = 1.6 * lampBoost;
  }

  return { update };
}
