/* =========================================================================
   NOËL · 星愿圣诞树
   Single-page app. Everything in this file is inlined into index.html by
   build.py — no frontend build step is required at runtime.

   Camera frames are processed locally by MediaPipe. Only explicit photo /
   music uploads, tree configuration, and blessings reach the Python API.
   ========================================================================= */

const THREE_SOURCES = [
  'https://registry.npmmirror.com/three/0.180.0/files/build/three.module.js',
  'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js',
  'https://unpkg.com/three@0.180.0/build/three.module.js',
  '/assets/three.module.js',
];

const MP_SOURCES = [
  {
    module: 'https://registry.npmmirror.com/@mediapipe/tasks-vision/0.10.35/files/vision_bundle.mjs',
    wasm: 'https://registry.npmmirror.com/@mediapipe/tasks-vision/0.10.35/files/wasm',
  },
  {
    module: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/vision_bundle.mjs',
    wasm: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm',
  },
  {
    module: '/assets/vision_bundle.mjs',
    wasm: '/assets/mediapipe/wasm',
  },
];

const MODEL_SOURCES = [
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
  '/assets/hand_landmarker.task',
];

const DEFAULT_TREE = {
  theme: 'emerald',
  ornamentStyle: 'classic',
  topper: 'star',
  glow: 0.76,
  snow: 0.55,
  fireworkStyle: 'rainbow',
  tagline: '愿你所求皆如愿，所行化坦途',
  ornaments: [],
};

const THEMES = {
  emerald: {
    label: '翡翠夜', short: '翡翠', css: '#59e6a5', accent: '#ffd479',
    baubles: ['#d9414f', '#ffd479', '#f8efe0', '#4de0a1', '#e9a23b'],
    rim: 0x37f0a7, warm: 0xffa25e, cone: 0x2dff9c,
  },
  crimson: {
    label: '绯红颂', short: '绯红', css: '#ff6577', accent: '#ffc0a1',
    baubles: ['#e53748', '#ffb347', '#fff0dc', '#ff7a8b', '#b6182e'],
    rim: 0xff5b6e, warm: 0xffa663, cone: 0xff8a5c,
  },
  aurora: {
    label: '极光', short: '极光', css: '#6fdcff', accent: '#bff3ff',
    baubles: ['#79e4ff', '#b49bff', '#eaffff', '#3f8cff', '#ffd479'],
    rim: 0x55c8ff, warm: 0x8b7bff, cone: 0x4ee7d4,
  },
  champagne: {
    label: '香槟金', short: '香槟', css: '#ffdc96', accent: '#fff0c6',
    baubles: ['#ffe0a1', '#c98f43', '#fff9ea', '#ffb75e', '#a86b32'],
    rim: 0xffd07b, warm: 0xffb15c, cone: 0xd7ff9c,
  },
  candy: {
    label: '糖果梦', short: '糖果', css: '#ffa9cf', accent: '#d8fff0',
    baubles: ['#ff6e9c', '#8dffd8', '#fff2f6', '#ffce5c', '#b884ff'],
    rim: 0xff8fbd, warm: 0x7cffd9, cone: 0x7dffc9,
  },
};

const ORNAMENT_STYLES = {
  classic: { label: '经典红金', glyph: '●' },
  candy: { label: '缤纷糖果', glyph: '✿' },
  ice: { label: '冰晶银蓝', glyph: '❄' },
  starlight: { label: '星河金箔', glyph: '✦' },
};

const TOPPERS = {
  star: { label: '伯利恒之星', glyph: '★' },
  snowflake: { label: '冰晶雪花', glyph: '❄' },
  comet: { label: '流星彗尾', glyph: '☄' },
};

const FIREWORK_STYLES = {
  gold: { label: '金红', colors: ['#ffd479', '#ffb347', '#fff0c2', '#ff8a3d', '#ffffff'] },
  rainbow: { label: '彩虹', colors: ['#ff5c7a', '#ffd479', '#68ffb0', '#64c8ff', '#c58bff', '#ffffff'] },
  ice: { label: '冰蓝', colors: ['#b9e7ff', '#ffffff', '#7ed8ff', '#b49bff', '#6fdcff'] },
  candy: { label: '糖果', colors: ['#ff9cc2', '#ff5c7a', '#8dffd8', '#ffd479', '#ffffff'] },
  aurora: { label: '极光', colors: ['#67f5b3', '#6fdcff', '#b49bff', '#ffd479', '#d8fff0'] },
};
const STAR_PALETTE = ['#fff8dd', '#ffd479', '#ffffff', '#ffb347', '#fff0c2'];

const BASE_Y = -3.05;
const TREE_H = 7.75;
const TREE_R = 2.62;

let THREE = null;
const BOOT_LOG = [];
window.__NOEL_BOOT_LOG = BOOT_LOG;

// ---------------------------------------------------------------------------
// tiny helpers
// ---------------------------------------------------------------------------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const nowMs = () => performance.now();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function timeoutAfter(ms, label = 'timeout') {
  return new Promise((_, reject) => setTimeout(() => reject(new Error(label)), ms));
}
const isMobile = matchMedia('(max-width: 900px)').matches;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function avatarStyle(name) {
  const hue = hashString(name || 'noel') % 360;
  const hue2 = (hue + 58) % 360;
  return `linear-gradient(145deg, hsl(${hue} 48% 30%), hsl(${hue2} 62% 58%))`;
}

function initials(name) {
  const text = String(name || 'N').trim();
  if (!text) return 'N';
  const chars = [...text];
  return chars.slice(0, 2).join('').toUpperCase();
}

function formatTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) {
    return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });
}

function formatYear(iso) {
  const date = new Date(iso || Date.now());
  return Number.isNaN(date.getTime()) ? '2026' : String(date.getFullYear());
}

function formatBytes(size) {
  const value = Number(size) || 0;
  if (value >= 1024 * 1024 * 1024) return `${(value / (1024 ** 3)).toFixed(1)} GB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function setVar(name, value) {
  document.documentElement.style.setProperty(name, value);
}

function svgIcon(name) {
  const paths = {
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    play: '<path d="M8 5l11 7-11 7V5z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    camera: '<path d="M4 8.5h3l1.5-2h7L17 8.5h3v10H4z"/><circle cx="12" cy="13" r="3.2"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M5 15v4h14v-4"/>',
    trash: '<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/>',
    star: '<path d="M12 2.7l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.3l6.2-.9L12 2.7z"/>',
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">${paths[name] || ''}</svg>`;
}

function showToast(message, ms = 2800) {
  const host = $('#toastHost');
  if (!host) return;
  const node = document.createElement('div');
  node.className = 'toast';
  node.textContent = message;
  host.appendChild(node);
  while (host.children.length > 3) host.firstElementChild.remove();
  setTimeout(() => {
    node.classList.add('out');
    setTimeout(() => node.remove(), 320);
  }, ms);
}

function setLoader(progress, detail) {
  const bar = $('#loaderBar');
  const text = $('#loaderDetail');
  if (bar) bar.style.width = `${clamp(progress, 0, 100)}%`;
  if (text && detail) text.textContent = detail;
}

function hideLoader() {
  const loader = $('#loader');
  if (!loader) return;
  loader.classList.add('done');
  setTimeout(() => { loader.style.display = 'none'; }, 900);
}

function fatal(message) {
  const node = $('#fatal');
  if (node) {
    if (message) $('#fatalText').textContent = message;
    node.classList.add('show');
  }
  hideLoader();
}

// ---------------------------------------------------------------------------
// global state
// ---------------------------------------------------------------------------
const state = {
  me: null,
  meData: null,
  profile: null,
  routeUser: null,
  isOwner: false,
  isLoggedIn: false,
  tree: { ...DEFAULT_TREE, ornaments: [] },
  photos: [],
  selectedPhoto: null,
  storage: { used: 0, limit: 120 * 1024 * 1024 },
  ownerCollapsed: null,
  ownerCollapsedTouched: false,
  music: null,
  blessings: [],
  audio: null,
  audioCtx: null,
  analyser: null,
  freqData: null,
  audioReady: false,
  saving: false,
  saveTimer: null,
  saveDirty: false,
  pendingBless: false,
  lastPlaza: null,
  camera: {
    active: false,
    loading: false,
    ready: false,
    stream: null,
    landmarker: null,
    lastVideoTime: -1,
    lastDetect: 0,
    error: '',
    mpSource: null,
  },
  hand: {
    visible: false,
    landmarks: [],
    smooth: [],
    rawGesture: 'none',
    gesture: 'none',
    candidate: 'none',
    candidateCount: 0,
    cursor: { x: innerWidth * 0.5, y: innerHeight * 0.5 },
    target: { x: innerWidth * 0.5, y: innerHeight * 0.5 },
    hoverEl: null,
    pinching: false,
    pinchLatch: false,
    lastWave: 0,
    waveHistory: [],
    waveUntil: 0,
    navigationHoldUntil: 0,
    motion: { x: '', y: '', xAt: 0, yAt: 0 },
    velocity: { x: 0, y: 0 },
    lastPalm: null,
    roll: 0,
    rollBase: 0,
    rollSamples: [],
    rollReady: false,
    starHold: 0,
    starNear: false,
    lastUiCheck: 0,
    handedness: '',
    sensitivity: (() => {
      try {
        const value = localStorage.getItem('noel:gesture-sensitivity');
        return ['stable', 'standard', 'sensitive'].includes(value) ? value : 'standard';
      } catch {
        return 'standard';
      }
    })(),
  },
  sceneReady: false,
  starLit: false,
  starAimUntil: 0,
  snowStorm: false,
  pointerMoved: 0,
  lastFatal: 0,
};

const sceneState = {
  scene: null,
  camera: null,
  renderer: null,
  clock: null,
  treeGroup: null,
  particleSystem: null,
  particleUniforms: null,
  treeCollider: null,
  coneGlow: null,
  trunk: null,
  garlandGroup: null,
  baubleGroup: null,
  photoGroup: null,
  customBaubleGroup: null,
  wishGroup: null,
  wishSprites: [],
  starGroup: null,
  starMesh: null,
  starLight: null,
  starHalo: null,
  starFlare: null,
  snow: null,
  snowMaterial: null,
  bgStars: null,
  ground: null,
  groundGlow: null,
  gifts: null,
  hemi: null,
  key: null,
  rim: null,
  warm: null,
  orbit: {
    userTheta: 0.18,
    userPhi: 1.36,
    userZoomed: false,
    userRadius: isMobile ? 17.8 : 14.6,
    theta: 0.18,
    phi: 1.36,
    radius: isMobile ? 17.8 : 14.6,
    handYaw: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    moved: 0,
  },
  mix: 0,
  mixTarget: 0,
  scale: 1,
  scaleTarget: 1,
  energy: 0,
  smoothEnergy: 0,
  starPower: 0,
  starLit: false,
  snowLevel: 0,
  explosion: null,
  explosions: [],
  shockwave: null,
  time: 0,
  textureCache: new Map(),
  slowFrame: 0,
  handYawTarget: 0,
  handScaleTarget: 1,
  timeSinceHand: 99,
  starScreen: { x: 0, y: 0, visible: false },
  glowTex: null,
  snowTex: null,
  flareTex: null,
  lastPointer: { x: 0, y: 0 },
  dragged: false,
  ignorePointer: false,
  theme: THEMES.emerald,
};

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------
async function api(path, options = {}) {
  const opts = {
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...(options.headers || {}) },
    ...options,
  };
  if (opts.body && typeof opts.body !== 'string') {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(opts.body);
  }
  let response;
  try {
    response = await fetch(path, opts);
  } catch (error) {
    throw new Error('网络连接失败，请检查服务是否还在运行');
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  if (!response.ok) {
    const error = new Error(data.error || `请求失败（${response.status}）`);
    error.status = response.status;
    error.code = data.code;
    throw error;
  }
  return data;
}

function parseRoute() {
  const match = location.pathname.match(/^\/u\/([a-zA-Z0-9_]{3,20})\/?$/);
  return match ? match[1].toLowerCase() : null;
}

// ---------------------------------------------------------------------------
// audio / music manager
// ---------------------------------------------------------------------------
function ensureAudioElement() {
  if (state.audio) return state.audio;
  const audio = document.createElement('audio');
  audio.id = 'noelAudio';
  audio.preload = 'metadata';
  audio.style.display = 'none';
  document.body.appendChild(audio);
  audio.addEventListener('timeupdate', updateAudioProgress);
  audio.addEventListener('loadedmetadata', updateAudioProgress);
  audio.addEventListener('ended', () => {
    const button = $('[data-music-action="play"]');
    if (button) button.innerHTML = svgIcon('play');
  });
  audio.addEventListener('play', () => {
    const button = $('[data-music-action="play"]');
    if (button) button.innerHTML = svgIcon('pause');
    ensureAudioGraph();
  });
  audio.addEventListener('pause', () => {
    const button = $('[data-music-action="play"]');
    if (button) button.innerHTML = svgIcon('play');
  });
  audio.addEventListener('error', () => {
    if (audio.getAttribute('src')) showToast('这段音乐没能加载，试试重新上传');
  });
  state.audio = audio;
  return audio;
}

function ensureAudioGraph() {
  if (!state.audio) return;
  try {
    if (!state.audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      state.audioCtx = new Ctx();
      const source = state.audioCtx.createMediaElementSource(state.audio);
      state.analyser = state.audioCtx.createAnalyser();
      state.analyser.fftSize = 128;
      state.analyser.smoothingTimeConstant = 0.82;
      state.freqData = new Uint8Array(state.analyser.frequencyBinCount);
      source.connect(state.analyser);
      state.analyser.connect(state.audioCtx.destination);
    }
    if (state.audioCtx.state === 'suspended') state.audioCtx.resume().catch(() => {});
  } catch {
    // Audio visualisation is optional; playback keeps working without it.
  }
}

function readAudioEnergy() {
  if (!state.analyser || !state.freqData || !state.audio || state.audio.paused) return 0;
  state.analyser.getByteFrequencyData(state.freqData);
  let sum = 0;
  for (let i = 0; i < state.freqData.length; i++) sum += state.freqData[i];
  return sum / (state.freqData.length * 255);
}

function updateAudioProgress() {
  const audio = state.audio;
  if (!audio) return;
  const seek = $('.seek > i');
  const current = $('#audioCurrent');
  const total = $('#audioTotal');
  const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
  if (seek) seek.style.width = `${duration ? (audio.currentTime / duration) * 100 : 0}%`;
  if (current) current.textContent = formatClock(audio.currentTime);
  if (total) total.textContent = duration ? formatClock(duration) : '--:--';
}

function formatClock(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
}

// ---------------------------------------------------------------------------
// modal helpers
// ---------------------------------------------------------------------------
function openDialog(id) {
  const dialog = typeof id === 'string' ? document.getElementById(id) : id;
  if (!dialog) return;
  dialog.classList.add('open');
  dialog.setAttribute('aria-hidden', 'false');
  dialog.scrollTop = 0;
}

function closeDialog(id) {
  const dialog = typeof id === 'string' ? document.getElementById(id) : id;
  if (!dialog) return;
  dialog.classList.remove('open');
  dialog.setAttribute('aria-hidden', 'true');
}

function closeAllDialogs() {
  $$('.modal.open').forEach((dialog) => closeDialog(dialog));
}

function isAnyDialogOpen() {
  return Boolean(document.querySelector('.modal.open'));
}

function dialogFromPoint(x, y) {
  for (const dialog of $$('.modal.open')) {
    const card = dialog.querySelector('.dialog-card') || dialog;
    const rect = card.getBoundingClientRect();
    if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return dialog;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Three.js boot
// ---------------------------------------------------------------------------
async function tryThreeSources() {
  for (const source of THREE_SOURCES) {
    const started = performance.now();
    try {
      const module = await Promise.race([
        import(source),
        timeoutAfter(source.startsWith('/') ? 20000 : 5000, 'Three.js CDN timeout'),
      ]);
      if (module?.WebGLRenderer) {
        BOOT_LOG.push({ source, ok: true, ms: Math.round(performance.now() - started) });
        return module;
      }
      BOOT_LOG.push({ source, ok: false, reason: 'no WebGLRenderer' });
    } catch (error) {
      BOOT_LOG.push({
        source,
        ok: false,
        ms: Math.round(performance.now() - started),
        reason: `${error?.name || 'Error'}: ${error?.message || error}`,
      });
      console.warn('[NOËL] Three.js source failed:', source, error);
    }
  }
  return null;
}

async function loadThree() {
  // Browsers can race module fetches against network-service startup on the
  // very first paint. One delayed retry turns a blank page into a tree.
  let module = await tryThreeSources();
  if (!module) {
    await sleep(900);
    module = await tryThreeSources();
  }
  return module;
}

function makeRadialTexture(size = 128, stops = [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,.48)'], [1, 'rgba(255,255,255,0)']]) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function makeFlareTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const center = size / 2;
  const radial = ctx.createRadialGradient(center, center, 0, center, center, center);
  radial.addColorStop(0, 'rgba(255,255,255,1)');
  radial.addColorStop(0.08, 'rgba(255,240,200,.95)');
  radial.addColorStop(0.25, 'rgba(255,205,115,.35)');
  radial.addColorStop(0.55, 'rgba(255,180,84,.07)');
  radial.addColorStop(1, 'rgba(255,180,84,0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const length = i % 2 ? size * 0.24 : size * 0.47;
    const grad = ctx.createLinearGradient(center, center, center + Math.cos(angle) * length, center + Math.sin(angle) * length);
    grad.addColorStop(0, 'rgba(255,255,255,.95)');
    grad.addColorStop(0.3, 'rgba(255,226,160,.35)');
    grad.addColorStop(1, 'rgba(255,200,100,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = i % 2 ? 1.2 : 2.4;
    ctx.beginPath();
    ctx.moveTo(center, center);
    ctx.lineTo(center + Math.cos(angle) * length, center + Math.sin(angle) * length);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function makeGroundTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(256, 256, 20, 256, 256, 250);
  gradient.addColorStop(0, 'rgba(20,95,63,.28)');
  gradient.addColorStop(0.38, 'rgba(12,56,38,.16)');
  gradient.addColorStop(0.7, 'rgba(4,16,10,.05)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 512);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function initScene() {
  setLoader(34, '点亮 3D 星河 · 建立场景');
  const canvas = $('#scene');
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isMobile,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isMobile ? 1.6 : 2));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = !isMobile;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x010302);
  scene.fog = new THREE.FogExp2(0x010302, 0.0155);

  const camera = new THREE.PerspectiveCamera(39, innerWidth / innerHeight, 0.1, 120);
  camera.position.set(0, 1.4, 14.6);

  sceneState.scene = scene;
  sceneState.camera = camera;
  sceneState.renderer = renderer;
  sceneState.clock = new THREE.Clock();

  sceneState.glowTex = makeRadialTexture();
  sceneState.snowTex = makeRadialTexture(64, [
    [0, 'rgba(255,255,255,1)'],
    [0.28, 'rgba(230,245,255,.7)'],
    [1, 'rgba(210,235,255,0)'],
  ]);
  sceneState.flareTex = makeFlareTexture();

  const hemi = new THREE.HemisphereLight(0x2c6b51, 0x030604, 0.86);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffe8cb, 2.3);
  key.position.set(5.5, 8.5, 6.5);
  key.castShadow = !isMobile;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 2;
  key.shadow.camera.far = 26;
  key.shadow.camera.left = -8;
  key.shadow.camera.right = 8;
  key.shadow.camera.top = 10;
  key.shadow.camera.bottom = -8;
  key.shadow.bias = -0.0003;
  scene.add(key);
  const rim = new THREE.PointLight(0x37f0a7, 42, 26, 2);
  rim.position.set(-6.5, 4.2, -4.5);
  scene.add(rim);
  const warm = new THREE.PointLight(0xffa25e, 34, 22, 2);
  warm.position.set(5.8, 1.2, 3.5);
  scene.add(warm);

  sceneState.hemi = hemi;
  sceneState.key = key;
  sceneState.rim = rim;
  sceneState.warm = warm;

  buildBackground();
  buildGround();
  buildParticleTree();
  buildTreeCore();
  buildOrnaments();
  buildStar();
  buildSnow();
  buildGifts();
  applyTheme(THEMES.emerald);
  buildWishes();

  sceneState.sceneReady = true;
  setLoader(66, '让雪落下 · 校准镜头');
  resizeScene();
  bindPointerControls();
  requestAnimationFrame(animateScene);
}

function buildBackground() {
  const scene = sceneState.scene;
  const count = isMobile ? 620 : 1180;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const radius = 30 + Math.random() * 36;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.cos(phi) * 0.78 + 4;
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    const roll = Math.random();
    if (roll < 0.12) color.setHSL(0.12, 0.8, 0.75);
    else if (roll < 0.28) color.setHSL(0.56, 0.6, 0.78);
    else color.setHSL(0.4, 0.15, 0.82 + Math.random() * 0.15);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 0.11,
    map: sceneState.glowTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const stars = new THREE.Points(geometry, material);
  stars.frustumCulled = false;
  scene.add(stars);
  sceneState.bgStars = stars;

  const spriteMaterial = (color, opacity, scale) => {
    const material = new THREE.SpriteMaterial({
      map: sceneState.glowTex,
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sprite = new THREE.Sprite(material);
    sprite.scale.setScalar(scale);
    return sprite;
  };
  const nebulaA = spriteMaterial(0x1d9b6b, 0.12, 20);
  nebulaA.position.set(-18, 9, -24);
  scene.add(nebulaA);
  const nebulaB = spriteMaterial(0xffb95c, 0.09, 16);
  nebulaB.position.set(16, 5, -25);
  scene.add(nebulaB);
  const nebulaC = spriteMaterial(0x3b7dba, 0.08, 26);
  nebulaC.position.set(2, -8, -30);
  scene.add(nebulaC);

  const moon = spriteMaterial(0xffefd0, 0.22, 7);
  moon.position.set(-11, 8.4, -18);
  scene.add(moon);
}

function buildGround() {
  const scene = sceneState.scene;
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(22, 96),
    new THREE.MeshStandardMaterial({
      color: 0x06110b,
      roughness: 0.68,
      metalness: 0.3,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -3.24;
  ground.receiveShadow = true;
  scene.add(ground);
  sceneState.ground = ground;

  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(32, 32),
    new THREE.MeshBasicMaterial({
      map: makeGroundTexture(),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = -3.2;
  scene.add(glow);
  sceneState.groundGlow = glow;

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: 0x49e6a0,
    transparent: true,
    opacity: 0.1,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(3.8, 3.84, 128), ringMaterial);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -3.21;
  scene.add(ring);

  if (!isMobile) {
    const snowGeo = new THREE.SphereGeometry(0.5, 8, 6);
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xa6c4b4, roughness: 0.8, metalness: 0.1 });
    for (let i = 0; i < 18; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 3.4 + Math.random() * 8;
      const mound = new THREE.Mesh(snowGeo, snowMat);
      mound.scale.set(0.9 + Math.random() * 1.8, 0.06 + Math.random() * 0.1, 0.9 + Math.random() * 1.8);
      mound.position.set(Math.cos(angle) * radius, -3.22, Math.sin(angle) * radius);
      mound.receiveShadow = true;
      scene.add(mound);
    }
  }
}

function buildParticleTree() {
  const scene = sceneState.scene;
  const group = new THREE.Group();
  group.name = 'tree';
  scene.add(group);
  sceneState.treeGroup = group;

  const count = isMobile ? 4300 : 8200;
  const positions = new Float32Array(count * 3);
  const scatters = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const seeds = new Float32Array(count);
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const tier = Math.floor(Math.random() * 27);
    const t = clamp((tier + Math.random() * 0.94) / 27, 0, 1);
    const y = BASE_Y + t * TREE_H;
    const tierRadius = TREE_R * Math.pow(1 - t, 0.96);
    const angle = Math.random() * Math.PI * 2;
    const branch = Math.pow(Math.random(), 0.58);
    const radius = tierRadius * (0.2 + branch * 0.85);
    const droop = (1 - branch) * 0.42 + Math.random() * 0.18;
    const px = Math.cos(angle) * radius + (Math.random() - 0.5) * 0.09;
    const py = y - droop + (Math.random() - 0.5) * 0.12;
    const pz = Math.sin(angle) * radius + (Math.random() - 0.5) * 0.09;
    positions[i * 3] = px;
    positions[i * 3 + 1] = py;
    positions[i * 3 + 2] = pz;

    const scatterRadius = 7 + Math.random() * 11;
    const scatterTheta = Math.random() * Math.PI * 2;
    const scatterPhi = Math.acos(2 * Math.random() - 1);
    scatters[i * 3] = scatterRadius * Math.sin(scatterPhi) * Math.cos(scatterTheta);
    scatters[i * 3 + 1] = 2.4 + scatterRadius * Math.cos(scatterPhi) * 0.72;
    scatters[i * 3 + 2] = scatterRadius * Math.sin(scatterPhi) * Math.sin(scatterTheta);

    const roll = Math.random();
    if (roll < 0.08) color.setHSL(0.115, 1, 0.64);
    else if (roll < 0.125) color.setHSL(0.982, 0.9, 0.63);
    else if (roll < 0.175) color.setHSL(0.53, 0.8, 0.79);
    else if (roll < 0.27 && branch > 0.72) color.setHSL(0.39, 0.25, 0.82);
    else color.setHSL(0.365 + Math.random() * 0.045, 0.55 + Math.random() * 0.35, 0.38 + Math.random() * 0.26);

    colors[i * 3] = color.r * 1.15;
    colors[i * 3 + 1] = color.g * 1.15;
    colors[i * 3 + 2] = color.b * 1.15;
    sizes[i] = 0.95 + Math.random() * 2.2;
    seeds[i] = Math.random();
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aScatter', new THREE.BufferAttribute(scatters, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

  const uniforms = {
    uTime: { value: 0 },
    uMix: { value: 0 },
    uPixelRatio: { value: Math.min(devicePixelRatio || 1, 2) },
    uGlow: { value: 0.76 },
    uEnergy: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      uniform float uTime;
      uniform float uMix;
      uniform float uPixelRatio;
      uniform float uGlow;
      uniform float uEnergy;
      attribute vec3 aScatter;
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aSeed;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float delay = aSeed * 0.43;
        float m = clamp((uMix * 1.45) - delay, 0.0, 1.0);
        m = smoothstep(0.0, 1.0, m);
        vec3 p = mix(position, aScatter, m);
        float drift = (0.35 + m * 1.3);
        p.x += sin(uTime * 0.23 + aSeed * 14.0) * 0.075 * drift;
        p.y += sin(uTime * 0.33 + aSeed * 23.0) * 0.085 * drift;
        p.z += cos(uTime * 0.27 + aSeed * 19.0) * 0.07 * drift;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aSize * uPixelRatio * (1.0 + uEnergy * 0.55) * (64.0 / max(1.0, -mv.z));
        gl_Position = projectionMatrix * mv;
        vColor = aColor;
        vAlpha = mix(0.62, 0.96, m) * (0.62 + uGlow * 0.48);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        float core = smoothstep(0.5, 0.0, d);
        float glow = pow(core, 2.2);
        float spark = smoothstep(0.48, 0.0, abs(uv.x)) * smoothstep(0.48, 0.0, abs(uv.y));
        gl_FragColor = vec4(vColor, (glow * 0.9 + spark * 0.1) * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  group.add(points);
  sceneState.particleSystem = points;
  sceneState.particleUniforms = uniforms;

  const coneGlow = new THREE.Mesh(
    new THREE.ConeGeometry(TREE_R * 0.88, TREE_H, 64, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x2dff9c,
      transparent: true,
      opacity: 0.032,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  coneGlow.position.y = BASE_Y + TREE_H / 2;
  group.add(coneGlow);
  sceneState.coneGlow = coneGlow;

  const wire = new THREE.Mesh(
    new THREE.ConeGeometry(TREE_R * 0.94, TREE_H * 0.99, 24, 4, true),
    new THREE.MeshBasicMaterial({
      color: 0x42e5a0,
      wireframe: true,
      transparent: true,
      opacity: 0.022,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  wire.position.y = BASE_Y + TREE_H / 2;
  group.add(wire);

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.3, 1.05, 10),
    new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 0.76, metalness: 0.2 }),
  );
  trunk.position.y = BASE_Y + 0.42;
  group.add(trunk);
  sceneState.trunk = trunk;

  const collider = new THREE.Mesh(
    new THREE.ConeGeometry(TREE_R * 1.02, TREE_H, 32),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  collider.position.y = BASE_Y + TREE_H / 2;
  group.add(collider);
  sceneState.treeCollider = collider;

  setLoader(55, '把松针变成 8,200 颗微光');
}

function buildTreeCore() {
  const group = new THREE.Group();
  sceneState.treeGroup.add(group);
  sceneState.garlandGroup = group;

  const points = [];
  const bulbs = [];
  const bulbColors = [];
  const color = new THREE.Color();
  const turns = 5.4;
  const steps = 260;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = BASE_Y + 0.22 + t * (TREE_H - 0.52);
    const r = TREE_R * Math.pow(1 - t, 0.92) + 0.055;
    const angle = t * Math.PI * 2 * turns;
    points.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    if (i % 4 === 0) {
      bulbs.push(points[points.length - 1].clone());
      color.setHSL(i % 8 === 0 ? 0.12 : 0.105, 1, i % 8 === 0 ? 0.66 : 0.55);
      bulbColors.push(color.r, color.g, color.b);
    }
  }
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
  const tube = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 300, 0.012, 4, false),
    new THREE.MeshBasicMaterial({
      color: 0xffcf76,
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  group.add(tube);
  sceneState.garlandTube = tube;

  const bulbGeo = new THREE.BufferGeometry();
  const bulbPositions = new Float32Array(bulbs.length * 3);
  bulbs.forEach((point, index) => {
    bulbPositions[index * 3] = point.x;
    bulbPositions[index * 3 + 1] = point.y;
    bulbPositions[index * 3 + 2] = point.z;
  });
  bulbGeo.setAttribute('position', new THREE.BufferAttribute(bulbPositions, 3));
  bulbGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(bulbColors), 3));
  const bulbMaterial = new THREE.PointsMaterial({
    size: 0.17,
    map: sceneState.glowTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const bulbPoints = new THREE.Points(bulbGeo, bulbMaterial);
  group.add(bulbPoints);
  sceneState.garlandBulbs = bulbPoints;
}

function positionOnTree(u, v, extra = 0) {
  const t = clamp(v, 0, 1);
  const radius = TREE_R * Math.pow(1 - t, 0.97) + extra;
  const angle = u * Math.PI * 2;
  return new THREE.Vector3(
    Math.cos(angle) * radius,
    BASE_Y + t * TREE_H,
    Math.sin(angle) * radius,
  );
}

function makeBauble(colorHex, scale = 1) {
  const group = new THREE.Group();
  const geo = sceneState.baubleGeo || (sceneState.baubleGeo = new THREE.SphereGeometry(0.16, 14, 10));
  const capGeo = sceneState.capGeo || (sceneState.capGeo = new THREE.CylinderGeometry(0.042, 0.05, 0.07, 8));
  const material = new THREE.MeshStandardMaterial({
    color: colorHex,
    metalness: 0.72,
    roughness: 0.19,
    emissive: new THREE.Color(colorHex).multiplyScalar(0.15),
    emissiveIntensity: 0.8,
  });
  const ball = new THREE.Mesh(geo, material);
  ball.castShadow = true;
  group.add(ball);
  const cap = new THREE.Mesh(capGeo, new THREE.MeshStandardMaterial({
    color: 0xffd479, metalness: 0.95, roughness: 0.18,
  }));
  cap.position.y = 0.17;
  group.add(cap);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: sceneState.glowTex,
    color: colorHex,
    transparent: true,
    opacity: 0.23,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  halo.scale.setScalar(0.58);
  group.add(halo);
  group.scale.setScalar(scale);
  return group;
}

function photoTexture(url) {
  if (!url) return null;
  if (sceneState.textureCache.has(url)) return sceneState.textureCache.get(url);
  const loader = new THREE.TextureLoader();
  const entry = { texture: null, loading: true, error: false };
  sceneState.textureCache.set(url, entry);
  loader.load(
    url,
    (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = sceneState.renderer?.capabilities.getMaxAnisotropy?.() || 4;
      entry.texture = texture;
      entry.loading = false;
      entry.callbacks?.forEach((cb) => cb(texture));
      entry.callbacks = [];
    },
    undefined,
    () => {
      entry.loading = false;
      entry.error = true;
    },
  );
  return entry;
}

function makePhotoFrame(item) {
  const group = new THREE.Group();
  const borderMat = new THREE.MeshBasicMaterial({
    color: 0xffcf79,
    transparent: true,
    opacity: 0.96,
    side: THREE.DoubleSide,
  });
  const border = new THREE.Mesh(new THREE.PlaneGeometry(0.93, 1.13), borderMat);
  group.add(border);
  const inner = new THREE.Mesh(new THREE.PlaneGeometry(0.77, 0.97), new THREE.MeshBasicMaterial({
    color: 0x0a1911, side: THREE.DoubleSide,
  }));
  inner.position.z = 0.006;
  group.add(inner);
  const entry = photoTexture(item.url);
  if (entry?.texture) {
    inner.material.map = entry.texture;
    inner.material.color.set(0xffffff);
    inner.material.needsUpdate = true;
  } else if (entry) {
    entry.callbacks = entry.callbacks || [];
    entry.callbacks.push((texture) => {
      inner.material.map = texture;
      inner.material.color.set(0xffffff);
      inner.material.needsUpdate = true;
    });
  }

  const stringMat = new THREE.LineBasicMaterial({
    color: 0xffd479, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending,
  });
  const stringGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0.56, 0),
    new THREE.Vector3(0, 0.94, 0),
  ]);
  group.add(new THREE.Line(stringGeo, stringMat));

  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: sceneState.glowTex,
    color: 0xffd479,
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  glow.scale.setScalar(1.9);
  glow.position.z = -0.04;
  group.add(glow);

  group.userData.kind = 'photo';
  group.userData.url = item.url;
  group.scale.setScalar((item.scale || 1) * 0.94);
  return group;
}

function buildOrnaments() {
  if (!sceneState.treeGroup) return;
  for (const key of ['baubleGroup', 'customBaubleGroup', 'photoGroup']) {
    const existing = sceneState[key];
    if (existing) sceneState.treeGroup.remove(existing);
  }
  const baubleGroup = new THREE.Group();
  const customGroup = new THREE.Group();
  const photoGroup = new THREE.Group();
  baubleGroup.name = 'baubles';
  customGroup.name = 'custom-baubles';
  photoGroup.name = 'photos';
  sceneState.baubleGroup = baubleGroup;
  sceneState.customBaubleGroup = customGroup;
  sceneState.photoGroup = photoGroup;

  const theme = THEMES[state.tree.theme] || THEMES.emerald;
  const palette = [...theme.baubles];
  const style = state.tree.ornamentStyle;
  if (style === 'candy') palette.push('#ff9fc4', '#a8ffe4', '#fff3fa', '#ffdd7a');
  if (style === 'ice') palette.splice(0, palette.length, '#a8e8ff', '#e8fbff', '#7ebcff', '#d7c7ff', '#ffd479');
  if (style === 'starlight') palette.splice(0, palette.length, '#ffd479', '#fff0bb', '#f2a43a', '#fffaf0', '#e65a4f');
  const seed = hashString(`${state.profile?.user?.username || 'guest'}|${state.tree.theme}|${style}`);
  const random = mulberry32(seed);
  const count = isMobile ? 30 : 44;
  for (let i = 0; i < count; i++) {
    const u = random();
    const v = 0.055 + Math.pow(random(), 0.83) * 0.82;
    const scale = 0.62 + random() * 0.72;
    const color = palette[Math.floor(random() * palette.length)];
    const bauble = makeBauble(color, scale);
    bauble.position.copy(positionOnTree(u, v, 0.11 + scale * 0.035));
    bauble.rotation.y = random() * Math.PI * 2;
    baubleGroup.add(bauble);
  }

  for (const item of state.tree.ornaments || []) {
    const scale = item.scale || 1;
    if (item.type === 'photo' && item.url) {
      const frame = makePhotoFrame(item);
      frame.position.copy(positionOnTree(item.u, item.v, 0.15));
      frame.rotation.y = Math.PI / 2 - item.u * Math.PI * 2;
      frame.rotation.x = -0.045;
      photoGroup.add(frame);
    } else if (item.type === 'bauble') {
      const bauble = makeBauble(item.color || '#ffd479', scale * 0.94);
      bauble.position.copy(positionOnTree(item.u, item.v, 0.12));
      bauble.rotation.y = item.u * Math.PI * 2;
      customGroup.add(bauble);
    }
  }

  sceneState.treeGroup.add(baubleGroup, customGroup, photoGroup);
}

function buildStar() {
  const old = sceneState.starGroup;
  if (old) sceneState.treeGroup.remove(old);
  const group = new THREE.Group();
  group.name = 'topper';
  group.position.set(0, BASE_Y + TREE_H + 0.62, 0);
  sceneState.treeGroup.add(group);
  sceneState.starGroup = group;
  const theme = THEMES[state.tree.theme] || THEMES.emerald;
  const topper = state.tree.topper || 'star';
  let mainMesh = null;

  if (topper === 'snowflake') {
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xc8f3ff, emissive: 0x5cbcff, emissiveIntensity: 1.1,
      metalness: 0.6, roughness: 0.15, transparent: true, opacity: 0.95,
    });
    for (let i = 0; i < 6; i++) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.032, 1.25, 5), iceMat);
      arm.rotation.z = (i / 6) * Math.PI * 2;
      arm.rotation.x = Math.PI / 2;
      arm.position.y = 0.13;
      group.add(arm);
      for (let j = 0; j < 2; j++) {
        const side = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.018, 0.3, 4), iceMat);
        side.rotation.z = (i / 6) * Math.PI * 2 + (j ? 0.85 : -0.85);
        side.position.set(Math.cos((i / 6) * Math.PI * 2) * 0.32, 0.34 + j * 0.18, Math.sin((i / 6) * Math.PI * 2) * 0.32);
        group.add(side);
      }
    }
    mainMesh = group.children[0];
  } else if (topper === 'comet') {
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 18, 14),
      new THREE.MeshStandardMaterial({
        color: 0xffe6a8, emissive: 0xffb13a, emissiveIntensity: 2.2, metalness: 0.4, roughness: 0.2,
      }),
    );
    group.add(core);
    const tail = new THREE.Mesh(
      new THREE.ConeGeometry(0.25, 2.1, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffc15c, transparent: true, opacity: 0.2, side: THREE.DoubleSide,
        depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    );
    tail.position.y = 1.05;
    tail.rotation.x = 0.18;
    group.add(tail);
    mainMesh = core;
  } else {
    const shape = new THREE.Shape();
    const spikes = 5;
    for (let i = 0; i < spikes * 2; i++) {
      const radius = i % 2 === 0 ? 0.82 : 0.36;
      const angle = -Math.PI / 2 + (i / (spikes * 2)) * Math.PI * 2;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: 0.13, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: 0.055, bevelThickness: 0.055,
    });
    geometry.center();
    const material = new THREE.MeshStandardMaterial({
      color: 0xffd46f,
      emissive: 0xffa51f,
      emissiveIntensity: 1.1,
      metalness: 0.86,
      roughness: 0.19,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    group.add(mesh);
    mainMesh = mesh;
  }
  sceneState.starMesh = mainMesh;

  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: sceneState.glowTex,
    color: theme.accent,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  halo.scale.setScalar(2.7);
  group.add(halo);
  sceneState.starHalo = halo;

  const flare = new THREE.Sprite(new THREE.SpriteMaterial({
    map: sceneState.flareTex,
    color: 0xffe6ae,
    transparent: true,
    opacity: 0.15,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  flare.scale.setScalar(4.3);
  group.add(flare);
  sceneState.starFlare = flare;

  const light = new THREE.PointLight(0xffca70, 4, 15, 2);
  group.add(light);
  sceneState.starLight = light;

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.34, 10, 18, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffedba, transparent: true, opacity: 0, side: THREE.DoubleSide,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }),
  );
  beam.position.y = 4.7;
  group.add(beam);
  sceneState.starBeam = beam;

  if (sceneState.starLit) sceneState.starPower = 1;
}

function buildWishes() {
  if (!sceneState.treeGroup) return;
  if (sceneState.wishGroup) sceneState.treeGroup.remove(sceneState.wishGroup);
  const group = new THREE.Group();
  group.name = 'wish-lights';
  sceneState.treeGroup.add(group);
  sceneState.wishGroup = group;
  sceneState.wishSprites = [];
  const list = state.blessings.slice(0, isMobile ? 12 : 24);
  const colors = [0xffd479, 0xa8f3ff, 0xffa8c4, 0xb5ffcf];
  list.forEach((blessing, index) => {
    const seed = hashString(`${state.profile?.user?.username || 'guest'}-${blessing.id}-${index}`);
    const v = 0.12 + ((seed % 67) / 100) * 0.68;
    const u = ((seed >>> 7) % 1000) / 1000;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sceneState.glowTex,
      color: colors[index % colors.length],
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    sprite.scale.setScalar(0.2 + ((seed >>> 12) % 8) * 0.018);
    sprite.position.copy(positionOnTree(u, v, 0.23));
    sprite.userData.blessing = blessing;
    sprite.userData.baseScale = sprite.scale.x;
    sprite.userData.phase = index * 0.8;
    group.add(sprite);
    sceneState.wishSprites.push(sprite);
  });
}

function buildSnow() {
  const count = isMobile ? 900 : 1700;
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  const drift = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 42;
    positions[i * 3 + 1] = Math.random() * 22 - 3;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 34;
    speeds[i] = 0.55 + Math.random() * 1.5;
    drift[i] = Math.random() * Math.PI * 2;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    size: 0.19,
    map: sceneState.snowTex,
    color: 0xdcecff,
    transparent: true,
    opacity: 0.05,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  sceneState.scene.add(points);
  sceneState.snow = points;
  sceneState.snowMaterial = material;
  sceneState.snowSpeeds = speeds;
  sceneState.snowDrift = drift;
}

function buildGifts() {
  const group = new THREE.Group();
  group.name = 'gifts';
  const colors = [0x9e2733, 0x1d6f50, 0xb88939, 0x6a2d55, 0xc6413e];
  const ribbonColors = [0xffd479, 0xfff1d3, 0xffb75e, 0x9af2c9, 0xffe0a0];
  const random = mulberry32(20261225);
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + random() * 0.4;
    const radius = 2.8 + random() * 1.5;
    const width = 0.52 + random() * 0.45;
    const height = 0.38 + random() * 0.42;
    const depth = 0.5 + random() * 0.35;
    const color = colors[i % colors.length];
    const ribbon = ribbonColors[i % ribbonColors.length];
    const gift = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, depth),
      new THREE.MeshStandardMaterial({ color, roughness: 0.52, metalness: 0.12 }),
    );
    box.position.y = height / 2;
    box.castShadow = true;
    box.receiveShadow = true;
    gift.add(box);
    const ribbonMat = new THREE.MeshStandardMaterial({ color: ribbon, roughness: 0.27, metalness: 0.58 });
    const bandA = new THREE.Mesh(new THREE.BoxGeometry(width * 0.13, height + 0.012, depth + 0.014), ribbonMat);
    bandA.position.y = height / 2;
    gift.add(bandA);
    const bandB = new THREE.Mesh(new THREE.BoxGeometry(width + 0.014, height + 0.012, depth * 0.13), ribbonMat);
    bandB.position.y = height / 2;
    gift.add(bandB);
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.028, 5, 12), ribbonMat);
    bow.position.y = height + 0.08;
    bow.rotation.x = Math.PI / 2;
    gift.add(bow);
    gift.position.set(Math.cos(angle) * radius, -3.22, Math.sin(angle) * radius);
    gift.rotation.y = -angle + random() * 0.5;
    group.add(gift);
  }
  sceneState.scene.add(group);
  sceneState.gifts = group;
}

function applyTheme(theme) {
  if (!theme) return;
  sceneState.theme = theme;
  sceneState.rim.color.setHex(theme.rim);
  sceneState.warm.color.setHex(theme.warm);
  if (sceneState.coneGlow) sceneState.coneGlow.material.color.setHex(theme.cone);
  if (sceneState.groundGlow) sceneState.groundGlow.material.color.set(theme.css);
  if (sceneState.starHalo) sceneState.starHalo.material.color.set(theme.accent);
  if (sceneState.starLight) sceneState.starLight.color.set(theme.accent);
  if (sceneState.starMesh?.material) {
    const material = sceneState.starMesh.material;
    if (material.color) material.color.set(theme.accent);
    if (material.emissive) material.emissive.set(theme.accent);
  }
  if (sceneState.garlandTube) sceneState.garlandTube.material.color.set(theme.accent);
}

function refreshTreeVisuals(options = {}) {
  const { ornaments = true, star = true, wishes = false, theme = false } = options;
  if (!sceneState.sceneReady) return;
  if (theme) applyTheme(THEMES[state.tree.theme] || THEMES.emerald);
  if (star) buildStar();
  if (ornaments) buildOrnaments();
  if (wishes) buildWishes();
  if (sceneState.particleUniforms) {
    sceneState.particleUniforms.uGlow.value = state.tree.glow;
  }
}

// ---------------------------------------------------------------------------
// star, explosions, snow, wishes
// ---------------------------------------------------------------------------
function starWorldPosition() {
  const position = new THREE.Vector3();
  if (sceneState.starGroup) sceneState.starGroup.getWorldPosition(position);
  else position.set(0, BASE_Y + TREE_H + 0.6, 0);
  return position;
}

function igniteStar({ silent = false } = {}) {
  if (!sceneState.sceneReady) return;
  const wasLit = sceneState.starLit;
  sceneState.starLit = true;
  state.starLit = true;
  sceneState.starPower = 1.35;
  state.starAimUntil = nowMs() + 1100;
  sceneState.starAimGlow = 1;
  const origin = starWorldPosition();
  triggerExplosion(origin, true, STAR_PALETTE);
  triggerShockwave(origin);
  flashScreen();
  launch2DFireworks(3, { x: sceneState.starScreen.x, y: sceneState.starScreen.y }, STAR_PALETTE);
  playChime(wasLit ? 523.25 : 659.25);
  if (!silent) showToast(wasLit ? '星星再次亮起，整棵树都听见了' : '伯利恒之星亮了 · 愿望正在升空');
  if (sceneState.starLight) sceneState.starLight.intensity = 90;
}

function triggerExplosion(origin, golden = false, palette = null) {
  if (!sceneState.sceneReady) return;
  const count = isMobile ? 420 : 900;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const theme = THEMES[state.tree.theme] || THEMES.emerald;
  const color = new THREE.Color();
  const chosen = Array.isArray(palette) && palette.length
    ? palette
    : (golden ? STAR_PALETTE : [theme.accent, '#fff0c2', theme.css, '#ffffff']);
  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const speed = 1.4 + Math.random() * (golden ? 8.5 : 6.4);
    velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
    velocities[i * 3 + 1] = Math.cos(phi) * speed + 1.2;
    velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;
    positions[i * 3] = origin.x;
    positions[i * 3 + 1] = origin.y;
    positions[i * 3 + 2] = origin.z;
    color.set(chosen[Math.floor(Math.random() * chosen.length)]);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 0.19,
    map: sceneState.glowTex,
    vertexColors: true,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  sceneState.scene.add(points);
  sceneState.explosions = sceneState.explosions || [];
  sceneState.explosions.push({ points, velocities, life: 0, max: golden ? 2.6 : 2.0 });
  while (sceneState.explosions.length > 8) {
    const old = sceneState.explosions.shift();
    sceneState.scene.remove(old.points);
    old.points.geometry.dispose();
    old.points.material.dispose();
  }
}

function triggerShockwave(origin) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.12, 0.16, 64),
    new THREE.MeshBasicMaterial({
      color: 0xffe5a3,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  ring.position.copy(origin);
  sceneState.scene.add(ring);
  if (sceneState.shockwave) {
    sceneState.scene.remove(sceneState.shockwave);
    sceneState.shockwave.geometry.dispose();
    sceneState.shockwave.material.dispose();
  }
  sceneState.shockwave = ring;
  sceneState.shockwaveLife = 0;
}

function triggerFireworks() {
  if (!sceneState.sceneReady) return;
  const palette = FIREWORK_STYLES[state.tree.fireworkStyle]?.colors || FIREWORK_STYLES.rainbow.colors;
  const positions = [
    new THREE.Vector3(-3.6, 5.6, 1.4),
    new THREE.Vector3(3.8, 6.8, -0.6),
    new THREE.Vector3(0.2, 8.4, 0.8),
    new THREE.Vector3(-1.2, 7.9, -1.0),
    new THREE.Vector3(2.0, 5.2, 1.8),
  ];
  positions.forEach((position, index) => {
    setTimeout(() => {
      if (!sceneState.sceneReady) return;
      triggerExplosion(position, true, palette);
      triggerShockwave(position);
      playChime(523.25 * Math.pow(2, index / 12));
    }, index * 190);
  });
  sceneState.starPower = 1.6;
  flashScreen();
  launch2DFireworks(6, null, palette);
  showToast(`愿望发射 · ${FIREWORK_STYLES[state.tree.fireworkStyle]?.label || '彩色'}烟花替你抵达夜空`);
}

function toggleSnowStorm() {
  state.snowStorm = !state.snowStorm;
  const canvas = $('#snowFx');
  if (canvas) canvas.style.opacity = state.snowStorm ? '1' : '0';
  if (state.snowStorm) {
    showToast('起风了，雪落满屏 · 再挥一次手可以停雪');
    playChime(392);
  } else {
    showToast('雪停了，树上的灯还亮着');
  }
}

function playChime(frequency = 659.25) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!state.audioCtx) state.audioCtx = new Ctx();
    const ctx = state.audioCtx;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    [1, 1.5, 2].forEach((ratio, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(frequency * ratio, now);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.06 / (index + 1), now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.3 + index * 0.15);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.6 + index * 0.15);
    });
  } catch {
    // Autoplay / audio context restrictions are non-fatal.
  }
}

// ---------------------------------------------------------------------------
// interaction with the tree
// ---------------------------------------------------------------------------
function clientToNdc(clientX, clientY) {
  const rect = sceneState.renderer.domElement.getBoundingClientRect();
  return new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  );
}

function pickTree(clientX, clientY) {
  if (!sceneState.treeCollider) return null;
  sceneState.treeGroup.updateMatrixWorld(true);
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(clientToNdc(clientX, clientY), sceneState.camera);
  const hits = raycaster.intersectObject(sceneState.treeCollider, false);
  if (!hits.length) return null;
  const world = hits[0].point.clone();
  const local = sceneState.treeGroup.worldToLocal(world.clone());
  const v = clamp((local.y - BASE_Y) / TREE_H, 0.035, 0.965);
  const u = ((Math.atan2(local.z, local.x) / (Math.PI * 2)) + 1) % 1;
  return { u, v, world };
}

function pickWish(clientX, clientY) {
  if (!sceneState.wishSprites.length) return null;
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(clientToNdc(clientX, clientY), sceneState.camera);
  const hits = raycaster.intersectObjects(sceneState.wishSprites, false);
  return hits.length ? hits[0].object.userData.blessing : null;
}

function pickTopper(clientX, clientY) {
  if (!sceneState.starGroup) return false;
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(clientToNdc(clientX, clientY), sceneState.camera);
  const hits = raycaster.intersectObject(sceneState.starGroup, true);
  return hits.length > 0;
}

function placeOrnament(u, v, source = 'gesture') {
  if (!state.isLoggedIn) {
    state.pendingBless = false;
    showToast('登录并拥有自己的树之后，才能把挂饰留住');
    openAuth('login');
    return false;
  }
  if (!state.isOwner) {
    showToast('这是别人的树。去布置你自己的那棵吧');
    return false;
  }
  if ((state.tree.ornaments?.length || 0) >= 80) {
    showToast('挂饰已经挂满 80 个，先清空一些吧');
    return false;
  }
  const theme = THEMES[state.tree.theme] || THEMES.emerald;
  const color = theme.baubles[Math.floor(Math.random() * theme.baubles.length)];
  const item = state.selectedPhoto
    ? { type: 'photo', url: state.selectedPhoto, u, v, scale: 0.9, color }
    : { type: 'bauble', u, v, scale: 0.9, color };
  state.tree.ornaments = [...(state.tree.ornaments || []), item];
  buildOrnaments();
  sceneState.treeGroup.updateMatrixWorld(true);
  const world = positionOnTree(u, v, 0.5).applyMatrix4(sceneState.treeGroup.matrixWorld);
  triggerExplosion(world, false);
  playChime(880);
  const label = state.selectedPhoto ? '照片挂饰' : '一颗彩球';
  showToast(`${label}挂上去了 · 记得保存`);
  scheduleSave(350);
  return true;
}

function handleSceneClick(clientX, clientY) {
  const blessing = pickWish(clientX, clientY);
  if (blessing) {
    showToast(`「${blessing.text.length > 55 ? blessing.text.slice(0, 55) + '…' : blessing.text}」 — ${blessing.authorName}`, 4200);
    return;
  }
  if (pickTopper(clientX, clientY)) {
    igniteStar();
    return;
  }
  if (state.selectedPhoto) {
    const hit = pickTree(clientX, clientY);
    if (hit) placeOrnament(hit.u, hit.v, 'pointer');
    else showToast('把光标移到树面上，再点一下');
  }
}

function bindPointerControls() {
  const canvas = sceneState.renderer.domElement;
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const orbit = sceneState.orbit;
    orbit.dragging = true;
    orbit.lastX = event.clientX;
    orbit.lastY = event.clientY;
    orbit.moved = 0;
    canvas.setPointerCapture?.(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    const orbit = sceneState.orbit;
    if (!orbit.dragging) return;
    const dx = event.clientX - orbit.lastX;
    const dy = event.clientY - orbit.lastY;
    orbit.lastX = event.clientX;
    orbit.lastY = event.clientY;
    orbit.moved += Math.abs(dx) + Math.abs(dy);
    orbit.userTheta -= dx * 0.0052;
    orbit.userPhi = clamp(orbit.userPhi - dy * 0.0032, 0.95, 1.62);
  });
  canvas.addEventListener('pointerup', (event) => {
    const orbit = sceneState.orbit;
    const moved = orbit.moved;
    orbit.dragging = false;
    if (moved < 7) handleSceneClick(event.clientX, event.clientY);
  });
  canvas.addEventListener('pointercancel', () => { sceneState.orbit.dragging = false; });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    sceneState.orbit.userZoomed = true;
    sceneState.orbit.userRadius = clamp(sceneState.orbit.userRadius + event.deltaY * 0.012, 9.2, 22);
  }, { passive: false });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
}

// ---------------------------------------------------------------------------
// animation
// ---------------------------------------------------------------------------
function updateCamera(dt) {
  const orbit = sceneState.orbit;
  orbit.handYaw = damp(orbit.handYaw, sceneState.handYawTarget, 3.4, dt);
  orbit.theta = damp(orbit.theta, orbit.userTheta, 5, dt);
  orbit.phi = damp(orbit.phi, orbit.userPhi, 5, dt);
  orbit.radius = damp(orbit.radius, orbit.userRadius, 4, dt);
  const theta = orbit.theta + orbit.handYaw;
  const sinPhi = Math.sin(orbit.phi);
  sceneState.camera.position.set(
    Math.sin(theta) * sinPhi * orbit.radius,
    Math.cos(orbit.phi) * orbit.radius + 1.2,
    Math.cos(theta) * sinPhi * orbit.radius,
  );
  sceneState.camera.lookAt(0, 1.02, 0);

  const group = sceneState.treeGroup;
  if (group) {
    group.rotation.y += dt * (reduceMotion ? 0.025 : 0.14);
    sceneState.scale = damp(sceneState.scale, sceneState.scaleTarget, 4.8, dt);
    group.scale.setScalar(sceneState.scale);
  }
}

function updateParticles(dt) {
  sceneState.time += dt;
  sceneState.mix = damp(sceneState.mix, sceneState.mixTarget, 3.4, dt);
  if (sceneState.particleUniforms) {
    sceneState.particleUniforms.uTime.value = sceneState.time;
    sceneState.particleUniforms.uMix.value = sceneState.mix;
    sceneState.particleUniforms.uEnergy.value = sceneState.smoothEnergy;
    sceneState.particleUniforms.uGlow.value = state.tree.glow;
  }
  const hideDecor = sceneState.mix > 0.52;
  if (sceneState.baubleGroup) sceneState.baubleGroup.visible = !hideDecor;
  if (sceneState.customBaubleGroup) sceneState.customBaubleGroup.visible = !hideDecor;
  if (sceneState.photoGroup) sceneState.photoGroup.visible = !hideDecor;
  if (sceneState.garlandGroup) sceneState.garlandGroup.visible = !hideDecor;
  if (sceneState.wishGroup) sceneState.wishGroup.visible = !hideDecor;
  if (sceneState.trunk) sceneState.trunk.visible = !hideDecor;
  if (sceneState.coneGlow) {
    sceneState.coneGlow.material.opacity = 0.035 * (1 - sceneState.mix * 0.8) * (0.5 + state.tree.glow);
  }
  if (sceneState.particleSystem) {
    sceneState.particleSystem.scale.setScalar(1);
  }
}

function updateStar(dt) {
  if (!sceneState.starGroup) return;
  const target = sceneState.starLit ? 1 : 0.12;
  sceneState.starPower = damp(sceneState.starPower, target, 3.4, dt);
  const pulse = reduceMotion ? 0 : Math.sin(sceneState.time * 2.4) * 0.5 + 0.5;
  const aimGlow = sceneState.starAimGlow || 0;
  const power = sceneState.starPower + pulse * 0.04 + aimGlow * 0.3;
  if (sceneState.starLight) sceneState.starLight.intensity = 4 + power * 82;
  if (sceneState.starHalo) {
    sceneState.starHalo.material.opacity = 0.24 + power * 0.6;
    sceneState.starHalo.scale.setScalar(2.5 + power * 1.7 + pulse * 0.12);
  }
  if (sceneState.starFlare) {
    sceneState.starFlare.material.opacity = 0.1 + power * 0.6;
    sceneState.starFlare.material.rotation = sceneState.time * 0.05;
    sceneState.starFlare.scale.setScalar(4.0 + power * 3.3);
  }
  if (sceneState.starMesh?.material) {
    sceneState.starMesh.material.emissiveIntensity = 0.85 + power * 3.1;
  }
  if (sceneState.starBeam) {
    sceneState.starBeam.material.opacity = 0.02 + power * 0.16;
    sceneState.starBeam.scale.setScalar(0.85 + power * 0.3);
  }
  sceneState.starGroup.rotation.y = sceneState.time * 0.12;
  sceneState.starGroup.position.y = BASE_Y + TREE_H + 0.62 + Math.sin(sceneState.time * 0.9) * 0.035;
}

function updateSnow(dt) {
  if (!sceneState.snow) return;
  const strength = Math.max(state.tree.snow, state.snowStorm ? 1 : 0);
  sceneState.snowLevel = damp(sceneState.snowLevel, strength, 2.2, dt);
  sceneState.snowMaterial.opacity = sceneState.snowLevel > 0.01 ? 0.08 + sceneState.snowLevel * 0.65 : 0;
  sceneState.snow.visible = sceneState.snowLevel > 0.02;
  if (!sceneState.snow.visible) return;
  const positions = sceneState.snow.geometry.attributes.position.array;
  const speeds = sceneState.snowSpeeds;
  const drift = sceneState.snowDrift;
  const time = sceneState.time;
  for (let i = 0; i < speeds.length; i++) {
    const i3 = i * 3;
    positions[i3 + 1] -= speeds[i] * dt * (0.72 + state.tree.snow * 0.6 + (state.snowStorm ? 1.3 : 0));
    positions[i3] += Math.sin(time * 0.4 + drift[i]) * dt * 0.12;
    positions[i3 + 2] += Math.cos(time * 0.32 + drift[i]) * dt * 0.09;
    if (positions[i3 + 1] < -3.25) {
      positions[i3 + 1] = 15 + Math.random() * 7;
      positions[i3] = (Math.random() - 0.5) * 42;
      positions[i3 + 2] = (Math.random() - 0.5) * 34;
    }
  }
  sceneState.snow.geometry.attributes.position.needsUpdate = true;
}

function updateExplosion(dt) {
  const explosions = sceneState.explosions || [];
  for (let index = explosions.length - 1; index >= 0; index--) {
    const explosion = explosions[index];
    explosion.life += dt;
    const positions = explosion.points.geometry.attributes.position.array;
    const velocities = explosion.velocities;
    for (let i = 0; i < velocities.length / 3; i++) {
      const i3 = i * 3;
      velocities[i3 + 1] -= 2.8 * dt;
      positions[i3] += velocities[i3] * dt;
      positions[i3 + 1] += velocities[i3 + 1] * dt;
      positions[i3 + 2] += velocities[i3 + 2] * dt;
      velocities[i3] *= 0.993;
      velocities[i3 + 2] *= 0.993;
    }
    explosion.points.geometry.attributes.position.needsUpdate = true;
    const life = explosion.life / explosion.max;
    explosion.points.material.opacity = Math.max(0, 1 - life);
    explosion.points.material.size = 0.19 * (1 - life * 0.4);
    if (explosion.life >= explosion.max) {
      sceneState.scene.remove(explosion.points);
      explosion.points.geometry.dispose();
      explosion.points.material.dispose();
      explosions.splice(index, 1);
    }
  }
  if (sceneState.shockwave) {
    sceneState.shockwaveLife = (sceneState.shockwaveLife || 0) + dt;
    const life = sceneState.shockwaveLife / 1.65;
    if (life >= 1) {
      sceneState.scene.remove(sceneState.shockwave);
      sceneState.shockwave.geometry.dispose();
      sceneState.shockwave.material.dispose();
      sceneState.shockwave = null;
    } else {
      sceneState.shockwave.quaternion.copy(sceneState.camera.quaternion);
      sceneState.shockwave.scale.setScalar(1 + life * 24);
      sceneState.shockwave.material.opacity = (1 - life) * 0.55;
    }
  }
}

function updateWishes(dt) {
  if (!sceneState.wishSprites.length || !sceneState.wishGroup?.visible) return;
  for (const sprite of sceneState.wishSprites) {
    const phase = sprite.userData.phase || 0;
    const pulse = 1 + Math.sin(sceneState.time * 1.7 + phase) * 0.16;
    sprite.scale.setScalar((sprite.userData.baseScale || 0.2) * pulse);
    sprite.material.opacity = 0.62 + Math.sin(sceneState.time * 1.3 + phase) * 0.18;
  }
}

function projectStar() {
  if (!sceneState.starGroup || !sceneState.camera) return;
  const position = starWorldPosition().project(sceneState.camera);
  sceneState.starScreen.x = (position.x * 0.5 + 0.5) * innerWidth;
  sceneState.starScreen.y = (-position.y * 0.5 + 0.5) * innerHeight;
  sceneState.starScreen.visible = position.z > -1 && position.z < 1;
}

function updateAudioEnergy(dt) {
  const raw = readAudioEnergy();
  sceneState.smoothEnergy = damp(sceneState.smoothEnergy, raw, 4, dt);
  if (sceneState.starHalo) {
    sceneState.starHalo.material.rotation += 0;
  }
}

function animateScene() {
  requestAnimationFrame(animateScene);
  if (!sceneState.sceneReady) return;
  const dt = Math.min(sceneState.clock.getDelta(), 0.05);
  updateCamera(dt);
  updateParticles(dt);
  updateStar(dt);
  updateSnow(dt);
  updateExplosion(dt);
  updateWishes(dt);
  updateAudioEnergy(dt);
  projectStar();
  updateStarAim();
  if (state.camera.ready && !document.hidden) detectHand(nowMs());
  updateHandOverlay(dt);
  updateSnowFx(dt);
  updateFx(dt);
  sceneState.renderer.render(sceneState.scene, sceneState.camera);
}

function resizeScene() {
  if (!sceneState.renderer) return;
  const width = innerWidth;
  const height = innerHeight;
  sceneState.renderer.setSize(width, height, false);
  sceneState.camera.aspect = width / Math.max(height, 1);
  sceneState.camera.updateProjectionMatrix();
  if (!sceneState.orbit.userZoomed) {
    sceneState.orbit.userRadius = width <= 900 ? 17.8 : 14.6;
  }
  const dpr = sceneState.renderer.getPixelRatio();
  if (sceneState.particleUniforms) sceneState.particleUniforms.uPixelRatio.value = dpr;
  resizeHandCanvas();
  resizeSnowFx();
  resizeFx();
}

function resizeHandCanvas() {
  const canvas = $('#handCanvas');
  if (!canvas) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  canvas.style.width = `${innerWidth}px`;
  canvas.style.height = `${innerHeight}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

// ---------------------------------------------------------------------------
// 2D full-screen snowfall (wave gesture)
// ---------------------------------------------------------------------------
const snowFx = {
  flakes: [],
  ctx: null,
  last: 0,
};

const fx = {
  ctx: null,
  particles: [],
  bursts: [],
};

function resizeFx() {
  const canvas = $('#fxCanvas');
  if (!canvas) return;
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  fx.ctx = ctx;
}

function flashScreen() {
  const node = $('#screenFlash');
  if (!node) return;
  node.classList.remove('fire');
  void node.offsetWidth;
  node.classList.add('fire');
  setTimeout(() => node.classList.remove('fire'), 950);
}

function launch2DFireworks(bursts = 5, origin = null, palette = null) {
  if (!fx.ctx) resizeFx();
  if (!fx.ctx) return;
  const colors = Array.isArray(palette) && palette.length
    ? palette
    : FIREWORK_STYLES[state.tree.fireworkStyle]?.colors || FIREWORK_STYLES.rainbow.colors;
  for (let b = 0; b < bursts; b++) {
    const cx = origin ? origin.x + (b - (bursts - 1) / 2) * 34 : innerWidth * (0.14 + Math.random() * 0.72);
    const cy = origin ? origin.y : innerHeight * (0.08 + Math.random() * 0.4);
    const color = colors[b % colors.length];
    fx.bursts.push({ x: cx, y: cy, color, age: 0, max: 0.9 });
    for (let i = 0; i < 120; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 90 + Math.random() * 460;
      fx.particles.push({
        x: cx, y: cy, px: cx, py: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 55,
        life: 1.2 + Math.random() * 1.5,
        max: 2.7,
        size: 2.0 + Math.random() * 4.2,
        color,
      });
    }
  }
  if (fx.particles.length > 2400) fx.particles.splice(0, fx.particles.length - 2400);
}

function updateFx(dt) {
  if (!fx.ctx) return;
  const ctx = fx.ctx;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  if (!fx.particles.length && !fx.bursts.length) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = fx.bursts.length - 1; i >= 0; i--) {
    const burst = fx.bursts[i];
    burst.age += dt;
    const progress = clamp(burst.age / burst.max, 0, 1);
    if (progress >= 1) {
      fx.bursts.splice(i, 1);
      continue;
    }
    const radius = 30 + progress * 250;
    const gradient = ctx.createRadialGradient(burst.x, burst.y, 0, burst.x, burst.y, radius);
    gradient.addColorStop(0, burst.color);
    gradient.addColorStop(0.25, burst.color);
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = (1 - progress) * 0.55;
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(burst.x, burst.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = (1 - progress) * 0.8;
    ctx.strokeStyle = burst.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(burst.x, burst.y, radius * 0.92, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const p of fx.particles) {
    p.px = p.x;
    p.py = p.y;
    p.vx *= 0.992;
    p.vy = p.vy * 0.992 + 115 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) continue;
    const alpha = Math.min(1, p.life * 1.5);
    ctx.strokeStyle = p.color;
    ctx.globalAlpha = alpha * 0.7;
    ctx.lineWidth = p.size * 0.7;
    ctx.beginPath();
    ctx.moveTo(p.px, p.py);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  fx.particles = fx.particles.filter((p) => p.life > 0);
  ctx.restore();
}

function updateStarAim() {
  const node = $('#starAim');
  if (!node) return;
  const now = nowMs();
  const aiming = state.camera.ready && state.hand.visible && state.hand.starNear &&
    state.hand.gesture === 'point' && state.hand.starHold >= 0;
  const celebrate = now < (state.starAimUntil || 0);
  if (!aiming && !celebrate) {
    node.classList.add('is-hidden');
    sceneState.starAimGlow = 0;
    return;
  }
  const progress = celebrate ? 1 : clamp(state.hand.starHold / 0.30, 0, 1);
  node.classList.remove('is-hidden');
  node.classList.toggle('aiming', progress > 0.45);
  node.style.left = `${sceneState.starScreen.x}px`;
  node.style.top = `${sceneState.starScreen.y}px`;
  node.style.setProperty('--p', String(progress));
  const text = $('#starAimText');
  if (text) text.textContent = celebrate ? '伯利恒之星' : (progress > 0.45 ? '保持指向…' : '指向星星');
  sceneState.starAimGlow = celebrate ? 1 : progress;
}

function resizeSnowFx() {
  const canvas = $('#snowFx');
  if (!canvas) return;
  canvas.width = Math.floor(innerWidth * Math.min(devicePixelRatio || 1, 1.5));
  canvas.height = Math.floor(innerHeight * Math.min(devicePixelRatio || 1, 1.5));
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  snowFx.ctx = ctx;
  if (!snowFx.flakes.length) {
    const count = isMobile ? 90 : 170;
    snowFx.flakes = Array.from({ length: count }, () => ({
      x: Math.random() * innerWidth,
      y: Math.random() * innerHeight,
      r: 0.8 + Math.random() * 2.6,
      vy: 16 + Math.random() * 55,
      vx: -8 + Math.random() * 16,
      sway: Math.random() * Math.PI * 2,
      alpha: 0.25 + Math.random() * 0.65,
    }));
  }
}

function updateSnowFx(dt) {
  const canvas = $('#snowFx');
  if (!canvas || !snowFx.ctx) return;
  const active = state.snowStorm || Number(canvas.style.opacity || 0) > 0.02;
  if (!active) {
    snowFx.ctx.clearRect(0, 0, innerWidth, innerHeight);
    return;
  }
  const ctx = snowFx.ctx;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  const time = performance.now() * 0.001;
  for (const flake of snowFx.flakes) {
    flake.y += flake.vy * dt;
    flake.x += flake.vx * dt + Math.sin(time + flake.sway) * 0.22;
    if (flake.y > innerHeight + 6) {
      flake.y = -8;
      flake.x = Math.random() * innerWidth;
    }
    if (flake.x < -8) flake.x = innerWidth + 8;
    if (flake.x > innerWidth + 8) flake.x = -8;
    ctx.beginPath();
    ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(236,246,255,${flake.alpha})`;
    ctx.shadowColor = 'rgba(224,242,255,.65)';
    ctx.shadowBlur = 7;
    ctx.fill();
  }
  ctx.shadowBlur = 0;
}

// ---------------------------------------------------------------------------
// hand tracking
// ---------------------------------------------------------------------------
const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const GESTURE_META = {
  none: { glyph: '🖐', name: '等待手势', tip: '把手放进画面里' },
  idle: { glyph: '…', name: '手在里面', tip: '试试握拳或张开五指' },
  open: { glyph: '🖐', name: '张开五指', tip: '粒子散开 · 左右旋转 · 上下缩放' },
  fist: { glyph: '✊', name: '握拳', tip: '粒子正在聚成圣诞树' },
  pinch: { glyph: '🤏', name: '捏合', tip: '食指稍微伸出，拇指碰食指指尖' },
  point: { glyph: '☝️', name: '食指指向', tip: '指向树顶的星星' },
  peace: { glyph: '✌️', name: '比个耶', tip: '也可以用来移动视角' },
  thumbs: { glyph: '👍', name: '竖起拇指', tip: '许愿烟花准备发射' },
  wave: { glyph: '👋', name: '挥手', tip: '检测到挥手 · 切换下雪' },
};

const GESTURE_PROFILES = {
  stable: {
    label: '稳', pinchEnter: 0.29, pinchRelease: 0.44, pinchReach: 0.76,
    fistReach: 0.86, fistPip: 98, fistIndexPip: 84, stability: 5,
  },
  standard: {
    label: '标准', pinchEnter: 0.35, pinchRelease: 0.52, pinchReach: 0.69,
    fistReach: 0.92, fistPip: 106, fistIndexPip: 90, stability: 3,
  },
  sensitive: {
    label: '灵敏', pinchEnter: 0.42, pinchRelease: 0.58, pinchReach: 0.63,
    fistReach: 0.98, fistPip: 112, fistIndexPip: 96, stability: 2,
  },
};

function gestureProfile() {
  return GESTURE_PROFILES[state.hand.sensitivity] || GESTURE_PROFILES.standard;
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function shortestAngle(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function angleAt(a, b, c) {
  const abx = a.x - b.x;
  const aby = a.y - b.y;
  const cbx = c.x - b.x;
  const cby = c.y - b.y;
  const denominator = Math.hypot(abx, aby) * Math.hypot(cbx, cby);
  if (denominator < 1e-9) return 180;
  const cosine = Math.max(-1, Math.min(1, (abx * cbx + aby * cby) / denominator));
  return (Math.acos(cosine) * 180) / Math.PI;
}

function analyzeHand(landmarks) {
  const wrist = landmarks[0];
  const middleMcp = landmarks[9];
  const scale = Math.max(distance(wrist, middleMcp), 0.025);
  const palm = {
    x: (landmarks[0].x + landmarks[5].x + landmarks[9].x + landmarks[13].x + landmarks[17].x) / 5,
    y: (landmarks[0].y + landmarks[5].y + landmarks[9].y + landmarks[13].y + landmarks[17].y) / 5,
  };
  // Knuckle line roll: index MCP -> pinky MCP. Rotating the wrist around the
  // forearm changes this angle without needing a hand translation.
  const roll = Math.atan2(landmarks[17].y - landmarks[5].y, landmarks[17].x - landmarks[5].x);
  const fingerDefs = [
    { name: 'index', mcp: 5, pip: 6, dip: 7, tip: 8 },
    { name: 'middle', mcp: 9, pip: 10, dip: 11, tip: 12 },
    { name: 'ring', mcp: 13, pip: 14, dip: 15, tip: 16 },
    { name: 'pinky', mcp: 17, pip: 18, dip: 19, tip: 20 },
  ];
  const fingerPipAngles = [];
  const fingerCurls = [];
  const tipToPalm = [];
  for (const finger of fingerDefs) {
    const mcp = landmarks[finger.mcp];
    const pip = landmarks[finger.pip];
    const dip = landmarks[finger.dip];
    const tip = landmarks[finger.tip];
    const chain = distance(mcp, pip) + distance(pip, dip) + distance(dip, tip);
    const direct = distance(mcp, tip);
    fingerPipAngles.push(angleAt(mcp, pip, tip));
    fingerCurls.push(chain > 1e-9 ? clamp(1 - direct / chain, 0, 1) : 0);
    tipToPalm.push(distance(tip, palm) / scale);
  }
  const extended = fingerPipAngles.map((angle, index) =>
    angle >= 150 || (angle >= 132 && fingerCurls[index] < 0.28));
  const curled = fingerPipAngles.map((angle, index) =>
    angle < 100 || fingerCurls[index] > 0.5);
  const thumbExtended = distance(landmarks[4], landmarks[17]) / scale > 1.42 &&
    distance(landmarks[4], landmarks[5]) / scale > 0.62;
  const thumbUp = thumbExtended &&
    landmarks[4].y < landmarks[2].y - 0.1 * scale &&
    landmarks[4].y < landmarks[5].y - 0.15 * scale &&
    landmarks[4].y < palm.y - 0.45 * scale;
  const pinchRatio = distance(landmarks[4], landmarks[8]) / scale;
  const indexTipToPalm = tipToPalm[0];
  const thumbTipToPalm = distance(landmarks[4], palm) / scale;
  const extCount = extended.filter(Boolean).length;
  return {
    scale,
    extended,
    curled,
    fingerPipAngles,
    fingerCurls,
    tipToPalm,
    thumbExtended,
    thumbUp,
    extCount,
    pinchRatio,
    palm,
    wrist,
    roll,
    indexTip: landmarks[8],
    indexTipToPalm,
    thumbTipToPalm,
    isOpen: extended.every(Boolean),
    isPoint: extended[0] && !extended[1] && !extended[2] && !extended[3],
    isPeace: extended[0] && extended[1] && !extended[2] && !extended[3],
    isThumbs: thumbUp && curled.every(Boolean),
  };
}

function rawGestureFromMetrics(metrics, wasPinching) {
  const profile = gestureProfile();
  const pinchThreshold = wasPinching ? profile.pinchRelease : profile.pinchEnter;
  // A fist must curl ALL four fingers AND keep the index tip near the palm.
  // A pinch can also close the thumb/index tips, but the index tip sits farther
  // from the palm; checking that separation stops a fist being read as a click.
  const fist = metrics.curled.every(Boolean) &&
    metrics.fingerPipAngles.every((angle) => angle < profile.fistPip) &&
    metrics.fingerPipAngles[0] < profile.fistIndexPip &&
    metrics.indexTipToPalm < profile.fistReach;
  // A thumbs-up also curls all four fingers. Check the thumb direction before
  // the generic fist rule, otherwise 点赞 is swallowed by 握拳.
  if (metrics.isThumbs) return 'thumbs';
  if (fist) return 'fist';
  if (metrics.pinchRatio < pinchThreshold && metrics.indexTipToPalm >= profile.pinchReach) {
    return 'pinch';
  }
  if (metrics.isPoint) return 'point';
  if (metrics.isPeace) return 'peace';
  if (metrics.isOpen) return 'open';
  return 'idle';
}

function handScreenPoint(point) {
  // The camera preview and the user are mirrored: reflect x so movement feels natural.
  return {
    x: (1 - point.x) * innerWidth,
    y: point.y * innerHeight,
  };
}

function setHandVisible(visible) {
  state.hand.visible = visible;
  const cursor = $('#gCursor');
  if (cursor) cursor.classList.toggle('visible', visible && state.camera.ready);
  if (!visible) {
    state.hand.hoverEl?.classList.remove('gesture-hover');
    state.hand.hoverEl = null;
    sceneState.handYawTarget = 0;
    sceneState.scaleTarget = 1;
  }
}

function detectHand(now) {
  const camera = state.camera;
  if (!camera.ready || !camera.landmarker || !state.camera.stream) return;
  if (now - camera.lastDetect < 34) return;
  camera.lastDetect = now;
  const video = $('#cam');
  if (!video || video.readyState < 2) return;
  if (video.currentTime === camera.lastVideoTime) return;
  camera.lastVideoTime = video.currentTime;
  try {
    const result = camera.landmarker.detectForVideo(video, now);
    if (!result || !result.landmarks || !result.landmarks.length) {
      handleNoHand();
      return;
    }
    processHandLandmarks(result.landmarks[0], result.handednesses?.[0]?.[0]?.displayName || '', now);
  } catch (error) {
    console.warn('[NOËL] hand detection error', error);
    state.camera.error = '手势模型出了一点问题，请关闭后重试';
    updateCameraUI();
  }
}

function handleNoHand() {
  setHandVisible(false);
  state.hand.gesture = 'none';
  state.hand.candidate = 'none';
  state.hand.candidateCount = 0;
  state.hand.starHold = 0;
  state.hand.pinching = false;
  state.hand.motion = { x: '', y: '', xAt: 0, yAt: 0 };
  state.hand.velocity = { x: 0, y: 0 };
  state.hand.lastPalm = null;
  state.hand.roll = 0;
  state.hand.rollBase = 0;
  state.hand.rollSamples = [];
  state.hand.rollReady = false;
  if (performance.now() - (state.hand.lastSeen || 0) > 1200) {
    state.hand.prevGesture = 'none';
    state.hand.smooth = [];
    state.hand.waveHistory = [];
  }
  updateGestureReadout('none');
  const ctx = $('#handCanvas')?.getContext('2d');
  if (ctx) ctx.clearRect(0, 0, innerWidth, innerHeight);
}

function processHandLandmarks(landmarks, handedness, now) {
  setHandVisible(true);
  state.hand.handedness = handedness || '';
  state.hand.lastSeen = now;
  if (!state.hand.smooth.length || state.hand.smooth.length !== landmarks.length) {
    state.hand.smooth = landmarks.map((point) => ({ ...point }));
  } else {
    state.hand.smooth = landmarks.map((point, index) => ({
      x: lerp(state.hand.smooth[index].x, point.x, 0.46),
      y: lerp(state.hand.smooth[index].y, point.y, 0.46),
      z: lerp(state.hand.smooth[index].z, point.z, 0.46),
    }));
  }
  const metrics = analyzeHand(state.hand.smooth);
  const profile = gestureProfile();
  const raw = rawGestureFromMetrics(metrics, state.hand.pinching);
  state.hand.rawGesture = raw;
  if (raw === state.hand.candidate) state.hand.candidateCount += 1;
  else {
    state.hand.candidate = raw;
    state.hand.candidateCount = 1;
  }
  if (state.hand.candidateCount >= profile.stability) state.hand.gesture = raw;
  updateMotion(metrics, now);

  const tip = handScreenPoint(metrics.indexTip);
  state.hand.target.x = tip.x;
  state.hand.target.y = tip.y;
  state.hand.cursor.x = lerp(state.hand.cursor.x, tip.x, 0.4);
  state.hand.cursor.y = lerp(state.hand.cursor.y, tip.y, 0.4);
  updateGestureCursor();
  updateGestureReadout(state.hand.gesture);
  if (now - state.hand.lastUiCheck > 80) {
    state.hand.lastUiCheck = now;
    updateGestureHover();
  }

  // Motion is composable: fist/open/point can all steer while their pose does
  // its own job. Only pinch freezes navigation so the cursor stays clickable.
  if (raw !== 'pinch' && now >= state.hand.navigationHoldUntil) {
    const palmY = metrics.palm.y;
    const dy = 0.5 - palmY;
    const deadRoll = 0.045;
    const deadY = 0.065;
    const roll = state.hand.rollReady ? state.hand.roll : 0;
    sceneState.handYawTarget = Math.abs(roll) > deadRoll
      ? clamp((roll - Math.sign(roll) * deadRoll) * 2.4, -1.0, 1.0)
      : 0;
    sceneState.scaleTarget = Math.abs(dy) > deadY
      ? clamp(1 + (dy - Math.sign(dy) * deadY) * 0.95, 0.70, 1.34)
      : 1;
  } else if (raw !== 'pinch') {
    sceneState.handYawTarget = 0;
    sceneState.scaleTarget = 1;
  }

  const previous = state.hand.prevGesture || 'none';
  const gesture = state.hand.gesture;
  if (gesture === 'fist' && previous !== 'fist') {
    sceneState.mixTarget = 0;
    showToast('握拳 · 粒子正在聚成圣诞树');
    playChime(440);
  }
  if (gesture === 'open' && previous !== 'open' && previous !== 'peace') {
    sceneState.mixTarget = 1;
    showToast('张开五指 · 粒子散开，像一场绿色的雪');
  }
  if (raw !== 'pinch') trackWave(metrics, now);
  else state.hand.waveHistory = [];
  if (gesture === 'thumbs' && previous !== 'thumbs') {
    triggerFireworks();
  }

  // Pointing at the star.
  const starNear = sceneState.starScreen.visible &&
    Math.hypot(state.hand.cursor.x - sceneState.starScreen.x, state.hand.cursor.y - sceneState.starScreen.y) < 140;
  state.hand.starNear = starNear;
  if (gesture === 'point' && starNear && state.hand.visible) {
    state.hand.starHold += 1 / 30;
    if (state.hand.starHold > 0.30) {
      state.hand.starHold = -2.2;
      state.starAimUntil = now + 1200;
      igniteStar();
    }
  } else if (gesture !== 'point') {
    state.hand.starHold = 0;
  } else {
    state.hand.starHold = Math.max(0, state.hand.starHold - 0.02);
  }

  // Pinch uses its own latch, independent of the label. Without this, a single
  // frame read as "fist" between two pinch frames would release and re-click.
  if (raw === 'pinch' && !state.hand.pinching && state.hand.candidateCount >= 2) {
    state.hand.pinching = true;
    handlePinchStart();
  }
  if (raw === 'fist') state.hand.pinching = false;
  if (raw !== 'pinch' && state.hand.pinching &&
      (metrics.pinchRatio > profile.pinchRelease || metrics.curled.every(Boolean))) {
    state.hand.pinching = false;
  }
  state.hand.prevGesture = gesture;
}

function trackWave(metrics, now) {
  // A wave is a *motion pattern*, not a static open hand. Watch the wrist
  // (which travels farther than the palm) for a fast, repeated left-right
  // oscillation. Slow open-hand navigation never reaches these thresholds.
  const wristX = 1 - metrics.wrist.x;
  const history = state.hand.waveHistory;
  history.push({ x: wristX, t: now });
  while (history.length && now - history[0].t > 720) history.shift();
  if (history.length < 9 || now - state.hand.lastWave < 4200) return;
  let turns = 0;
  let lastDirection = 0;
  let min = 1;
  let max = 0;
  let peakSpeed = 0;
  for (let i = 1; i < history.length; i++) {
    const dt = Math.max(0.001, (history[i].t - history[i - 1].t) / 1000);
    const dx = history[i].x - history[i - 1].x;
    peakSpeed = Math.max(peakSpeed, Math.abs(dx) / dt);
    const direction = Math.abs(dx) < 0.0015 ? 0 : Math.sign(dx);
    if (direction && lastDirection && direction !== lastDirection) turns += 1;
    if (direction) lastDirection = direction;
    min = Math.min(min, history[i].x);
    max = Math.max(max, history[i].x);
  }
  if (turns >= 2 && max - min > 0.26 && peakSpeed > 0.85) {
    state.hand.lastWave = now;
    state.hand.waveUntil = now + 1000;
    state.hand.navigationHoldUntil = now + 1200;
    state.hand.waveHistory = [];
    toggleSnowStorm();
  }
}

function renderGestureSensitivity() {
  $$('#gestureSensitivity [data-gesture-sensitivity]').forEach((button) => {
    button.classList.toggle('active', button.dataset.gestureSensitivity === state.hand.sensitivity);
  });
}

function setGestureSensitivity(value) {
  if (!GESTURE_PROFILES[value]) return;
  state.hand.sensitivity = value;
  state.hand.pinching = false;
  state.hand.candidate = 'none';
  state.hand.candidateCount = 0;
  try { localStorage.setItem('noel:gesture-sensitivity', value); } catch {}
  renderGestureSensitivity();
  const profile = gestureProfile();
  showToast(`识别手感：${profile.label} · 捏合与握拳会重新稳定`);
}

function updateMotion(metrics, now) {
  const motion = state.hand.motion;
  const roll = metrics.roll;

  // Wrist rotation (roll) replaces horizontal hand translation for 左旋/右旋.
  if (!state.hand.rollReady) {
    state.hand.rollSamples.push(roll);
    if (state.hand.rollSamples.length >= 5) {
      state.hand.rollBase = state.hand.rollSamples.reduce((sum, value) => sum + value, 0) /
        state.hand.rollSamples.length;
      state.hand.rollReady = true;
      state.hand.rollSamples = [];
    }
    motion.x = '';
  } else {
    const delta = shortestAngle(roll - state.hand.rollBase);
    state.hand.roll = delta;
    if (Math.abs(delta) > 0.045) {
      motion.x = delta > 0 ? 'right' : 'left';
      motion.xAt = now;
    } else if (now - motion.xAt > 190) {
      motion.x = '';
    }
  }

  const palmY = metrics.palm.y;
  const last = state.hand.lastPalm;
  if (last && now > last.t) {
    const dt = Math.max(0.016, (now - last.t) / 1000);
    const vy = (palmY - last.y) / dt;
    state.hand.velocity.y = lerp(state.hand.velocity.y, vy, 0.34);
    if (Math.abs(state.hand.velocity.y) > 0.34) {
      motion.y = state.hand.velocity.y < 0 ? 'up' : 'down';
      motion.yAt = now;
    } else if (now - motion.yAt > 190) {
      motion.y = '';
    }
  }
  state.hand.lastPalm = { x: 1 - metrics.palm.x, y: palmY, t: now };
}

function gestureDisplay(gesture = state.hand.gesture) {
  if (state.hand.waveUntil > nowMs()) return GESTURE_META.wave;
  const base = GESTURE_META[gesture] || GESTURE_META.none;
  const parts = [base.name];
  if (state.hand.motion.y) {
    parts.push(state.hand.motion.y === 'up' ? '↑ 放大' : '↓ 缩小');
  }
  if (state.hand.motion.x) {
    parts.push(state.hand.motion.x === 'left' ? '← 左转' : '→ 右转');
  }
  return { ...base, name: parts.join(' · ') };
}

function updateGestureCursor() {
  const cursor = $('#gCursor');
  if (!cursor) return;
  cursor.style.transform = `translate3d(${state.hand.cursor.x}px, ${state.hand.cursor.y}px, 0)`;
  const label = cursor.querySelector('.g-label');
  if (label) label.textContent = gestureDisplay().name;
  cursor.classList.toggle('pinch', state.hand.rawGesture === 'pinch');
  cursor.classList.toggle('hover', Boolean(state.hand.hoverEl));
}

function updateGestureReadout(gesture) {
  const meta = gestureDisplay(gesture);
  const name = $('#gestureName');
  const tip = $('#gestureTip');
  const glyph = $('#gestureGlyph');
  const barName = $('#barName');
  const barTip = $('#barTip');
  const barGlyph = $('#barGlyph');
  if (name) name.textContent = meta.name;
  if (tip) tip.textContent = meta.tip;
  if (glyph) glyph.textContent = meta.glyph;
  if (barName) barName.textContent = meta.name;
  if (barTip) barTip.textContent = meta.tip;
  if (barGlyph) barGlyph.textContent = meta.glyph;
  const badge = $('#camBadgeText');
  if (badge) badge.textContent = state.camera.ready ? `ON-DEVICE · ${state.hand.handedness || 'HAND'}` : 'LOCAL ONLY';
}

function updateGestureHover() {
  const x = state.hand.cursor.x;
  const y = state.hand.cursor.y;
  const openDialog = isAnyDialogOpen();
  if (openDialog && !dialogFromPoint(x, y)) {
    setHoverElement(null);
    return;
  }
  const target = document.elementFromPoint(x, y);
  if (!target) {
    setHoverElement(null);
    return;
  }
  const hit = target.closest('button, a, [data-gesture], input, textarea, select, .photo-card, .user-card, .media-tab, .theme-swatch');
  setHoverElement(hit && hit !== document.documentElement ? hit : null);
}

function setHoverElement(element) {
  if (state.hand.hoverEl === element) return;
  state.hand.hoverEl?.classList.remove('gesture-hover');
  state.hand.hoverEl = element;
  if (element) element.classList.add('gesture-hover');
}

function handlePinchStart() {
  const x = state.hand.cursor.x;
  const y = state.hand.cursor.y;
  const ripple = document.createElement('div');
  ripple.className = 'cursor-ripple';
  ripple.style.left = `${x}px`;
  ripple.style.top = `${y}px`;
  document.body.appendChild(ripple);
  setTimeout(() => ripple.remove(), 660);

  if (state.hand.hoverEl) {
    state.hand.hoverEl.click();
    return;
  }
  if (isAnyDialogOpen()) return;
  const hit = pickTree(x, y);
  if (!hit) {
    showToast('把手移到树面上再捏合，就能挂上挂饰');
    return;
  }
  placeOrnament(hit.u, hit.v, 'gesture');
}

function drawHandOverlay() {
  const ctx = $('#handCanvas')?.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  if (!state.hand.visible || !state.camera.ready) return;
  const points = state.hand.smooth.map((point) => handScreenPoint(point));
  if (!points.length) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowBlur = 12;
  ctx.shadowColor = 'rgba(255,206,112,.55)';
  for (const [a, b] of HAND_CONNECTIONS) {
    if (!points[a] || !points[b]) continue;
    ctx.beginPath();
    ctx.moveTo(points[a].x, points[a].y);
    ctx.lineTo(points[b].x, points[b].y);
    ctx.strokeStyle = 'rgba(255,216,133,.32)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.shadowBlur = 15;
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    const isTip = [4, 8, 12, 16, 20].includes(i);
    const isCursor = i === 8;
    ctx.beginPath();
    ctx.arc(point.x, point.y, isCursor ? 4 : isTip ? 2.4 : 1.6, 0, Math.PI * 2);
    ctx.fillStyle = isCursor ? 'rgba(255,244,206,.95)' : isTip ? 'rgba(255,213,128,.75)' : 'rgba(160,255,206,.6)';
    ctx.fill();
  }
  const palm = points[0];
  ctx.beginPath();
  ctx.arc(palm.x, palm.y, 28, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(103,245,179,.1)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function updateHandOverlay() {
  drawHandOverlay();
}

async function loadMediaPipe() {
  if (state.camera.mpModule) return state.camera.mpSource;
  let lastError = null;
  for (const source of MP_SOURCES) {
    let module;
    try {
      module = await Promise.race([
        import(source.module),
        timeoutAfter(source.module.startsWith('/') ? 20000 : 8000, 'MediaPipe CDN timeout'),
      ]);
      if (!module?.FilesetResolver || !module?.HandLandmarker) throw new Error('module shape');
    } catch (error) {
      lastError = error;
      console.warn('[NOËL] MediaPipe source failed:', source.module, error);
      continue;
    }
    try {
      setLoader(78, '加载手势模型 · 画面不会上传');
      const fileset = await module.FilesetResolver.forVisionTasks(source.wasm);
      for (const model of MODEL_SOURCES) {
        for (const delegate of ['GPU', 'CPU']) {
          try {
            const landmarker = await module.HandLandmarker.createFromOptions(fileset, {
              baseOptions: { modelAssetPath: model, delegate },
              runningMode: 'VIDEO',
              numHands: 1,
              minHandDetectionConfidence: 0.52,
              minHandPresenceConfidence: 0.48,
              minTrackingConfidence: 0.52,
            });
            state.camera.mpModule = module;
            state.camera.landmarker = landmarker;
            state.camera.mpSource = source;
            return { module, source, delegate };
          } catch (error) {
            lastError = error;
            console.warn('[NOËL] landmarker init failed', model, delegate, error);
          }
        }
      }
    } catch (error) {
      lastError = error;
      console.warn('[NOËL] vision fileset failed', source.wasm, error);
    }
  }
  throw lastError || new Error('手势模型加载失败');
}

function describeCameraError(error) {
  const name = error?.name || '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return '摄像头权限被拒绝。请在地址栏的权限设置里允许摄像头，然后重试。';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return '没有检测到摄像头设备。台式机可以继续用鼠标；换用手机打开同一个 HTTPS 链接就能用手势。';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return '摄像头被其他程序占用了。关掉会议/直播软件后再试。';
  }
  if (!window.isSecureContext) {
    return '当前页面不是 HTTPS（也不是 localhost），浏览器不会允许摄像头。请用 HTTPS 域名部署后分享。';
  }
  return '摄像头暂时打不开。请检查权限和设备后重试。';
}

function updateCameraUI() {
  const camera = state.camera;
  const dock = $('#gestureDock');
  const wrap = $('#camWrap');
  const button = $('#btnCamera');
  const start = $('#btnStartCamera');
  const dot = $('#camDot');
  const hint = $('#camHint');
  if (wrap) wrap.classList.toggle('ready', Boolean(camera.stream) && camera.active);
  if (dock) {
    dock.classList.toggle('active', camera.active);
    if (camera.active) {
      dock.classList.add('open');
      $('#gestureToggle')?.setAttribute('aria-expanded', 'true');
    }
  }
  document.body.classList.toggle('gesture-active', camera.active);
  if (button) {
    button.disabled = camera.loading;
    button.textContent = camera.loading ? '正在载入…' : camera.active ? '关闭手势' : '开启手势';
  }
  if (start) start.textContent = camera.active || camera.loading ? '手势已开启' : '开启手势';
  if (dot) {
    dot.className = 'dot';
    if (camera.ready) dot.classList.add('live');
    else if (camera.loading) dot.classList.add('warn');
  }
  if (hint) {
    if (camera.error) hint.textContent = camera.error;
    else if (camera.ready) hint.textContent = '只用本机算力';
    else if (camera.loading) hint.textContent = '首次约 10–30 秒';
    else hint.textContent = '点击下方开启';
  }
  if (camera.ready) updateGestureReadout(state.hand.gesture);
  else if (camera.loading) {
    const name = $('#gestureName');
    const tip = $('#gestureTip');
    const barName = $('#barName');
    const barTip = $('#barTip');
    if (name) name.textContent = '正在载入手势';
    if (tip) tip.textContent = '首次需下载约 19 MB 手势资源';
    if (barName) barName.textContent = '正在载入手势';
    if (barTip) barTip.textContent = '首次约 10–30 秒，之后走缓存';
  } else {
    const name = $('#gestureName');
    const tip = $('#gestureTip');
    const barName = $('#barName');
    const barTip = $('#barTip');
    if (name) name.textContent = '等待开启';
    if (tip) tip.textContent = '摄像头只在本机识别，不上传';
    if (barName) barName.textContent = '手势控制';
    if (barTip) barTip.textContent = '摄像头未开启 · 点击查看玩法';
  }
}

async function enableCamera() {
  const camera = state.camera;
  if (camera.active || camera.loading) {
    if (camera.active) disableCamera();
    return;
  }
  if (!window.isSecureContext) {
    showToast('摄像头需要 HTTPS 或 localhost。部署到 HTTPS 后，朋友打开链接会各自收到授权弹窗。', 5200);
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    showToast('这个浏览器不支持摄像头访问，推荐最新版 Chrome / Edge / Safari');
    return;
  }
  camera.loading = true;
  camera.error = '';
  updateCameraUI();
  openGesturePanel();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user',
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30, max: 30 },
      },
      audio: false,
    });
    camera.stream = stream;
    const video = $('#cam');
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    await video.play().catch(() => {});
    camera.active = true;
    camera.loading = true;
    updateCameraUI();
    showToast('摄像头已连接 · 正在本地载入手势模型');

    const loaded = await loadMediaPipe();
    camera.ready = true;
    camera.loading = false;
    camera.lastVideoTime = -1;
    camera.error = '';
    updateCameraUI();
    updateGestureReadout('idle');
    playChime(523.25);
    showToast(`手势已就绪（${loaded.delegate}）· 握拳聚合，张手散开，捏合点击`, 4200);
    setLoader(100, '手势就绪');
  } catch (error) {
    console.error('[NOËL] camera init failed', error);
    for (const track of camera.stream?.getTracks?.() || []) track.stop();
    camera.stream = null;
    camera.active = false;
    camera.ready = false;
    camera.loading = false;
    camera.error = describeCameraError(error);
    updateCameraUI();
    showToast(camera.error, 5600);
  }
}

function disableCamera() {
  const camera = state.camera;
  for (const track of camera.stream?.getTracks?.() || []) track.stop();
  camera.stream = null;
  camera.active = false;
  camera.ready = false;
  camera.loading = false;
  camera.lastVideoTime = -1;
  camera.error = '';
  try { camera.landmarker?.close?.(); } catch {}
  camera.landmarker = null;
  state.hand.visible = false;
  state.hand.gesture = 'none';
  state.hand.prevGesture = 'none';
  setHandVisible(false);
  const ctx = $('#handCanvas')?.getContext('2d');
  if (ctx) ctx.clearRect(0, 0, innerWidth, innerHeight);
  updateCameraUI();
  showToast('手势已关闭，摄像头也停了');
}

function openGesturePanel() {
  const dock = $('#gestureDock');
  if (!dock) return;
  dock.classList.add('open');
  $('#gestureToggle')?.setAttribute('aria-expanded', 'true');
  closeMediaDock();
}

function closeGesturePanel() {
  const dock = $('#gestureDock');
  if (!dock) return;
  dock.classList.remove('open');
  $('#gestureToggle')?.setAttribute('aria-expanded', 'false');
}

function toggleGesturePanel() {
  const dock = $('#gestureDock');
  if (!dock) return;
  if (dock.classList.contains('open')) closeGesturePanel();
  else openGesturePanel();
}

// ---------------------------------------------------------------------------
// photo and music uploads
// ---------------------------------------------------------------------------
function ensureFileInputs() {
  if ($('#photoFileInput')) return;
  const photo = document.createElement('input');
  photo.type = 'file';
  photo.accept = 'image/jpeg,image/png,image/webp';
  photo.id = 'photoFileInput';
  photo.className = 'sr-only';
  document.body.appendChild(photo);
  photo.addEventListener('change', async () => {
    const file = photo.files?.[0];
    photo.value = '';
    if (!file) return;
    await uploadPhotoFile(file);
  });

  const music = document.createElement('input');
  music.type = 'file';
  music.accept = 'audio/mpeg,audio/ogg,audio/wav,audio/mp4,audio/x-m4a,audio/flac,audio/webm,.mp3,.ogg,.wav,.m4a,.flac,.webm';
  music.id = 'musicFileInput';
  music.className = 'sr-only';
  document.body.appendChild(music);
  music.addEventListener('change', async () => {
    const file = music.files?.[0];
    music.value = '';
    if (!file) return;
    await uploadMusicFile(file);
  });
}

async function compressImage(file) {
  if (!file.type.startsWith('image/')) throw new Error('请选择图片文件');
  if (file.size > 30 * 1024 * 1024) throw new Error('原始图片不能超过 30 MB');
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error('这张图片无法读取');
  const maxSide = 1440;
  const ratio = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * ratio));
  const height = Math.max(1, Math.round(bitmap.height * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#07100b';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  return canvas.toDataURL('image/jpeg', 0.86);
}

async function uploadPhotoFile(file) {
  if (!state.isLoggedIn || !state.isOwner) {
    showToast('登录并拥有自己的树之后，才能上传照片');
    openAuth('login');
    return;
  }
  try {
    showToast('正在压缩并上传照片…');
    const dataUrl = await compressImage(file);
    await uploadPhotoDataUrl(dataUrl, file.name || '照片');
  } catch (error) {
    showToast(error.message || '照片上传失败');
  }
}

async function uploadPhotoDataUrl(dataUrl, name) {
  if (!state.isLoggedIn || !state.isOwner) {
    openAuth('login');
    return null;
  }
  try {
    showToast('正在把照片挂到你的素材库…');
    const result = await api('/api/upload/photo', {
      method: 'POST',
      body: { data: dataUrl, name: name || '照片' },
    });
    state.photos = [result, ...state.photos];
    state.selectedPhoto = result.url;
    state.storage.used = Math.max(0, Number(state.storage.used || 0) + Number(result.size || 0));
    renderPhotos();
    openMediaDock('photos');
    showToast('照片已上传 · 到树上点击或捏合，就能挂成照片挂饰', 3800);
    return result;
  } catch (error) {
    if (error.status === 401) openAuth('login');
    showToast(error.message || '照片上传失败');
    return null;
  }
}

async function deletePhoto(photo) {
  if (!photo?.id) return;
  if (!confirm('删掉这张照片？树上用到它的挂饰也会一起移除。')) return;
  try {
    const result = await api(`/api/photos/${encodeURIComponent(photo.id)}`, { method: 'DELETE' });
    state.photos = state.photos.filter((item) => item.id !== photo.id);
    state.storage.used = Math.max(0, Number(state.storage.used || 0) - Number(photo.size || 0));
    if (state.selectedPhoto === photo.url) state.selectedPhoto = null;
    if (result.tree) {
      state.tree = { ...state.tree, ...result.tree, ornaments: result.tree.ornaments || [] };
      refreshTreeVisuals({ ornaments: true, star: false });
    }
    renderPhotos();
    showToast('照片已从素材库移除');
  } catch (error) {
    showToast(error.message || '删除失败');
  }
}

function captureCameraPhoto() {
  if (!state.camera.active || !state.camera.stream) {
    showToast('先开启手势/摄像头，才能拍一张带进树里的照片');
    openGesturePanel();
    return;
  }
  if (!state.isLoggedIn || !state.isOwner) {
    showToast('登录并拥有自己的树之后，才能保存照片');
    openAuth('login');
    return;
  }
  const video = $('#cam');
  if (!video || video.readyState < 2) {
    showToast('摄像头还在准备，稍等一下');
    return;
  }
  const width = 900;
  const height = 675;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.translate(width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, width, height);
  ctx.restore();
  const vignette = ctx.createRadialGradient(width / 2, height / 2, height * 0.2, width / 2, height / 2, width * 0.72);
  vignette.addColorStop(0, 'rgba(2,6,4,0)');
  vignette.addColorStop(1, 'rgba(2,6,4,.38)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = 'rgba(255,225,170,.72)';
  ctx.font = '600 18px "PingFang SC", "Microsoft YaHei", serif';
  ctx.fillText('NOËL · 2026', 28, height - 28);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
  uploadPhotoDataUrl(dataUrl, `手势合影-${new Date().toISOString().slice(0, 10)}.jpg`);
}

async function uploadMusicFile(file) {
  if (!state.isLoggedIn || !state.isOwner) {
    showToast('登录并拥有自己的树之后，才能上传配乐');
    openAuth('login');
    return;
  }
  if (!file.type.startsWith('audio/') && !/\.(mp3|ogg|wav|m4a|flac|webm)$/i.test(file.name)) {
    showToast('请选择 MP3 / OGG / WAV / M4A / FLAC 音频');
    return;
  }
  if (file.size > 12 * 1024 * 1024) {
    showToast('音乐不能超过 12 MB');
    return;
  }
  showToast('正在上传配乐，别关掉页面…');
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('音乐读取失败'));
      reader.readAsDataURL(file);
    });
    const title = file.name.replace(/\.[^.]+$/, '').slice(0, 60) || '我的圣诞歌';
    const result = await api('/api/upload/music', {
      method: 'POST',
      body: { data: dataUrl, title },
    });
    const oldSize = Number(state.music?.size || 0);
    state.music = result;
    state.storage.used = Math.max(0, Number(state.storage.used || 0) - oldSize + Number(result.size || 0));
    setAudioSource(result.url);
    renderPhotos();
    renderMusic();
    openMediaDock('music');
    showToast('配乐上传成功 · 每位来客点击播放都能听见', 3600);
  } catch (error) {
    if (error.status === 401) openAuth('login');
    showToast(error.message || '音乐上传失败');
  }
}

async function deleteMusic() {
  if (!confirm('删掉这首配乐？')) return;
  try {
    await api('/api/music', { method: 'DELETE' });
    state.storage.used = Math.max(0, Number(state.storage.used || 0) - Number(state.music?.size || 0));
    state.music = null;
    renderPhotos();
    if (state.audio) {
      state.audio.pause();
      state.audio.removeAttribute('src');
      state.audio.load();
    }
    renderMusic();
    showToast('配乐已移除');
  } catch (error) {
    showToast(error.message || '删除配乐失败');
  }
}

function setAudioSource(url) {
  const audio = ensureAudioElement();
  const absolute = new URL(url, location.origin).href;
  if (audio.src !== absolute) {
    audio.src = url;
    audio.load();
  }
}

// ---------------------------------------------------------------------------
// profile / view rendering
// ---------------------------------------------------------------------------
function normalizeTree(raw) {
  const tree = { ...DEFAULT_TREE, ...(raw || {}) };
  tree.ornaments = Array.isArray(raw?.ornaments) ? raw.ornaments : [];
  tree.glow = clamp(Number(tree.glow) || DEFAULT_TREE.glow, 0.15, 1);
  tree.snow = clamp(Number(tree.snow) || 0, 0, 1);
  return tree;
}

function guestProfile(tree) {
  return {
    user: null,
    tree: normalizeTree(tree || DEFAULT_TREE),
    music: null,
    blessings: [],
    stats: { blessingCount: 0, photoCount: 0, memberSince: null },
    isOwner: false,
    sharePath: '/',
  };
}

function applyProfile(profile, meData) {
  const previousKey = state.profile?.user?.username || 'guest';
  const nextKey = profile?.user?.username || 'guest';
  clearTimeout(state.saveTimer);
  state.saveDirty = false;
  state.me = meData?.user || null;
  state.meData = meData || null;
  state.isLoggedIn = Boolean(state.me);
  state.profile = profile;
  state.isOwner = Boolean(profile?.user && state.me &&
    profile.user.username.toLowerCase() === state.me.username.toLowerCase());
  state.tree = normalizeTree(profile?.tree);
  state.photos = state.isOwner ? (meData?.photos || []) : [];
  state.storage = meData?.storage || { used: 0, limit: 120 * 1024 * 1024 };
  state.music = profile?.music || null;
  state.blessings = profile?.blessings || [];
  state.routeUser = parseRoute();
  if (!state.isOwner) state.selectedPhoto = null;

  if (previousKey !== nextKey) {
    sceneState.starLit = false;
    state.starLit = false;
    sceneState.starPower = 0.12;
    sceneState.mix = 0;
    sceneState.mixTarget = 0;
    state.snowStorm = false;
    const snowCanvas = $('#snowFx');
    if (snowCanvas) snowCanvas.style.opacity = '0';
  }

  if (sceneState.sceneReady) {
    state.tree.glow = state.tree.glow ?? DEFAULT_TREE.glow;
    applyTheme(THEMES[state.tree.theme] || THEMES.emerald);
    buildStar();
    buildOrnaments();
    buildWishes();
    if (sceneState.particleUniforms) sceneState.particleUniforms.uGlow.value = state.tree.glow;
    sceneState.snowLevel = state.tree.snow;
  }

  if (state.music?.url) {
    setAudioSource(state.music.url);
  } else if (state.audio) {
    state.audio.pause();
    state.audio.removeAttribute('src');
    state.audio.load();
  }

  renderTopbar();
  renderIdentity();
  renderPhotos();
  renderMusic();
  renderStudio();
  updateShareHint();
  document.title = profile?.user
    ? `${profile.user.displayName}的星愿树 · NOËL`
    : 'NOËL · 星愿圣诞树';

  if (state.pendingBless && state.isLoggedIn && profile?.user) {
    state.pendingBless = false;
    setTimeout(() => openBlessDialog(), 280);
  }
}

function renderTopbar() {
  const name = $('#topName');
  const sub = $('#topSub');
  const avatar = $('#topAvatar');
  if (!name || !sub || !avatar) return;
  if (state.isLoggedIn && state.me) {
    name.textContent = state.me.displayName;
    sub.textContent = state.isOwner ? '我的星愿树' : `登录中 · @${state.me.username}`;
    avatar.textContent = initials(state.me.displayName);
    avatar.style.setProperty('--av', avatarStyle(state.me.username));
  } else {
    name.textContent = '访客';
    sub.textContent = '登录后保存心愿';
    avatar.textContent = '访';
    avatar.style.background = 'linear-gradient(145deg,#35443b,#7c9082)';
  }
  const pc = $('#profileChip');
  if (pc) pc.setAttribute('aria-label', state.isLoggedIn ? '账户菜单' : '登录或注册');
}

function setOwnerCollapsed(collapsed) {
  state.ownerCollapsed = Boolean(collapsed);
  const card = $('#ownerCard');
  const button = $('#ownerToggle');
  if (card) card.classList.toggle('collapsed', state.ownerCollapsed);
  if (button) {
    button.setAttribute('aria-expanded', String(!state.ownerCollapsed));
    button.setAttribute('aria-label', state.ownerCollapsed ? '展开名片' : '收起名片');
  }
}

function toggleOwnerCard() {
  state.ownerCollapsedTouched = true;
  setOwnerCollapsed(!state.ownerCollapsed);
}

function renderIdentity() {
  const profile = state.profile;
  const welcome = $('#welcomeCard');
  const owner = $('#ownerCard');
  if (!profile?.user) {
    welcome?.classList.remove('is-hidden');
    owner?.classList.add('is-hidden');
    return;
  }
  welcome?.classList.add('is-hidden');
  owner?.classList.remove('is-hidden');
  const display = profile.user.displayName;
  const username = profile.user.username;
  const avatar = $('#ownerAvatar');
  if (avatar) {
    avatar.textContent = initials(display);
    avatar.style.setProperty('--av', avatarStyle(username));
  }
  const name = $('#ownerName');
  if (name) name.textContent = display;
  const handle = $('#ownerHandle');
  if (handle) {
    const badge = state.isOwner ? '你的树' : '访客拜访';
    handle.innerHTML = `@${escapeHtml(username)} <span class="live"><i class="dot live"></i>${badge}</span>`;
  }
  const tagline = $('#ownerTagline');
  if (tagline) tagline.textContent = profile.tree?.tagline || DEFAULT_TREE.tagline;
  const stats = profile.stats || {};
  const statBlessings = $('#statBlessings');
  const statPhotos = $('#statPhotos');
  const statSince = $('#statSince');
  if (statBlessings) statBlessings.textContent = String(stats.blessingCount ?? 0);
  if (statPhotos) statPhotos.textContent = String(stats.photoCount ?? 0);
  if (statSince) statSince.textContent = formatYear(stats.memberSince);
  const blessLabel = $('#blessBtnLabel');
  const blessingCount = Number(stats.blessingCount || 0);
  if (blessLabel) {
    blessLabel.textContent = !state.isLoggedIn
      ? '登录后写祝福'
      : state.isOwner
        ? `祝福墙 · ${blessingCount} 条`
        : `祝福墙 · 给 ${display} 留言`;
  }
  const btnStudio = $('#btnOpenStudio');
  if (btnStudio) btnStudio.classList.toggle('is-hidden', !state.isOwner);
  const shareCard = $('#btnShareCard');
  if (shareCard) shareCard.classList.toggle('is-hidden', false);
  if (state.ownerCollapsed === null) state.ownerCollapsed = innerWidth <= 900;
  setOwnerCollapsed(state.ownerCollapsed);
}

function renderPhotos() {
  const content = $('#photoContent');
  const badge = $('#photoBadge');
  const hint = $('#photoHint');
  if (!content) return;
  const used = (state.tree.ornaments || []).filter((item) => item.type === 'photo' && item.url);
  const library = state.isOwner ? state.photos : used.map((item, index) => ({
    id: `used-${index}`,
    url: item.url,
    name: '挂在树上的照片',
    readOnly: true,
  }));
  if (badge) badge.textContent = String(library.length);
  const storageUsed = Number(state.storage?.used || 0);
  const storageLimit = Number(state.storage?.limit || 0);
  if (hint) {
    hint.textContent = state.isOwner
      ? `${formatBytes(storageUsed)} / ${formatBytes(storageLimit)} · 选中后捏合挂上树`
      : '主人挂上树的照片';
  }
  if (!library.length) {
    content.innerHTML = `
      <div class="empty"><b>${state.isOwner ? '还没有照片' : '这棵树还没有照片'}</b>${
        state.isOwner
          ? '上传一张照片，它会变成树上的小相框。也可以用摄像头拍一张。'
          : '等主人上传第一张照片，或者去星愿广场逛逛。'
      }</div>
      ${state.isOwner ? `<div class="upload-row">
        <button class="btn primary" data-photo-action="upload" type="button">${svgIcon('upload')}上传照片</button>
        <button class="btn" data-photo-action="snap" type="button">${svgIcon('camera')}拍一张</button>
      </div>` : ''}
    `;
    return;
  }
  content.innerHTML = `
    <div class="photo-grid">
      ${library.map((photo) => `
        <div class="photo-card ${state.selectedPhoto === photo.url ? 'selected' : ''}" data-photo-url="${escapeHtml(photo.url)}" ${photo.id ? `data-photo-id="${escapeHtml(photo.id)}"` : ''} role="button" tabindex="0" aria-label="${escapeHtml(photo.name || '照片')}">
          <img src="${escapeHtml(photo.url)}" alt="${escapeHtml(photo.name || '照片')}" loading="lazy">
          ${state.isOwner && !photo.readOnly ? `<button class="del" data-delete-photo="${escapeHtml(photo.id)}" type="button" aria-label="删除照片">${svgIcon('trash')}</button>` : ''}
        </div>
      `).join('')}
    </div>
    ${state.isOwner ? `<div class="upload-row">
      <button class="btn primary" data-photo-action="upload" type="button">${svgIcon('upload')}上传照片</button>
      <button class="btn" data-photo-action="snap" type="button">${svgIcon('camera')}拍一张</button>
    </div>` : `<div class="visitor-note"><b>小提示：</b>登录后你也能拥有自己的树，上传照片并用捏合动作挂上去。</div>`}
  `;
}

function renderMusic() {
  const content = $('#musicContent');
  if (!content) return;
  if (!state.music?.url) {
    content.innerHTML = `
      <div class="empty"><b>还没有配乐</b>${
        state.isOwner
          ? '给你的树挑一首歌。访客点开页面后点播放，就能和你听见同一段旋律。'
          : '这棵树还没有主人留下的歌，安静地亮着。'
      }</div>
      ${state.isOwner ? `<div class="upload-row" style="grid-template-columns:1fr">
        <button class="btn primary" data-music-action="upload" type="button">${svgIcon('upload')}上传一首歌</button>
      </div>` : ''}
    `;
    return;
  }
  const title = state.music.title || '圣诞配乐';
  content.innerHTML = `
    <div class="music-box">
      <div class="music-cover">
        <div class="music-title"><b>${escapeHtml(title)}</b><small>NOW PLAYING · LOCAL WISH</small></div>
      </div>
      <div class="player-row">
        <button class="play-btn" data-music-action="play" type="button" aria-label="播放或暂停">${svgIcon('play')}</button>
        <div class="audio-track">
          <div class="seek" role="slider" aria-label="播放进度" tabindex="0"><i></i></div>
          <div class="audio-meta"><span id="audioCurrent">0:00</span><span id="audioTotal">--:--</span></div>
        </div>
      </div>
      ${state.isOwner ? `<div class="music-actions">
        <button class="btn" data-music-action="upload" type="button">${svgIcon('upload')}更换</button>
        <button class="btn danger" data-music-action="delete" type="button">${svgIcon('trash')}删除</button>
      </div>` : `<div class="visitor-note"><b>这是主人的歌。</b>点击播放；浏览器可能要求你先点一下页面才能出声。</div>`}
      <div class="music-hint">音乐只在你点击后播放，不会自动响起。音量可以用设备控制。</div>
    </div>
  `;
  updateAudioProgress();
  updateMusicPlayIcon();
}

function updateMusicPlayIcon() {
  const audio = state.audio;
  const button = $('[data-music-action="play"]');
  if (!button) return;
  button.innerHTML = audio && !audio.paused ? svgIcon('pause') : svgIcon('play');
}

function renderStudio() {
  const ownerPanel = $('#studioOwner');
  const visitorPanel = $('#studioVisitor');
  if (!ownerPanel || !visitorPanel) return;
  const isOwner = state.isOwner;
  ownerPanel.classList.toggle('is-hidden', !isOwner);
  visitorPanel.classList.toggle('is-hidden', isOwner);
  const visitorName = $('#visitorOwnerName');
  if (visitorName) {
    visitorName.textContent = state.profile?.user
      ? (state.isOwner ? '你自己的树' : `${state.profile.user.displayName} 的树`)
      : '尚未登录';
  }
  if (!isOwner) return;

  const themeGrid = $('#themeGrid');
  if (themeGrid) {
    themeGrid.innerHTML = Object.entries(THEMES).map(([key, theme]) => `
      <button class="theme-swatch ${state.tree.theme === key ? 'active' : ''}" data-theme="${key}" type="button" aria-label="${escapeHtml(theme.label)}">
        <span class="tsw" style="background:${theme.css};color:${theme.css}"></span>
        <span>${escapeHtml(theme.short)}</span>
      </button>
    `).join('');
  }
  const ornamentGrid = $('#ornamentGrid');
  if (ornamentGrid) {
    ornamentGrid.innerHTML = Object.entries(ORNAMENT_STYLES).map(([key, item]) => `
      <button class="seg-btn ${state.tree.ornamentStyle === key ? 'active' : ''}" data-ornament="${key}" type="button">
        <span class="sg">${item.glyph}</span>${escapeHtml(item.label)}
      </button>
    `).join('');
  }
  const topperGrid = $('#topperGrid');
  if (topperGrid) {
    topperGrid.innerHTML = Object.entries(TOPPERS).map(([key, item]) => `
      <button class="seg-btn ${state.tree.topper === key ? 'active' : ''}" data-topper="${key}" type="button">
        <span class="sg">${item.glyph}</span>${escapeHtml(item.label)}
      </button>
    `).join('');
  }
  const fireworkGrid = $('#fireworkGrid');
  if (fireworkGrid) {
    fireworkGrid.innerHTML = Object.entries(FIREWORK_STYLES).map(([key, item]) => `
      <button class="theme-swatch ${state.tree.fireworkStyle === key ? 'active' : ''}" data-firework="${key}" type="button" aria-label="${escapeHtml(item.label)}烟花">
        <span class="tsw" style="background:conic-gradient(${item.colors.slice(0, 4).join(',')})"></span>
        <span>${escapeHtml(item.label)}</span>
      </button>
    `).join('');
  }
  const glow = $('#glowRange');
  const snow = $('#snowRange');
  if (glow) glow.value = String(Math.round(state.tree.glow * 100));
  if (snow) snow.value = String(Math.round(state.tree.snow * 100));
  const glowVal = $('#glowVal');
  const snowVal = $('#snowVal');
  if (glowVal) glowVal.textContent = `${Math.round(state.tree.glow * 100)}%`;
  if (snowVal) snowVal.textContent = `${Math.round(state.tree.snow * 100)}%`;
  const tagline = $('#taglineInput');
  if (tagline && document.activeElement !== tagline) tagline.value = state.tree.tagline || '';
}

function updateShareHint(pathOverride = null) {
  const override = typeof pathOverride === 'string' ? pathOverride : '';
  let path = override || '/';
  if (!override) {
    if (state.profile?.sharePath) path = state.profile.sharePath;
    else if (state.profile?.user) path = `/u/${state.profile.user.username}`;
  }
  const url = new URL(path, location.origin).href;
  const hint = $('#shareHint');
  if (hint) hint.textContent = url;
  const shareUrl = $('#shareUrl');
  if (shareUrl) shareUrl.textContent = url;
}

// ---------------------------------------------------------------------------
// save tree
// ---------------------------------------------------------------------------
function updateSaveState(text) {
  const node = $('#saveStateText');
  if (node) node.textContent = text;
}

function scheduleSave(delay = 650) {
  if (!state.isOwner) return;
  state.saveDirty = true;
  updateSaveState('有未保存的更改 · 正在等你');
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(() => saveTree(), delay);
}

async function saveTree() {
  if (!state.isOwner) {
    showToast('这是别人的树，不能保存到这里');
    return false;
  }
  if (state.saving) {
    state.saveDirty = true;
    return false;
  }
  clearTimeout(state.saveTimer);
  state.saving = true;
  state.saveDirty = false;
  updateSaveState('正在把装饰挂稳…');
  try {
    const result = await api('/api/tree', { method: 'PUT', body: { tree: state.tree } });
    if (result.tree) {
      state.tree = normalizeTree(result.tree);
      renderStudio();
      refreshTreeVisuals({ ornaments: true, star: false });
    }
    updateSaveState('已保存 · 这棵树会等朋友来');
    showToast('装饰已保存');
    return true;
  } catch (error) {
    state.saveDirty = true;
    updateSaveState('保存失败，再试一次');
    if (error.status === 401) openAuth('login');
    else showToast(error.message || '保存失败');
    return false;
  } finally {
    state.saving = false;
    if (state.saveDirty) scheduleSave(1200);
  }
}

// ---------------------------------------------------------------------------
// route loading
// ---------------------------------------------------------------------------
let routeSeq = 0;
let loaderHidden = false;

async function loadRoute() {
  const seq = ++routeSeq;
  const route = parseRoute();
  state.routeUser = route;
  try {
    const meData = await api('/api/me');
    if (seq !== routeSeq) return;
    let profile = null;
    if (route) {
      try {
        profile = await api(`/api/users/${encodeURIComponent(route)}`);
      } catch (error) {
        if (error.status === 404) {
          showToast('这棵圣诞树还不存在，先看看默认的星愿树吧');
          history.replaceState({}, '', '/');
          profile = meData.user
            ? await api(`/api/users/${encodeURIComponent(meData.user.username)}`)
            : guestProfile(meData.tree);
        } else {
          throw error;
        }
      }
    } else if (meData.user) {
      profile = await api(`/api/users/${encodeURIComponent(meData.user.username)}`);
    } else {
      profile = guestProfile(meData.tree);
    }
    if (seq !== routeSeq) return;
    applyProfile(profile, meData);
  } catch (error) {
    console.error('[NOËL] route failed', error);
    if (seq !== routeSeq) return;
    applyProfile(guestProfile(state.tree), { user: null, tree: state.tree, photos: [] });
    showToast(error.message || '页面数据加载失败，稍后刷新看看');
  } finally {
    if (!loaderHidden) {
      loaderHidden = true;
      setLoader(100, '星星已经亮起');
      await sleep(420);
      hideLoader();
    }
  }
}

function navigateTo(path) {
  if (location.pathname === path) {
    loadRoute();
    return;
  }
  history.pushState({}, '', path);
  loadRoute();
}

function navigateToUser(username) {
  if (!username) return;
  closeAllDialogs();
  navigateTo(`/u/${username}`);
}

// ---------------------------------------------------------------------------
// auth
// ---------------------------------------------------------------------------
let authMode = 'login';

function openAuth(mode = 'login') {
  authMode = mode;
  switchAuthTab(mode);
  const error = $('#authError');
  if (error) {
    error.textContent = '';
    error.classList.remove('show');
  }
  const password = $('#authPassword');
  if (password) password.value = '';
  openDialog('authDialog');
  setTimeout(() => $('#authUsername')?.focus(), 120);
}

function switchAuthTab(mode) {
  authMode = mode;
  $$('.auth-tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.authTab === mode));
  const field = $('#displayNameField');
  field?.classList.toggle('is-hidden', mode !== 'register');
  const submit = $('#authSubmit');
  if (submit) submit.textContent = mode === 'register' ? '注册并种下我的树' : '登录并点灯';
  const password = $('#authPassword');
  if (password) password.autocomplete = mode === 'register' ? 'new-password' : 'current-password';
}

async function submitAuth(event) {
  event.preventDefault();
  const errorNode = $('#authError');
  const submit = $('#authSubmit');
  const username = $('#authUsername').value.trim().toLowerCase();
  const displayName = $('#authDisplayName').value.trim();
  const password = $('#authPassword').value;
  const fail = (message) => {
    if (errorNode) {
      errorNode.textContent = message;
      errorNode.classList.add('show');
    }
    submit.disabled = false;
  };
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    fail('用户名需为 3-20 位小写字母、数字或下划线');
    return;
  }
  if (password.length < 8) {
    fail('密码至少 8 位');
    return;
  }
  if (authMode === 'register' && !displayName) {
    fail('请给自己起一个昵称');
    return;
  }
  submit.disabled = true;
  if (errorNode) errorNode.classList.remove('show');
  try {
    const result = await api(authMode === 'register' ? '/api/register' : '/api/login', {
      method: 'POST',
      body: authMode === 'register'
        ? { username, displayName, password }
        : { username, password },
    });
    state.me = result.user;
    state.meData = result;
    closeDialog('authDialog');
    showToast(authMode === 'register' ? '你的树已经种下 · 去挂第一颗星星吧' : '欢迎回来，树一直亮着');
    await loadRoute();
  } catch (error) {
    fail(error.message || '登录失败');
  } finally {
    submit.disabled = false;
  }
}

async function logout() {
  try {
    await api('/api/logout', { method: 'POST' });
  } catch {
    // Even if the request fails, clear the local view.
  }
  closeDialog('accountDialog');
  state.me = null;
  state.meData = null;
  state.profile = null;
  state.isOwner = false;
  state.isLoggedIn = false;
  state.selectedPhoto = null;
  history.replaceState({}, '', '/');
  await loadRoute();
  showToast('已退出登录 · 欢迎随时回来');
}

function openAccountDialog() {
  if (!state.isLoggedIn || !state.profile?.user) {
    openAuth('login');
    return;
  }
  $('#accountDialog')?.remove();
  const me = state.me;
  const ownPath = `/u/${me.username}`;
  const dialog = document.createElement('div');
  dialog.id = 'accountDialog';
  dialog.className = 'modal';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.innerHTML = `
    <div class="dialog-card">
      <div class="dialog-head">
        <div><h2>${escapeHtml(me.displayName)}</h2><p>@${escapeHtml(me.username)} · 已经挂上树</p></div>
        <button class="dialog-close" data-close-dialog type="button" aria-label="关闭">${svgIcon('close')}</button>
      </div>
      <div class="dialog-body">
        <div class="owner-head" style="margin-bottom:20px">
          <div class="avatar" style="--av:${avatarStyle(me.username)}">${escapeHtml(initials(me.displayName))}</div>
          <div class="owner-head-copy"><h2 style="font-size:24px">${escapeHtml(me.displayName)}</h2><p class="handle">@${escapeHtml(me.username)}</p></div>
        </div>
        <div class="share-preview"><div class="share-url">${escapeHtml(new URL(ownPath, location.origin).href)}</div></div>
        <div class="share-actions">
          <button class="btn primary" data-account-action="mine" type="button">回到我的树</button>
          <button class="btn" data-account-action="share" type="button">分享给朋友</button>
          <button class="btn danger" data-account-action="logout" type="button">退出登录</button>
        </div>
        <div class="share-note" style="margin-top:16px">摄像头只在你自己打开的手势面板里工作；别人访问你的树时，看到的是你主动上传的照片、配乐和祝福。</div>
      </div>
    </div>
  `;
  document.body.appendChild(dialog);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) closeDialog(dialog);
    const close = event.target.closest('[data-close-dialog]');
    if (close) closeDialog(dialog);
    const action = event.target.closest('[data-account-action]')?.dataset.accountAction;
    if (action === 'mine') {
      closeDialog(dialog);
      navigateTo('/');
    } else if (action === 'share') {
      closeDialog(dialog);
      openShareDialog(ownPath);
    } else if (action === 'logout') {
      logout();
    }
  });
  openDialog(dialog);
}

// ---------------------------------------------------------------------------
// blessings
// ---------------------------------------------------------------------------
function renderBlessCompose() {
  const mount = $('#blessComposeMount');
  if (!mount) return;
  if (!state.isLoggedIn) {
    mount.innerHTML = `<div class="login-prompt">登录后，你的祝福会变成树上的一盏小灯，也会留在主人的祝福墙里。<br><button class="btn primary sm" id="blessLogin" type="button">登录 / 注册</button></div>`;
    $('#blessLogin')?.addEventListener('click', () => {
      state.pendingBless = true;
      closeDialog('blessDialog');
      openAuth('login');
    });
    return;
  }
  mount.innerHTML = `
    <form class="bless-compose" id="blessForm">
      <textarea class="textarea" id="blessText" maxlength="200" placeholder="写一句给 ${escapeHtml(state.profile?.user?.displayName || '这棵树')} 的话…"></textarea>
      <div class="compose-foot"><span class="char-count" id="blessCount">0 / 200</span><button class="btn primary sm" id="blessSubmit" type="submit">挂上祝福</button></div>
    </form>
  `;
  const textarea = $('#blessText');
  const count = $('#blessCount');
  textarea?.addEventListener('input', () => {
    if (count) count.textContent = `${textarea.value.length} / 200`;
  });
  $('#blessForm')?.addEventListener('submit', submitBlessing);
  setTimeout(() => textarea?.focus(), 150);
}

function renderWishList() {
  const list = $('#wishList');
  if (!list) return;
  const heading = `<div class="setting-label" style="margin:4px 0 8px"><b>这棵树收到的祝福</b><small>${state.blessings.length} WISHES</small></div>`;
  if (!state.blessings.length) {
    list.innerHTML = `${heading}<div class="empty"><b>还没有祝福</b>成为第一个把心愿挂到这里的人吧。</div>`;
    return;
  }
  list.innerHTML = heading + state.blessings.map((wish) => `
    <article class="wish">
      <div class="wish-top">
        <div class="wish-author">
          <span class="avatar" style="--av:${avatarStyle(wish.authorUsername || wish.authorName)}">${escapeHtml(initials(wish.authorName))}</span>
          <span>${escapeHtml(wish.authorName)}</span>
        </div>
        <span class="wish-time">${escapeHtml(formatTime(wish.createdAt))}</span>
      </div>
      <p class="wish-text">${escapeHtml(wish.text)}</p>
      ${wish.canDelete ? `<button class="wish-del" data-delete-blessing="${wish.id}" type="button">删除</button>` : ''}
    </article>
  `).join('');
}

function openBlessDialog() {
  if (!state.profile?.user) {
    showToast('先登录或打开一棵朋友的树吧');
    return;
  }
  const isSelf = state.isOwner;
  const ownerName = state.profile.user.displayName;
  const title = $('#blessTitle');
  const subtitle = $('#blessSubtitle');
  if (title) title.textContent = isSelf ? '祝福墙 · 我的树' : `祝福墙 · 给 ${ownerName} 留言`;
  if (subtitle) subtitle.textContent = isSelf
    ? '下面是你收到的所有祝福；也可以给自己或来客再写一句。'
    : '写下的祝福会变成树上的一盏小灯，也会留在这面公开的祝福墙上。';
  renderBlessCompose();
  renderWishList();
  openDialog('blessDialog');
}

async function submitBlessing(event) {
  event.preventDefault();
  if (!state.isLoggedIn) {
    openAuth('login');
    return;
  }
  const textarea = $('#blessText');
  const button = $('#blessSubmit');
  const text = textarea?.value.trim() || '';
  if (!text) {
    showToast('写一句祝福再挂上去吧');
    textarea?.focus();
    return;
  }
  button.disabled = true;
  button.textContent = '正在挂上去…';
  try {
    const result = await api(`/api/users/${encodeURIComponent(state.profile.user.username)}/blessings`, {
      method: 'POST',
      body: { text },
    });
    state.blessings.unshift({ ...result, canDelete: true });
    if (state.profile.stats) state.profile.stats.blessingCount = (state.profile.stats.blessingCount || 0) + 1;
    textarea.value = '';
    const count = $('#blessCount');
    if (count) count.textContent = '0 / 200';
    renderWishList();
    renderIdentity();
    buildWishes();
    triggerExplosion(new THREE.Vector3((Math.random() - 0.5) * 4, 4.4, 1.2), true);
    sceneState.starPower = 1;
    playChime(783.99);
    showToast('祝福挂上去了 · 树上多了一盏灯');
  } catch (error) {
    if (error.status === 401) openAuth('login');
    else showToast(error.message || '祝福没有挂上去，再试一次');
  } finally {
    button.disabled = false;
    button.textContent = '挂上祝福';
  }
}

async function deleteBlessing(id) {
  if (!confirm('把这条祝福从树上取下来？')) return;
  try {
    await api(`/api/blessings/${id}`, { method: 'DELETE' });
    state.blessings = state.blessings.filter((wish) => wish.id !== id);
    if (state.profile.stats) state.profile.stats.blessingCount = Math.max(0, (state.profile.stats.blessingCount || 1) - 1);
    renderWishList();
    renderIdentity();
    buildWishes();
    showToast('祝福已取下');
  } catch (error) {
    showToast(error.message || '删除失败');
  }
}

// ---------------------------------------------------------------------------
// plaza, share, fullscreen
// ---------------------------------------------------------------------------
async function openPlaza() {
  openDialog('plazaDialog');
  const grid = $('#plazaGrid');
  const feed = $('#feedList');
  if (grid) grid.innerHTML = `<div class="empty">正在看看还有谁亮着灯…</div>`;
  if (feed) feed.innerHTML = '';
  try {
    const [usersData, feedData] = await Promise.all([
      api('/api/users'),
      api('/api/feed'),
    ]);
    state.lastPlaza = { users: usersData.users || [], feed: feedData.blessings || [] };
    renderPlaza();
  } catch (error) {
    if (grid) grid.innerHTML = `<div class="empty"><b>广场暂时没有信号</b>${escapeHtml(error.message || '稍后再试')}</div>`;
  }
}

function renderPlaza() {
  const grid = $('#plazaGrid');
  const feed = $('#feedList');
  if (!grid || !feed || !state.lastPlaza) return;
  const users = state.lastPlaza.users;
  const others = users.filter((user) => !state.me || user.username !== state.me.username);
  const aloneNote = state.me && !others.length
    ? `<div class="empty" style="grid-column:1/-1"><b>现在只有你一棵树</b>把你的主页链接发给朋友；他们打开、注册后就会出现在这里，你就能去他们的树下留祝福。<br><span style="color:var(--gold)">${escapeHtml(new URL(`/u/${state.me.username}`, location.origin).href)}</span></div>`
    : '';
  if (!users.length) {
    grid.innerHTML = `<div class="empty" style="grid-column:1/-1"><b>广场还空着</b>注册后把你的链接发出去，这里就会亮起第一棵树。</div>`;
  } else {
    grid.innerHTML = aloneNote + users.map((user) => {
      const theme = THEMES[user.theme] || THEMES.emerald;
      return `
        <button class="user-card" data-user="${escapeHtml(user.username)}" type="button">
          <div class="user-card-top">
            <span class="avatar" style="--av:${avatarStyle(user.username)}">${escapeHtml(initials(user.displayName))}</span>
            <span style="min-width:0"><b>${escapeHtml(user.displayName)}</b><small>@${escapeHtml(user.username)}</small></span>
          </div>
          <p>${escapeHtml(user.tagline || '愿你所求皆如愿')}</p>
          <div class="user-card-meta"><span class="mini-theme" style="background:${theme.css};color:${theme.css}"></span><span>${user.blessingCount || 0} 条祝福</span><span>去 TA 的树 →</span></div>
        </button>
      `;
    }).join('');
  }
  const feedItems = state.lastPlaza.feed;
  if (!feedItems.length) {
    feed.innerHTML = `<div class="empty"><b>还没有人留下祝福</b>点上面的朋友卡片进入 TA 的树，再点左侧“祝福墙”写第一句。</div>`;
  } else {
    feed.innerHTML = `<div class="setting-label" style="margin-top:8px"><b>最近的星愿</b><small>RECENT WISHES</small></div>` +
      feedItems.slice(0, 8).map((item) => `
        <div class="feed-item"><b>${escapeHtml(item.authorName)}</b> 对 <b>${escapeHtml(item.ownerName)}</b> 说：${escapeHtml(item.text)}<small>${escapeHtml(formatTime(item.createdAt))}</small></div>
      `).join('');
  }
}

function openShareDialog(pathOverride = null) {
  updateShareHint(pathOverride);
  const nativeButton = $('#btnNativeShare');
  if (nativeButton) nativeButton.style.display = navigator.share ? '' : 'none';
  openDialog('shareDialog');
}

async function copyShareLink() {
  const url = $('#shareUrl')?.textContent || `${location.origin}/`;
  const ok = await copyText(url);
  showToast(ok ? '链接已复制 · 发给朋友，等他们来挂祝福' : '复制失败，请手动选中链接');
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const input = document.createElement('textarea');
      input.value = text;
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      const ok = document.execCommand('copy');
      input.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

async function nativeShare() {
  const url = $('#shareUrl')?.textContent || `${location.origin}/`;
  if (!navigator.share) return;
  try {
    await navigator.share({
      title: '来我的星愿圣诞树挂一句祝福',
      text: '用手势点亮一棵圣诞树，也给我留一句祝福吧。',
      url,
    });
  } catch {
    // The user cancelled the share sheet.
  }
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    const root = document.documentElement;
    const request = root.requestFullscreen || root.webkitRequestFullscreen;
    request?.call(root)?.catch?.(() => showToast('这个浏览器不支持全屏，可以按 F11'));
  } else {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    exit?.call(document)?.catch?.(() => {});
  }
}

function updateFullscreenIcon() {
  const icon = $('#fsIcon');
  if (!icon) return;
  icon.innerHTML = document.fullscreenElement
    ? '<path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5"/>'
    : '<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>';
}

// ---------------------------------------------------------------------------
// media docks and studio panels
// ---------------------------------------------------------------------------
function openMediaDock(tab) {
  const dock = $('#mediaDock');
  if (!dock) return;
  dock.classList.add('open');
  $('#mediaToggle')?.setAttribute('aria-expanded', 'true');
  if (tab) selectMediaTab(tab);
  closeGesturePanel();
}

function closeMediaDock() {
  const dock = $('#mediaDock');
  if (!dock) return;
  dock.classList.remove('open');
  $('#mediaToggle')?.setAttribute('aria-expanded', 'false');
}

function toggleMediaDock() {
  const dock = $('#mediaDock');
  if (!dock) return;
  if (dock.classList.contains('open')) closeMediaDock();
  else openMediaDock();
}

function selectMediaTab(tab) {
  $$('.media-tab').forEach((button) => button.classList.toggle('active', button.dataset.mediaTab === tab));
  $$('.media-panel').forEach((panel) => panel.classList.toggle('active', panel.dataset.mediaPanel === tab));
}

function openStudio() {
  const studio = $('#studio');
  if (!studio) return;
  studio.classList.add('open');
  document.body.classList.add('studio-open');
  closeMediaDock();
  closeGesturePanel();
}

function closeStudio() {
  $('#studio')?.classList.remove('open');
  document.body.classList.remove('studio-open');
}

function toggleStudio() {
  const studio = $('#studio');
  if (!studio) return;
  if (studio.classList.contains('open')) closeStudio();
  else openStudio();
}

function openHelp() {
  openDialog('helpDialog');
}

// ---------------------------------------------------------------------------
// event wiring
// ---------------------------------------------------------------------------
function bindGlobalEvents() {
  ensureFileInputs();
  $('#brandHome')?.addEventListener('click', (event) => {
    event.preventDefault();
    navigateTo('/');
  });
  $('#btnPlaza')?.addEventListener('click', openPlaza);
  $('#btnPlazaCard')?.addEventListener('click', openPlaza);
  $('#btnPlazaWelcome')?.addEventListener('click', openPlaza);
  $('#btnShareTop')?.addEventListener('click', openShareDialog);
  $('#btnShareCard')?.addEventListener('click', openShareDialog);
  $('#btnFullscreen')?.addEventListener('click', toggleFullscreen);
  $('#btnHelp')?.addEventListener('click', openHelp);
  document.addEventListener('fullscreenchange', updateFullscreenIcon);
  document.addEventListener('webkitfullscreenchange', updateFullscreenIcon);
  $('#profileChip')?.addEventListener('click', () => {
    if (state.isLoggedIn) openAccountDialog();
    else openAuth('login');
  });
  $('#btnOpenAuth')?.addEventListener('click', () => openAuth('login'));
  $('#btnStartCamera')?.addEventListener('click', () => {
    if (state.camera.active) openGesturePanel();
    else enableCamera();
  });
  $('#btnCamera')?.addEventListener('click', enableCamera);
  $('#btnBless')?.addEventListener('click', openBlessDialog);
  $('#ownerToggle')?.addEventListener('click', toggleOwnerCard);
  $('#btnOpenStudio')?.addEventListener('click', openStudio);
  $('#studioTab')?.addEventListener('click', openStudio);
  $('#studioClose')?.addEventListener('click', closeStudio);
  $('#btnOpenMedia')?.addEventListener('click', () => { closeStudio(); openMediaDock('photos'); });
  $('#btnVisitorAuth')?.addEventListener('click', () => { closeStudio(); openAuth('login'); });
  $('#btnSaveTree')?.addEventListener('click', () => saveTree());
  $('#btnClearOrnaments')?.addEventListener('click', () => {
    if (!state.isOwner) return;
    if (!state.tree.ornaments?.length) {
      showToast('还没有自定义挂饰');
      return;
    }
    if (!confirm('清空所有自定义挂饰？照片素材本身不会删除。')) return;
    state.tree.ornaments = [];
    refreshTreeVisuals({ ornaments: true, star: false });
    scheduleSave(100);
    showToast('自定义挂饰已清空');
  });

  // Media dock
  $('#mediaToggle')?.addEventListener('click', toggleMediaDock);
  $$('.media-tab').forEach((button) => button.addEventListener('click', () => {
    openMediaDock(button.dataset.mediaTab);
    selectMediaTab(button.dataset.mediaTab);
  }));
  $('#mediaBody')?.addEventListener('click', handleMediaClick);

  // Gesture dock
  $('#gestureBar')?.addEventListener('click', (event) => {
    if (event.target.closest('#gestureToggle')) return;
    toggleGesturePanel();
  });
  $('#gestureToggle')?.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleGesturePanel();
  });
  $('#gestureBar')?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggleGesturePanel();
    }
  });
  $('#gestureSensitivity')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-gesture-sensitivity]');
    if (button) setGestureSensitivity(button.dataset.gestureSensitivity);
  });

  // Studio controls
  $('#themeGrid')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-theme]');
    if (!button || !state.isOwner) return;
    state.tree.theme = button.dataset.theme;
    applyTheme(THEMES[state.tree.theme] || THEMES.emerald);
    buildStar();
    buildOrnaments();
    renderStudio();
    scheduleSave(500);
  });
  $('#ornamentGrid')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-ornament]');
    if (!button || !state.isOwner) return;
    state.tree.ornamentStyle = button.dataset.ornament;
    buildOrnaments();
    renderStudio();
    scheduleSave(500);
  });
  $('#topperGrid')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-topper]');
    if (!button || !state.isOwner) return;
    state.tree.topper = button.dataset.topper;
    buildStar();
    renderStudio();
    scheduleSave(500);
  });
  $('#fireworkGrid')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-firework]');
    if (!button || !state.isOwner) return;
    state.tree.fireworkStyle = button.dataset.firework;
    renderStudio();
    scheduleSave(500);
    showToast(`烟花色系：${FIREWORK_STYLES[state.tree.fireworkStyle]?.label || '彩虹'}`);
  });
  $('#btnTestFireworks')?.addEventListener('click', () => {
    if (!state.isOwner) return;
    triggerFireworks();
  });
  $('#glowRange')?.addEventListener('input', (event) => {
    state.tree.glow = Number(event.target.value) / 100;
    if (sceneState.particleUniforms) sceneState.particleUniforms.uGlow.value = state.tree.glow;
    const value = $('#glowVal');
    if (value) value.textContent = `${event.target.value}%`;
    scheduleSave(750);
  });
  $('#snowRange')?.addEventListener('input', (event) => {
    state.tree.snow = Number(event.target.value) / 100;
    const value = $('#snowVal');
    if (value) value.textContent = `${event.target.value}%`;
    scheduleSave(750);
  });
  $('#taglineInput')?.addEventListener('input', (event) => {
    state.tree.tagline = event.target.value.slice(0, 54);
    const tagline = $('#ownerTagline');
    if (tagline) tagline.textContent = state.tree.tagline || DEFAULT_TREE.tagline;
    scheduleSave(900);
  });

  // Auth
  $$('.auth-tab').forEach((tab) => tab.addEventListener('click', () => switchAuthTab(tab.dataset.authTab)));
  $('#authForm')?.addEventListener('submit', submitAuth);
  $('#authPrivacy')?.addEventListener('click', () => showToast('账号用来区分每棵树、保存照片/配乐和祝福。没有邮箱，也不会把摄像头画面发到服务器。', 5200));

  // Dialogs
  $$('[data-close-dialog]').forEach((button) => button.addEventListener('click', () => {
    closeDialog(button.closest('.modal'));
  }));
  $$('.modal').forEach((dialog) => {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) closeDialog(dialog);
    });
  });
  $('#wishList')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-delete-blessing]');
    if (button) deleteBlessing(Number(button.dataset.deleteBlessing));
  });
  $('#plazaGrid')?.addEventListener('click', (event) => {
    const card = event.target.closest('[data-user]');
    if (card) navigateToUser(card.dataset.user);
  });
  $('#btnCopyShare')?.addEventListener('click', copyShareLink);
  $('#btnNativeShare')?.addEventListener('click', nativeShare);
  $('#btnOpenAuth')?.addEventListener('click', () => openAuth('login'));

  // Keyboard and viewport
  window.addEventListener('resize', () => {
    clearTimeout(bindGlobalEvents._resizeTimer);
    bindGlobalEvents._resizeTimer = setTimeout(() => {
      resizeScene();
      if (!state.ownerCollapsedTouched && state.profile?.user) {
        setOwnerCollapsed(innerWidth <= 900);
      }
    }, 120);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const modals = $$('.modal.open');
    if (modals.length) {
      closeDialog(modals[modals.length - 1]);
      return;
    }
    if ($('#studio')?.classList.contains('open')) closeStudio();
    else if ($('#mediaDock')?.classList.contains('open')) closeMediaDock();
    else if ($('#gestureDock')?.classList.contains('open')) closeGesturePanel();
  });
  window.addEventListener('popstate', () => loadRoute());
  window.addEventListener('beforeunload', () => {
    for (const track of state.camera.stream?.getTracks?.() || []) track.stop();
  });
}

function handleMediaClick(event) {
  const photoAction = event.target.closest('[data-photo-action]')?.dataset.photoAction;
  if (photoAction === 'upload') {
    if (!state.isLoggedIn || !state.isOwner) {
      openAuth('login');
      return;
    }
    $('#photoFileInput')?.click();
    return;
  }
  if (photoAction === 'snap') {
    captureCameraPhoto();
    return;
  }
  const musicAction = event.target.closest('[data-music-action]')?.dataset.musicAction;
  if (musicAction) {
    if (musicAction === 'upload') {
      if (!state.isLoggedIn || !state.isOwner) openAuth('login');
      else $('#musicFileInput')?.click();
    } else if (musicAction === 'delete') {
      deleteMusic();
    } else if (musicAction === 'play') {
      togglePlayback();
    }
    return;
  }
  const del = event.target.closest('[data-delete-photo]');
  if (del) {
    event.stopPropagation();
    const photo = state.photos.find((item) => item.id === del.dataset.deletePhoto);
    if (photo) deletePhoto(photo);
    return;
  }
  const card = event.target.closest('.photo-card');
  if (card) {
    if (!state.isOwner) {
      showToast('这是主人挂在树上的照片；登录后可以挂自己的');
      return;
    }
    const url = card.dataset.photoUrl;
    state.selectedPhoto = state.selectedPhoto === url ? null : url;
    renderPhotos();
    if (state.selectedPhoto) {
      showToast('照片已拿起 · 在树上点击，或对着树面捏合', 3400);
      closeMediaDock();
    }
    return;
  }
  const seek = event.target.closest('.seek');
  if (seek && state.audio && Number.isFinite(state.audio.duration)) {
    const rect = seek.getBoundingClientRect();
    const ratio = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    state.audio.currentTime = ratio * state.audio.duration;
  }
}

async function togglePlayback() {
  if (!state.music?.url) return;
  const audio = ensureAudioElement();
  if (!audio.getAttribute('src')) setAudioSource(state.music.url);
  if (audio.paused) {
    try {
      ensureAudioGraph();
      await audio.play();
    } catch (error) {
      showToast('浏览器拦住了自动播放，再点一次播放试试');
    }
  } else {
    audio.pause();
  }
  updateMusicPlayIcon();
}

// ---------------------------------------------------------------------------
// boot
// ---------------------------------------------------------------------------
async function boot() {
  try {
    BOOT_LOG.push({ boot: 'start', at: Math.round(performance.now()), href: location.href });
    setLoader(8, '连接 Three.js 星河');
    // Give the browser's network service a beat on cold start; a module import
    // fired at the exact first-paint instant can fail before DNS/TLS are ready.
    await sleep(1100);
    THREE = await loadThree();
    if (!THREE) {
      // Some browsers race the first module import against their network
      // service on a cold start. A single reload is a safe, invisible retry.
      if (!sessionStorage.getItem('noel:three-retry')) {
        sessionStorage.setItem('noel:three-retry', '1');
        location.reload();
        return;
      }
      fatal('Three.js 没有加载成功。请检查网络后刷新；如果 CDN 被墙，可以换用代理再试。');
      return;
    }
    sessionStorage.removeItem('noel:three-retry');
    initScene();
    bindGlobalEvents();
    renderGestureSensitivity();
    resizeHandCanvas();
    resizeSnowFx();
    setLoader(78, '读取你的星愿树');
    await loadRoute();
    setLoader(100, '准备好了 · 把手举到摄像头前');
    await sleep(240);
    if (!loaderHidden) hideLoader();
    // A quiet nudge for first-time visitors, without stealing focus.
    setTimeout(() => {
      if (!state.camera.active) {
        showToast('点“开启手势”，浏览器才会向你要摄像头权限', 3800);
      }
    }, 2600);
  } catch (error) {
    console.error('[NOËL] boot failed', error);
    fatal(error?.message || '这个 3D 场景没有启动成功，请刷新重试。');
  }
}

boot();

// A tiny read-only debug surface for local smoke tests and curious developers.
// It deliberately exposes no credentials; passwords are only ever posted by the form.
window.__NOEL__ = {
  state,
  sceneState,
  get THREE() { return THREE; },
  api,
  analyzeHand,
  rawGestureFromMetrics,
  loadThree,
  loadMediaPipe,
  loadRoute,
  openAuth,
  openPlaza,
  openBlessDialog,
  igniteStar,
  triggerFireworks,
  toggleSnowStorm,
  placeOrnament,
  pickTree,
  starWorldPosition,
  trackWave,
  saveTree,
  buildOrnaments,
  refreshTreeVisuals,
};



