import { bindMuteButton, playStockingSparkle } from './audio.js';
import { buildAtmosphere } from './atmosphere.js';
import { startPreview } from './fallback.js';
import { bindSceneInteractions } from './interactions.js';

const GLB_URL = './assets/christmas_scene_web.glb';
const DRACO_DECODER_PATH = './vendor/three/examples/jsm/libs/draco/gltf/';

function loadDependencies() {
  return Promise.all([
    import('three'),
    import('three/addons/controls/OrbitControls.js'),
    import('three/addons/environments/RoomEnvironment.js'),
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/loaders/DRACOLoader.js'),
    import('three/addons/postprocessing/EffectComposer.js'),
    import('three/addons/postprocessing/RenderPass.js'),
    import('three/addons/postprocessing/UnrealBloomPass.js'),
    import('three/addons/postprocessing/OutputPass.js')
  ]);
}

function setLoadingProgress(percent, text) {
  const bar = document.querySelector('#loading-bar');
  const label = document.querySelector('#loading-text');
  if (bar) bar.style.width = `${Math.max(6, Math.min(100, percent))}%`;
  if (label && text) label.textContent = text;
}

async function loadGlb(THREE, GLTFLoader, DRACOLoader, signal) {
  const manager = new THREE.LoadingManager();
  const draco = new DRACOLoader(manager).setDecoderPath(DRACO_DECODER_PATH);
  const loader = new GLTFLoader(manager).setDRACOLoader(draco);
  function cancel() {
    manager.abort();
    draco.dispose();
  }

  signal.addEventListener('abort', cancel, { once: true });
  try {
    return await loader.loadAsync(GLB_URL, (event) => {
      if (signal.aborted || !event.lengthComputable || !event.total) return;
      const fraction = event.loaded / event.total;
      const label = fraction >= 1 ? '正在解码 3D 模型…' : `正在加载 3D 场景… ${Math.round(fraction * 100)}%`;
      setLoadingProgress(10 + fraction * 82, label);
    });
  } finally {
    signal.removeEventListener('abort', cancel);
    draco.dispose();
  }
}

function keepReflectedLightBelowBloom(scene) {
  const surfaces = new Set();
  scene.traverse((obj) => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (m && m.isMeshStandardMaterial && m.emissive && m.emissive.getHex() === 0 && (m.emissiveIntensity || 0) === 0) {
        surfaces.add(m);
      }
    }
  });
  for (const m of surfaces) {
    // Slightly restrain ultra-bright albedo snow under HDR bloom
    if (m.name && m.name.toLowerCase().includes('snow')) {
      m.color.multiplyScalar(0.76);
      m.roughness = Math.max(m.roughness, 0.88);
    }
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', [
        'float peak = max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b);',
        'outgoingLight *= 0.72 / max(0.72, peak);',
        '#include <opaque_fragment>'
      ].join('\n'));
    };
    m.needsUpdate = true;
  }
}

function createToastController(signal) {
  const toast = document.querySelector('#mode-toast');
  let timer;
  function show(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => {
      toast.hidden = true;
    }, 2000);
  }
  signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  return show;
}

function indexInteractiveGroups(root) {
  const groups = {
    bells: [],
    stockings: [],
    gifts: [],
    gift01: null,
    giftLid: null,
    heroTree: null,
    star: null,
    lightsObj: null,
    ornaments: null,
    cabin: null,
    cabinGlow: null,
    snowman: null,
    lamp: null,
    lampGlow: null,
    sled: null,
    sledGlow: null
  };

  root.children.forEach((child) => {
    const n = child.name;
    if (n.startsWith('INT_Bell_')) groups.bells.push(child);
    else if (n.startsWith('INT_Stocking_')) groups.stockings.push(child);
    else if (n === 'INT_Gift_01_Lid') groups.giftLid = child;
    else if (n.startsWith('INT_Gift_')) {
      groups.gifts.push(child);
      if (n === 'INT_Gift_01') groups.gift01 = child;
    } else if (n === 'INT_Hero_Tree') groups.heroTree = child;
    else if (n === 'INT_Star') groups.star = child;
    else if (n === 'INT_Lights') groups.lightsObj = child;
    else if (n === 'INT_Ornaments_Static') groups.ornaments = child;
    else if (n === 'INT_Cabin') groups.cabin = child;
    else if (n === 'INT_Cabin_Glow') groups.cabinGlow = child;
    else if (n === 'INT_Snowman') groups.snowman = child;
    else if (n === 'INT_Lamp') groups.lamp = child;
    else if (n === 'INT_Lamp_Glow') groups.lampGlow = child;
    else if (n === 'INT_Sled') groups.sled = child;
    else if (n === 'INT_Sled_Glow') groups.sledGlow = child;
  });

  return groups;
}

function boxCenter(THREE, obj) {
  if (!obj) return new THREE.Vector3(0, 1, 0);
  return new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3());
}

function boxTop(THREE, obj) {
  if (!obj) return new THREE.Vector3(0, 2, 0);
  const b = new THREE.Box3().setFromObject(obj);
  const c = b.getCenter(new THREE.Vector3());
  return new THREE.Vector3(c.x, b.max.y, c.z);
}

function prepareScene({ canvas, renderer, dependencies, signal }) {
  const [
    THREE,
    { OrbitControls },
    { RoomEnvironment },
    { GLTFLoader },
    { DRACOLoader },
    { EffectComposer },
    { RenderPass },
    { UnrealBloomPass },
    { OutputPass }
  ] = dependencies;

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envRT = pmrem.fromScene(room, 0.045);
  room.dispose();
  pmrem.dispose();
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.22;

  const camera = new THREE.PerspectiveCamera(40, 1, 0.12, 120);
  scene.add(camera);
  const atmosphere = buildAtmosphere(THREE, scene, camera);

  // Cozy winter twilight lighting (crisp moonlit snow, vivid tree, warm glowing windows)
  scene.add(new THREE.HemisphereLight(0x74a3de, 0x1c2840, 0.44));

  const moon = new THREE.DirectionalLight(0xc2daff, 0.84);
  moon.position.set(6.5, 11.5, 7.5);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 36 });
  moon.shadow.bias = -0.00035;
  moon.shadow.normalBias = 0.03;
  scene.add(moon);

  const rim = new THREE.DirectionalLight(0x5b95e8, 0.36);
  rim.position.set(-9, 6, -10);
  scene.add(rim);

  const warmTreeFill = new THREE.PointLight(0xffc980, 2.2, 6.8, 2.0);
  warmTreeFill.position.set(0.3, 1.65, 2.8);
  scene.add(warmTreeFill);

  const lampPoint = new THREE.PointLight(0xffbc68, 4.2, 8.5, 1.9);
  const cabinPoint = new THREE.PointLight(0xffb562, 4.8, 11.0, 1.8);
  const sledPoint = new THREE.PointLight(0xffbe6b, 1.6, 4.2, 2.0);
  scene.add(lampPoint, cabinPoint, sledPoint);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.enablePan = false;
  controls.minDistance = 2.6;
  controls.maxDistance = 19.5;
  controls.minPolarAngle = 0.36;
  controls.maxPolarAngle = Math.PI / 2 - 0.05;

  // Two smooth camera presets
  const presets = {
    wide: { pos: new THREE.Vector3(2.8, 2.55, 7.9), target: new THREE.Vector3(-1.15, 1.38, -1.2) },
    closeup: { pos: new THREE.Vector3(0.45, 1.68, 4.55), target: new THREE.Vector3(-0.05, 1.25, 0.0) }
  };
  let activePreset = 'wide';
  let transition = null;

  camera.position.copy(presets.wide.pos);
  controls.target.copy(presets.wide.target);
  controls.update();

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.28, 0.36, 1.28);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const showToast = createToastController(signal);

  let interactionApi = null;
  let portrait = false;
  const portraitViews = {
    wide: { pos: new THREE.Vector3(7.55, 3.9, 12.50), target: new THREE.Vector3(-0.15, 1.56, -0.23) },
    closeup: { pos: new THREE.Vector3(0.65, 1.9, 6.75), target: new THREE.Vector3(0, 1.36, 0) }
  };

  function currentView() {
    return (portrait ? portraitViews : presets)[activePreset];
  }

  // Async load GLB after WebGL & composer are live
  setLoadingProgress(10, '正在连接 Blender 圣诞庭院模型…');
  const ready = loadGlb(THREE, GLTFLoader, DRACOLoader, signal)
    .then((gltf) => {
      if (signal.aborted) return;
      const gltfRoot = gltf.scene;
      gltfRoot.traverse((obj) => {
        if (!obj.isMesh) return;
        const isGround = obj.name === 'ENV_Static';
        obj.castShadow = !isGround;
        obj.receiveShadow = true;
      });
      scene.add(gltfRoot);
      keepReflectedLightBelowBloom(scene);

      const groups = indexInteractiveGroups(gltfRoot);
      if (!groups.heroTree || !groups.cabin) throw new Error('Incomplete courtyard model');

      // Anchor practical lights & camera presets precisely to loaded geometry
      if (groups.lampGlow) lampPoint.position.copy(boxCenter(THREE, groups.lampGlow));
      else if (groups.lamp) lampPoint.position.copy(boxTop(THREE, groups.lamp)).add(new THREE.Vector3(0, -0.35, 0));

      if (groups.cabinGlow) cabinPoint.position.copy(boxCenter(THREE, groups.cabinGlow)).add(new THREE.Vector3(0.4, 0, 1.4));
      else if (groups.cabin) cabinPoint.position.copy(boxCenter(THREE, groups.cabin)).add(new THREE.Vector3(0, 0.5, 2.2));

      if (groups.sledGlow) sledPoint.position.copy(boxCenter(THREE, groups.sledGlow));

      const treeCenter = boxCenter(THREE, groups.heroTree);
      const cabinCenter = boxCenter(THREE, groups.cabin);
      const midTarget = new THREE.Vector3(
        THREE.MathUtils.lerp(treeCenter.x, cabinCenter.x, 0.24),
        Math.max(1.25, treeCenter.y - 0.02),
        THREE.MathUtils.lerp(treeCenter.z, cabinCenter.z, 0.22)
      );
      presets.wide.target.copy(midTarget);
      presets.wide.pos.set(midTarget.x + 2.8, midTarget.y + 1.5, midTarget.z + 10.6);
      presets.closeup.target.set(treeCenter.x, treeCenter.y - 0.08, treeCenter.z);
      presets.closeup.pos.set(treeCenter.x + 0.55, treeCenter.y + 0.35, treeCenter.z + 4.45);

      camera.position.copy(presets.wide.pos);
      controls.target.copy(presets.wide.target);
      controls.update();

      interactionApi = bindSceneInteractions({
        THREE,
        canvas,
        scene,
        camera,
        groups,
        lights: { cabin: cabinPoint, lamp: lampPoint, sled: sledPoint },
        onToast: showToast,
        signal
      });

      setLoadingProgress(100, '加载完成');
      showToast('已加载 Blender 圣诞庭院');
    });

  // UI controls
  const muteBtn = document.querySelector('#mute');
  if (muteBtn) bindMuteButton(muteBtn, signal);

  const resetBtn = document.querySelector('#reset-view');
  const toggleBtn = document.querySelector('#toggle-camera');
  const wishBtn = document.querySelector('#wish-sky');

  if (wishBtn) {
    wishBtn.addEventListener('click', () => {
      atmosphere.triggerMeteor();
      atmosphere.triggerSanta();
      void playStockingSparkle();
      showToast('流星划过夜空 · 圣诞老人来啦！');
    }, { signal });
  }

  function goToPreset(name) {
    activePreset = name;
    const p = currentView();
    transition = {
      fromPos: camera.position.clone(),
      fromTarget: controls.target.clone(),
      toPos: p.pos.clone(),
      toTarget: p.target.clone(),
      progress: 0
    };
    if (toggleBtn) toggleBtn.dataset.active = String(name === 'closeup');
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      goToPreset('wide');
      showToast('已重置视角');
    }, { signal });
  }
  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      const next = activePreset === 'wide' ? 'closeup' : 'wide';
      goToPreset(next);
      showToast(next === 'closeup' ? '视角：圣诞树近景' : '视角：庭院全景');
    }, { signal });
  }

  function cancelTransition() {
    transition = null;
  }
  controls.addEventListener('start', cancelTransition);

  function resize(width, height, pixelRatio) {
    camera.aspect = width / height;
    const narrow = camera.aspect < 0.85;
    if (portrait !== narrow) {
      portrait = narrow;
      cancelTransition();
      const view = currentView();
      camera.position.copy(view.pos);
      controls.target.copy(view.target);
      controls.update();
    }
    camera.updateProjectionMatrix();
    atmosphere.pixelScale.value = height * pixelRatio * 0.55;
    const buttons = document.querySelector('.scene-controls').getBoundingClientRect();
    atmosphere.resizeTitle(camera, height, buttons.bottom);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);
  }

  function render(delta) {
    atmosphere.update(delta);
    if (transition) {
      transition.progress = Math.min(1, transition.progress + delta * 1.9);
      const t = 1 - (1 - transition.progress) ** 3;
      camera.position.lerpVectors(transition.fromPos, transition.toPos, t);
      controls.target.lerpVectors(transition.fromTarget, transition.toTarget, t);
      if (transition.progress >= 1) transition = null;
    }
    controls.update();
    if (interactionApi) interactionApi.update(delta);
    composer.render();
  }

  function dispose() {
    controls.removeEventListener('start', cancelTransition);
    controls.dispose();
    for (const pass of composer.passes) pass.dispose();
    composer.dispose();
    envRT.dispose();
    const resources = new Set([scene.background]);
    scene.traverse((obj) => {
      if (obj.geometry) resources.add(obj.geometry);
      if (obj.shadow) resources.add(obj.shadow);
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const material of materials) {
        if (!material) continue;
        resources.add(material);
        if (material.map) resources.add(material.map);
      }
    });
    for (const resource of resources) resource?.dispose?.();
  }

  return { ready, resize, render, dispose };
}

await startPreview(loadDependencies, prepareScene);
