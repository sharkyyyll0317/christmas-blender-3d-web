const messages = {
  dependency: '无法加载 Three.js。请检查网络连接后重新加载。',
  model: '无法加载或解码 3D 模型。请检查模型文件和本地 Draco 解码器，然后重新加载。',
  webgl: '无法启动 WebGL 2。请检查浏览器的硬件加速设置。',
  lost: 'WebGL 上下文已断开。请重新加载页面。',
  render: '场景加载遇到问题。请重新加载页面。'
};

async function withTimeout(load, milliseconds) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Load timed out')), milliseconds);
  });
  try {
    return await Promise.race([load(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function startPreview(loadDependencies, prepareScene) {
  const canvas = document.querySelector('#scene');
  const stage = canvas.parentElement;
  const loading = document.querySelector('#loading');
  const fallback = document.querySelector('#fallback');
  const controls = document.querySelector('.scene-controls');
  const lifecycle = new AbortController();
  const { signal } = lifecycle;
  let renderer;
  let observer;
  let preview;
  let lastFrame = performance.now();

  function stop() {
    if (signal.aborted) return;
    lifecycle.abort();
    observer?.disconnect();
    renderer?.setAnimationLoop(null);
    preview?.dispose();
    renderer?.dispose();
  }

  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) stop();
  }, { signal });

  function showError(reason) {
    if (signal.aborted) return;
    controls.hidden = true;
    document.querySelector('#swipe-hint').hidden = true;
    document.querySelector('#mode-toast').hidden = true;
    document.querySelector('#gift-card[open]')?.close();
    canvas.hidden = true;
    loading.hidden = true;
    document.querySelector('#fallback-detail').textContent = messages[reason];
    fallback.hidden = false;
    document.querySelector('#fallback-title').focus();
    stop();
  }

  let dependencies;
  try {
    dependencies = await withTimeout(loadDependencies, 12000);
    if (signal.aborted) return;
  } catch {
    showError('dependency');
    return;
  }

  const [THREE] = dependencies;
  canvas.addEventListener('webglcontextlost', () => showError('lost'), { once: true, signal });
  try {
    const context = canvas.getContext('webgl2', { alpha: false, antialias: true });
    if (!context) {
      showError('webgl');
      return;
    }
    renderer = new THREE.WebGLRenderer({ canvas, context, alpha: false });
  } catch {
    showError('webgl');
    return;
  }

  function render(now) {
    if (signal.aborted) return;
    try {
      const delta = Math.max(0, Math.min(0.05, (now - lastFrame) / 1000));
      lastFrame = now;
      preview.render(delta);
    } catch {
      showError('render');
    }
  }

  function resize() {
    if (signal.aborted) return;
    try {
      const { clientWidth: width, clientHeight: height } = stage;
      if (!width || !height) return;
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      preview.resize(width, height, pixelRatio);
      render(performance.now());
    } catch {
      showError('render');
    }
  }

  try {
    preview = prepareScene({ canvas, renderer, dependencies, signal });
  } catch {
    showError('render');
    return;
  }

  try {
    await withTimeout(() => preview.ready, 60000);
  } catch {
    showError('model');
    return;
  }
  if (signal.aborted) return;

  try {
    controls.hidden = false;
    resize();
    if (signal.aborted) return;
    observer = new ResizeObserver(resize);
    observer.observe(stage);
    renderer.setAnimationLoop(render);
    loading.hidden = true;
    document.querySelector('#swipe-hint').hidden = false;
  } catch {
    showError('render');
  }
}
