// Headless Chrome smoke test with screenshots and console capture.
// Run: node tests/browser_check.mjs http://127.0.0.1:8123
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

const APP_URL = process.argv[2] || 'http://127.0.0.1:8123';
const PORT = Number(process.env.CDP_PORT || 9224);
const CHROME = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACTS = path.resolve('artifacts');
fs.mkdirSync(ARTIFACTS, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'noel-cdp-'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const extraFlags = (process.env.CHROME_FLAGS || '').split(/\s+/).filter(Boolean);
const MOBILE = process.env.MOBILE === '1';

async function jsonFetch(route, options = {}) {
  const response = await fetch(`http://127.0.0.1:${PORT}${route}`, options);
  return response.json();
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.console = [];
    this.errors = [];
    ws.addEventListener('message', (event) => {
      let payload;
      try { payload = JSON.parse(String(event.data)); } catch { return; }
      if (payload.id && this.pending.has(payload.id)) {
        const { resolve, reject } = this.pending.get(payload.id);
        this.pending.delete(payload.id);
        payload.error ? reject(new Error(JSON.stringify(payload.error))) : resolve(payload.result);
      } else if (payload.method === 'Runtime.consoleAPICalled') {
        const text = (payload.params.args || []).map((arg) => arg.value ?? arg.description ?? '').join(' ');
        this.console.push({ type: payload.params.type, text });
        if (payload.params.type === 'error') this.errors.push(text);
      } else if (payload.method === 'Runtime.exceptionThrown') {
        this.errors.push(payload.params.exceptionDetails?.exception?.description || payload.params.exceptionDetails?.text || 'exception');
      } else if (payload.method === 'Log.entryAdded') {
        this.console.push({ type: payload.params.entry.level, text: payload.params.entry.text });
        if (payload.params.entry.level === 'error') this.errors.push(payload.params.entry.text);
      }
    });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
      setTimeout(() => reject(new Error('WebSocket open timeout')), 8000);
    });
    return new CDP(ws);
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error('CDP timeout: ' + method));
        }
      }, 90000);
    });
  }
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    }
    return result.result?.value;
  }
  async screenshot(name) {
    const result = await this.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    const target = path.join(ARTIFACTS, name);
    fs.writeFileSync(target, Buffer.from(result.data, 'base64'));
    return target;
  }
  close() {
    try { this.ws.close(); } catch {}
  }
}

async function waitFor(cdp, expression, timeoutMs = 30000, interval = 300) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    try {
      last = await cdp.evaluate(expression);
      if (last) return last;
    } catch (error) {
      last = String(error);
    }
    await sleep(interval);
  }
  throw new Error(`Timed out waiting for ${expression}; last=${JSON.stringify(last)}`);
}

const chrome = spawn(CHROME, [
  '--headless=new',
  '--no-sandbox',
  '--disable-dev-shm-usage',
  '--hide-scrollbars',
  '--window-size=1440,960',
  '--force-device-scale-factor=1',
  '--remote-debugging-port=' + PORT,
  '--remote-allow-origins=*',
  '--user-data-dir=' + profile,
  '--autoplay-policy=no-user-gesture-required',
  '--no-first-run',
  '--no-default-browser-check',
  ...extraFlags,
], { stdio: 'ignore' });

let cdp = null;
try {
  for (let i = 0; i < 100; i++) {
    try {
      await jsonFetch('/json/version');
      break;
    } catch {
      await sleep(150);
    }
  }
  const target = await jsonFetch('/json/new?' + encodeURIComponent(APP_URL), { method: 'PUT' });
  cdp = await CDP.connect(target.webSocketDebuggerUrl);
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await cdp.send('Log.enable');
  await cdp.send('Network.enable');
  if (MOBILE) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390, height: 844, deviceScaleFactor: 1, mobile: true,
      screenWidth: 390, screenHeight: 844,
    });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  }
  await waitFor(cdp, 'document.readyState === "complete"', 30000);
  try {
    await waitFor(cdp, 'Boolean(window.__NOEL__ && window.__NOEL__.sceneState.sceneReady)', 45000, 500);
  } catch (error) {
    const debug = await cdp.evaluate(`(() => ({
      title: document.title,
      href: location.href,
      noel: Boolean(window.__NOEL__),
      pageErrors: window.__pageErrors || [],
      bootLog: window.__NOEL_BOOT_LOG || [],
      fatal: document.querySelector('#fatal')?.className,
      fatalText: document.querySelector('#fatalText')?.textContent,
      loader: document.querySelector('#loader')?.className,
      loaderDisplay: getComputedStyle(document.querySelector('#loader')).display,
      body: document.body.innerText.slice(0, 800),
      scripts: [...document.scripts].map((s) => ({ type: s.type, len: s.textContent.length, src: s.src })),
    }))()`);
    console.error('DEBUG AFTER BOOT TIMEOUT', JSON.stringify(debug, null, 2));
    const local = await cdp.evaluate(`(async () => {
      const out = {};
      try { const m = await import('/assets/three.module.js'); out.directImport = Boolean(m.WebGLRenderer); } catch (e) { out.directImport = String(e); }
      try { const m = await window.__NOEL__.loadThree(); out.loadThreeAgain = Boolean(m?.WebGLRenderer); } catch (e) { out.loadThreeAgain = String(e); }
      try {
        const r = await fetch('/assets/three.module.js');
        out.status = r.status; out.type = r.headers.get('content-type'); out.bytes = (await r.arrayBuffer()).byteLength;
      } catch (e) { out.fetch = String(e); }
      return out;
    })()`);
    console.error('LOCAL THREE', JSON.stringify(local, null, 2));
    const network = await cdp.evaluate(`(async () => {
      const urls = [
        'https://registry.npmmirror.com/three/0.180.0/files/build/three.module.js',
        'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js',
        'https://unpkg.com/three@0.180.0/build/three.module.js'
      ];
      const out = [];
      for (const url of urls) {
        const row = { url };
        try {
          const response = await fetch(url, { mode: 'cors' });
          row.status = response.status;
          row.cors = response.headers.get('access-control-allow-origin');
        } catch (error) {
          row.fetchError = String(error);
        }
        try {
          await import(url);
          row.import = 'ok';
        } catch (error) {
          row.importError = String(error && error.message || error);
        }
        out.push(row);
      }
      return out;
    })()`);
    console.error('NETWORK', JSON.stringify(network, null, 2));
    console.error('CONSOLE', JSON.stringify(cdp.console.slice(-80), null, 2));
    console.error('ERRORS', JSON.stringify(cdp.errors, null, 2));
    throw error;
  }
  await waitFor(cdp, 'document.querySelector("#loader")?.classList.contains("done")', 30000, 400);
  await sleep(1200);

  const initial = await cdp.evaluate(`(() => {
    const n = window.__NOEL__;
    return {
      title: document.title,
      sceneReady: n.sceneState.sceneReady,
      fatal: document.querySelector('#fatal').classList.contains('show'),
      loaderDisplay: getComputedStyle(document.querySelector('#loader')).display,
      particles: n.sceneState.particleSystem?.geometry.attributes.position.count || 0,
      sceneChildren: n.sceneState.scene?.children.length || 0,
      ownerCardHidden: document.querySelector('#ownerCard').classList.contains('is-hidden'),
      welcomeVisible: !document.querySelector('#welcomeCard').classList.contains('is-hidden'),
      canvas: [document.querySelector('#scene').width, document.querySelector('#scene').height],
      bodyText: document.body.innerText.slice(0, 400),
    };
  })()`);
  const layout = await cdp.evaluate(`(() => {
    const el = (sel) => {
      const node = document.querySelector(sel);
      if (!node) return null;
      const rect = node.getBoundingClientRect();
      return { left: Math.round(rect.left), top: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height), right: Math.round(rect.right), bottom: Math.round(rect.bottom) };
    };
    return {
      innerWidth, innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      topbar: el('.topbar'), identity: el('#welcomeCard'), media: el('#mediaDock'), gesture: el('#gestureDock'),
      overflowX: document.documentElement.scrollWidth > innerWidth + 1,
    };
  })()`);
  const landing = await cdp.screenshot(MOBILE ? '06-mobile-landing.png' : '01-landing.png');

  const username = 'browser' + String(Date.now()).slice(-8);
  const register = await cdp.evaluate(`(async () => {
    const response = await fetch('/api/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: '${username}', displayName: '测试访客', password: 'merrychristmas' })
    });
    const data = await response.json();
    await window.__NOEL__.loadRoute();
    return { status: response.status, error: data.error || null, user: data.user?.username || null };
  })()`);
  await sleep(1200);
  const own = await cdp.evaluate(`(() => {
    const n = window.__NOEL__;
    return {
      loggedIn: n.state.isLoggedIn,
      owner: n.state.profile?.user?.username,
      isOwner: n.state.isOwner,
      treeTheme: n.state.tree.theme,
      photoCount: n.state.photos.length,
      blessButton: document.querySelector('#btnBless')?.innerText,
      studioVisible: !document.querySelector('#studioOwner').classList.contains('is-hidden'),
    };
  })()`);
  const ownShot = await cdp.screenshot('02-own-tree.png');

  await cdp.evaluate(`document.querySelector('#btnOpenStudio').click(); true`);
  await sleep(700);
  const studioShot = await cdp.screenshot('03-studio.png');

  const social = await cdp.evaluate(`(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 640; canvas.height = 640;
    const ctx = canvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 640, 640);
    g.addColorStop(0, '#173d2b'); g.addColorStop(.5, '#d59b4a'); g.addColorStop(1, '#7d1f2d');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 640, 640);
    ctx.fillStyle = 'rgba(255,248,225,.92)';
    ctx.font = 'bold 54px serif'; ctx.textAlign = 'center';
    ctx.fillText('Merry Christmas', 320, 320);
    ctx.font = '28px sans-serif';
    ctx.fillText('NOËL · TEST PHOTO', 320, 375);
    const uploaded = await window.__NOEL__.api('/api/upload/photo', {
      method: 'POST', body: { data: canvas.toDataURL('image/jpeg', .92), name: '测试合影' }
    });
    window.__NOEL__.state.photos.unshift(uploaded);
    window.__NOEL__.state.selectedPhoto = uploaded.url;
    const placed = window.__NOEL__.placeOrnament(0.34, 0.53, 'test');
    await new Promise((resolve) => setTimeout(resolve, 500));
    const saved = await window.__NOEL__.saveTree();
    await window.__NOEL__.openBlessDialog();
    await new Promise((resolve) => setTimeout(resolve, 300));
    const input = document.querySelector('#blessText');
    if (input) {
      input.value = '测试祝福：愿每个人都能被自己的星光找到。';
      document.querySelector('#blessForm')?.requestSubmit();
    }
    await new Promise((resolve) => setTimeout(resolve, 900));
    return {
      uploaded: uploaded.url, placed, saved,
      ornaments: window.__NOEL__.state.tree.ornaments.length,
      photoFrames: window.__NOEL__.sceneState.photoGroup?.children.length || 0,
      blessings: window.__NOEL__.state.blessings.length,
      wishLights: window.__NOEL__.sceneState.wishSprites.length,
    };
  })()`);
  await sleep(700);
  const socialShot = await cdp.screenshot('07-photo-bless.png');

  const gestures = await cdp.evaluate(`(() => {
    const base = Array.from({ length: 21 }, () => ({ x: .5, y: .5, z: 0 }));
    const set = (index, x, y) => { base[index] = { x, y, z: 0 }; };
    // wrist and palm
    set(0, .5, .9); set(5, .42, .65); set(9, .5, .62); set(13, .58, .65); set(17, .66, .7);
    const make = () => base.map((p) => ({ ...p }));
    const open = make();
    // index/middle/ring/pinky extended
    [[6,.4,.5],[8,.38,.33],[10,.5,.47],[12,.5,.27],[14,.6,.5],[16,.62,.32],[18,.68,.56],[20,.72,.4]].forEach(([i,x,y]) => { open[i] = {x,y,z:0}; });
    open[2] = {x:.33,y:.78,z:0}; open[3] = {x:.26,y:.72,z:0}; open[4] = {x:.18,y:.64,z:0};
    const fist = make();
    [[6,.42,.63],[8,.43,.68],[10,.5,.6],[12,.5,.67],[14,.58,.63],[16,.59,.69],[18,.66,.68],[20,.67,.74]].forEach(([i,x,y]) => { fist[i] = {x,y,z:0}; });
    fist[2] = {x:.46,y:.8,z:0}; fist[3] = {x:.5,y:.78,z:0}; fist[4] = {x:.54,y:.74,z:0};
    const pinch = make();
    [[6,.4,.5],[8,.44,.4],[10,.5,.47],[12,.5,.27],[14,.6,.5],[16,.62,.32],[18,.68,.56],[20,.72,.4]].forEach(([i,x,y]) => { pinch[i] = {x,y,z:0}; });
    pinch[2] = {x:.35,y:.8,z:0}; pinch[3] = {x:.4,y:.76,z:0}; pinch[4] = {x:.44,y:.4,z:0};
    const point = make();
    [[6,.4,.5],[8,.38,.3],[10,.5,.6],[12,.5,.68],[14,.58,.63],[16,.59,.69],[18,.66,.68],[20,.67,.74]].forEach(([i,x,y]) => { point[i] = {x,y,z:0}; });
    point[2] = {x:.46,y:.8,z:0}; point[3] = {x:.5,y:.78,z:0}; point[4] = {x:.54,y:.74,z:0};
    // Ambiguous cases: a tight fist whose thumb touches the index tip, and a
    // pinch with the other three fingers curled. These are the two poses that
    // used to flip between fist and pinch.
    const fistTight = fist.map((p) => ({ ...p }));
    fistTight[4] = { x: .43, y: .68, z: 0 };
    fistTight[3] = { x: .48, y: .73, z: 0 };
    const thumbs = fist.map((p) => ({ ...p }));
    thumbs[2] = { x: .42, y: .8, z: 0 };
    thumbs[3] = { x: .36, y: .56, z: 0 };
    thumbs[4] = { x: .32, y: .38, z: 0 };
    const pinchCurl = pinch.map((p) => ({ ...p }));
    [[10,.5,.6],[12,.5,.68],[14,.58,.63],[16,.59,.69],[18,.66,.68],[20,.67,.74]].forEach(([i,x,y]) => { pinchCurl[i] = {x,y,z:0}; });
    const classify = (lm) => { const m = window.__NOEL__.analyzeHand(lm); return window.__NOEL__.rawGestureFromMetrics(m, false); };
    return {
      open: classify(open), fist: classify(fist), pinch: classify(pinch), point: classify(point),
      fistTight: classify(fistTight), thumbs: classify(thumbs), pinchCurl: classify(pinchCurl),
    };
  })()`);

  const edges = await cdp.evaluate(`(() => {
    const n = window.__NOEL__, hand = { candidateCount: 3, releaseFrames: 0 };
    const profile = { stability:3, pinchRelease:.52 };
    const clicks = ['pinch','fist','pinch','open','pinch','open','open','pinch'].filter(
      raw => n.pinchEdge(hand,raw,raw === 'open' ? .7 : .1,profile)
    ).length;
    const holds = [0,120,295,300,420,3000].map(t => n.starDwell(hand,true,t));
    n.starDwell(hand,false,3010);
    return { clicks, holds, reset: hand.starHold === 0 };
  })()`);
  if (edges.clicks !== 2 || !edges.reset || edges.holds.join() !== 'false,false,false,true,false,false') {
    throw Error('Gesture latch failed ' + JSON.stringify(edges));
  }

  const wave = await cdp.evaluate(`(() => {
    const n = window.__NOEL__;
    n.state.hand.waveHistory = [];
    n.state.hand.lastWave = 0;
    n.state.hand.waveUntil = 0;
    const fast = [.34,.66,.34,.66,.34,.66,.34,.66,.34,.66];
    let fired = null;
    for (let i = 0; i < fast.length; i++) n.trackWave({ wrist: { x: 1 - fast[i] } }, 10000 + i * 65);
    fired = n.state.hand.waveUntil > 0;
    n.state.hand.waveHistory = [];
    n.state.hand.lastWave = 0;
    n.state.hand.waveUntil = 0;
    for (let i = 0; i < 10; i++) n.trackWave({ wrist: { x: 1 - (.4 + i * .008) } }, 20000 + i * 80);
    const slowMoveFired = n.state.hand.waveUntil > 0;
    n.state.hand.waveHistory = [];
    [.22,.35,.47,.46,.61,.60,.66].forEach((x,i) => n.trackWave({ wrist:{x} },30000+i*60));
    return { fastWaveFired: fired, slowMoveFired, jitterFired: n.state.hand.waveUntil > 0 };
  })()`);

  if (!wave.fastWaveFired || wave.slowMoveFired || wave.jitterFired) throw Error(JSON.stringify(wave));
  await cdp.evaluate(`(() => {
    document.querySelectorAll('.modal.open').forEach((node) => node.classList.remove('open'));
    document.querySelector('#studio')?.classList.remove('open');
    document.body.classList.remove('studio-open');
    return true;
  })()`);
  await sleep(500);
  await cdp.evaluate(`window.__NOEL__.igniteStar(); window.__NOEL__.toggleSnowStorm(); true`);
  await sleep(1600);
  const effectsShot = await cdp.screenshot('04-star-snow.png');

  await cdp.evaluate(`window.__NOEL__.triggerFireworks(); true`);
  await sleep(850);
  const fireworksShot = await cdp.screenshot('08-fireworks.png');

  await cdp.evaluate(`document.querySelector('#btnStartCamera').click(); true`);
  let cameraState = null;
  try {
    cameraState = await waitFor(cdp, `(() => {
      const c = window.__NOEL__.state.camera;
      if (c.ready || c.error) return { ready: c.ready, error: c.error, active: c.active };
      return false;
    })()`, 90000, 1000);
  } catch (error) {
    cameraState = { ready: false, error: String(error) };
  }
  const cameraShot = await cdp.screenshot('05-camera.png');

  const result = {
    url: APP_URL,
    mobile: MOBILE,
    initial,
    layout,
    register,
    own,
    social,
    gestures, edges,
    wave,
    cameraState,
    pageErrors: await cdp.evaluate('window.__pageErrors || []'),
    consoleErrors: cdp.errors,
    console: cdp.console.filter((item) => item.type !== 'log').slice(-30),
    screenshots: { landing, ownShot, studioShot, socialShot, effectsShot, fireworksShot, cameraShot },
  };
  fs.writeFileSync(path.join(ARTIFACTS, 'browser-check.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} finally {
  cdp?.close();
  try { execFileSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
}
