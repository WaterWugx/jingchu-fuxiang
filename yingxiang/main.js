import { readPattern } from './pixels.js';
import { createScene } from './scene.js';
import { readParts } from './parts.js';

const chapters = [
  { key: 'ming', name: '鸣', en: 'MÍNG', artifact: '虎座鸟架鼓\n纹样', accent: '#e98adf' },
  { key: 'zhi', name: '织', en: 'ZHĪ', artifact: '龙凤虎纹\n绣罗单衣', accent: '#ffac62' },
  { key: 'rong', name: '容', en: 'RÓNG', artifact: '东周铜盖豆', accent: '#74f1d7' },
];

if (new URLSearchParams(window.location.search).get('view') === 'mobile') {
  document.documentElement.dataset.view = 'mobile';
}
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const timings = { intro: 6.4, hold: 20.0, morph: 4.8, outro: 6.8, blackout: .55 };
const step = (lo, hi, x) => {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
const clamp = value => Math.max(0, Math.min(1, value));
const byId = id => document.getElementById(id);
const stage = byId('stage');
const exhibit = document.querySelector('.exhibit');
const loading = byId('loading');
const play = byId('play');
const depth = byId('depth');
const chapterPanel = byId('chapter-panel');
const incomingPanel = byId('chapter-incoming');
const tabs = [...document.querySelectorAll('[data-chapter]')];

const musicButton = byId('music');
const soundtrack = new Audio();
soundtrack.preload = 'none';
soundtrack.loop = true;
soundtrack.volume = .72;

function updateMusicButton() {
  const playing = !soundtrack.paused;
  musicButton.setAttribute('aria-pressed', String(playing));
  musicButton.title = playing ? '关闭音乐' : '开启音乐';
}

soundtrack.addEventListener('play', updateMusicButton);
soundtrack.addEventListener('pause', updateMusicButton);
musicButton.addEventListener('click', async () => {
  if (!soundtrack.paused) {
    soundtrack.pause();
    return;
  }
  if (!soundtrack.hasAttribute('src')) soundtrack.src = byId('embedded-score')?.textContent ?? './assets/ambience.mp3';
  try {
    await soundtrack.play();
  } catch (error) {
    if (error.name !== 'AbortError') byId('announcer').textContent = '音乐暂时无法播放，可再次点按音符重试。';
    updateMusicButton();
  }
});

async function run() {
  const patterns = await Promise.all(chapters.map(async ({ key }) => {
    const embedded = byId('pattern-' + key);
    const pattern = await readPattern(embedded?.textContent ?? './assets/' + key + '.png');
    return { ...pattern, parts: readParts(key) };
  }));
  const scene = createScene(stage, patterns, reducedMotion);
  const initialChapter = 0;
  let current = initialChapter;
  let destination = initialChapter;
  let pending = null;
  let displayed = -1;
  let phase = reducedMotion ? 'hold' : 'intro';
  let elapsed = 0;
  let ambient = 0;
  let previous = performance.now();
  let showing = !reducedMotion;
  let manualMorph = false;
  let spread = 0;
  let spreadOverride = null;
  let lastDepth = -1;
  let pointerPower = 0;
  let zoom = 1;
  const pointer = { x: 0, y: 0 };
  const orbit = { yaw: 0, pitch: 0 };
  const pointers = new Map();
  let dragged = false;
  let pinch = null;
  const zoomIn = byId('zoom-in');
  const zoomOut = byId('zoom-out');

  function setZoom(value) {
    const nextZoom = Math.max(.72, Math.min(1.65, value));
    if (Math.abs(nextZoom - zoom) < .002) return;
    scene.cueZoom(ambient, Math.abs(Math.log(nextZoom / zoom)));
    zoom = nextZoom;
    zoomOut.disabled = zoom <= .72;
    zoomIn.disabled = zoom >= 1.65;
    byId('zoom-value').value = Math.round(zoom * 100) + '%';
  }

  loading.hidden = true;
  scene.bind(current, current);

  function updateChapter(index) {
    if (displayed === index) return;
    displayed = index;
    const chapter = chapters[index];
    const number = String(index + 1).padStart(2, '0');
    exhibit.style.setProperty('--accent', chapter.accent);
    byId('chapter-number').textContent = number;
    byId('chapter-name').textContent = chapter.artifact;
    byId('chapter-en').textContent = chapter.en;
    byId('chapter-caption').textContent = chapter.name;
    byId('announcer').textContent = chapter.artifact.replace('\n', '') + '，' + chapter.name;
    tabs.forEach((tab, i) => {
      if (i === index) tab.setAttribute('aria-current', 'true');
      else tab.removeAttribute('aria-current');
    });
  }

  function prepareIncomingChapter(index) {
    const chapter = chapters[index];
    incomingPanel.querySelector('.chapter-number span').textContent = String(index + 1).padStart(2, '0');
    incomingPanel.querySelector('.chapter-title').textContent = chapter.artifact;
    incomingPanel.querySelector('.transliteration').textContent = chapter.en;
    incomingPanel.querySelector('.caption').textContent = chapter.name;
    incomingPanel.style.setProperty('--accent', chapter.accent);
  }

  function animateChapter(progress) {
    const leave = step(.13, .69, progress);
    const enter = step(.29, .87, progress);
    const distance = reducedMotion ? 0 : 22;
    chapterPanel.style.setProperty('--chapter-opacity', 1 - leave);
    chapterPanel.style.setProperty('--chapter-offset', -leave * distance + 'px');
    incomingPanel.style.setProperty('--chapter-opacity', enter);
    incomingPanel.style.setProperty('--chapter-offset', (1 - enter) * distance + 'px');
  }

  function updatePlay() {
    byId('play-label').textContent = showing ? '暂停展演' : '继续展演';
    byId('play-icon').className = showing ? 'pause' : 'play';
  }

  function transition(nextPhase) {
    phase = nextPhase;
    elapsed = 0;
    exhibit.dataset.phase = phase;
    animateChapter(0);
    updatePlay();
  }

  function morphTo(index, manual = false) {
    if (['intro', 'morph', 'outro', 'blackout'].includes(phase)) {
      pending = index;
      return;
    }
    if (index === current && phase === 'hold') {
      spreadOverride = spread > .40 ? 0 : .92;
      return;
    }
    destination = index;
    manualMorph = manual;
    prepareIncomingChapter(index);
    scene.bind(current, destination);
    transition('morph');
  }

  function startNextLoop() {
    current = pending ?? initialChapter;
    destination = current;
    pending = null;
    spread = 0;
    scene.bind(current, current);
    updateChapter(current);
    transition(reducedMotion ? 'hold' : 'intro');
  }

  function togglePlay() {
    showing = !showing;
    updatePlay();
  }

  function updatePointer(event) {
    const bounds = stage.getBoundingClientRect();
    pointer.x = (event.clientX - bounds.left) / bounds.width * 2 - 1;
    pointer.y = 1 - (event.clientY - bounds.top) / bounds.height * 2;
    pointerPower = 1;
  }

  function releasePointer() {
    pointerPower = 0;
    pointer.x = 0;
    pointer.y = 0;
  }

  function advance() {
    const base = pending ?? (phase === 'morph' ? destination : current);
    morphTo((base + 1) % chapters.length, true);
  }

  function pinchDistance() {
    const [a, b] = pointers.values();
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  }

  stage.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointers.size >= 2) return;
    if (pointers.size === 0) dragged = false;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    stage.setPointerCapture(event.pointerId);
    updatePointer(event);
    if (pointers.size === 2) {
      dragged = true;
      pinch = { distance: pinchDistance(), zoom };
      releasePointer();
    }
  });
  stage.addEventListener('pointermove', event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) {
      if (event.pointerType === 'mouse') updatePointer(event);
      return;
    }
    if (pinch) {
      previous.x = event.clientX;
      previous.y = event.clientY;
      setZoom(pinch.zoom * pinchDistance() / pinch.distance);
      return;
    }
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    updatePointer(event);
    if (!dragged && Math.hypot(dx, dy) < 5) return;
    dragged = true;
    previous.x = event.clientX;
    previous.y = event.clientY;
    const reference = Math.max(310, Math.min(stage.clientWidth, stage.clientHeight));
    orbit.yaw -= dx / reference * 2.50;
    orbit.pitch = Math.max(-.54, Math.min(.48, orbit.pitch + dy / reference * 1.44));
  });
  function finishPointer(event) {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const tapped = event.type === 'pointerup' && !dragged && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < 8;
    pointers.delete(event.pointerId);
    pinch = null;
    if (pointers.size === 0 && event.pointerType !== 'mouse') releasePointer();
    if (tapped) advance();
  }
  stage.addEventListener('pointerup', finishPointer);
  stage.addEventListener('pointercancel', finishPointer);
  stage.addEventListener('lostpointercapture', finishPointer);
  stage.addEventListener('pointerleave', () => {
    if (pointers.size === 0) releasePointer();
  });
  stage.addEventListener('wheel', event => {
    event.preventDefault();
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1;
    const delta = event.deltaY * scale;
    if (event.ctrlKey || event.metaKey) setZoom(zoom * Math.exp(-delta * .0022));
    else spreadOverride = clamp((spreadOverride ?? spread) + delta * .0013);
  }, { passive: false });
  stage.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    loading.textContent = '正在恢复三维展演';
    loading.hidden = false;
  }, true);
  stage.addEventListener('webglcontextrestored', () => { loading.hidden = true; }, true);
  depth.addEventListener('input', () => { spreadOverride = Number(depth.value) / 100; });
  zoomOut.addEventListener('click', () => setZoom(zoom / 1.16));
  zoomIn.addEventListener('click', () => setZoom(zoom * 1.16));
  tabs.forEach((tab, i) => tab.addEventListener('click', () => morphTo(i, true)));
  play.addEventListener('click', togglePlay);

  const fullscreen = byId('fullscreen');
  fullscreen.hidden = !document.fullscreenEnabled;
  fullscreen.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await exhibit.requestFullscreen();
    } catch {
      byId('announcer').textContent = '浏览器未能切换全屏';
    }
  });
  document.addEventListener('fullscreenchange', () => {
    const label = document.fullscreenElement ? '退出全屏' : '全屏';
    fullscreen.setAttribute('aria-label', label);
    fullscreen.title = label;
  });
  window.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    if (event.target.closest?.('button, input')) return;
    if (event.code === 'Space') {
      event.preventDefault();
      togglePlay();
    }
    if (/^[123]$/.test(event.key)) morphTo(Number(event.key) - 1, true);
  });

  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min((now - previous) / 1000, .075);
    previous = now;
    ambient += dt;
    if (showing || pending !== null || (phase === 'morph' && manualMorph)) elapsed += dt;

    if (phase === 'intro' && elapsed >= timings.intro) {
      transition('hold');
      if (pending !== null) {
        const next = pending;
        pending = null;
        if (next !== current) morphTo(next, true);
      }
    }
    if (phase === 'hold' && elapsed >= timings.hold) {
      if (current === chapters.length - 1) transition('outro');
      else morphTo(current + 1);
    }
    const morphDuration = reducedMotion ? 1.65 : manualMorph ? 3.15 : timings.morph;
    if (phase === 'morph' && elapsed >= morphDuration) {
      current = destination;
      scene.bind(current, current);
      updateChapter(current);
      transition('hold');
      if (pending !== null) {
        const next = pending;
        pending = null;
        if (next !== current) morphTo(next, true);
      }
    }
    if (phase === 'outro' && elapsed >= timings.outro) transition('blackout');
    if (phase === 'blackout' && elapsed >= timings.blackout) startNextLoop();

    const morph = phase === 'morph' ? clamp(elapsed / morphDuration) : 0;
    const intro = phase === 'intro' ? clamp(elapsed / timings.intro) : 1;
    const outro = phase === 'outro' ? clamp(elapsed / timings.outro) : phase === 'blackout' ? 1 : 0;
    let autoDepth = 0;
    if (phase === 'hold') {
      const floor = current === initialChapter ? .06 : .24;
      autoDepth = floor + (.97 - floor) * step(4.5, 10.8, elapsed);
    }
    if (phase === 'morph') autoDepth = .24 + .73 * (1 - step(.5, 1, morph));
    if (phase === 'outro') autoDepth = .97;
    const desiredDepth = (spreadOverride ?? (reducedMotion ? .10 : autoDepth)) * step(.69, 1, intro);
    const finaleCompression = 1 - .96 * step(0, .42, outro);
    spread += (desiredDepth * finaleCompression - spread) * (1 - Math.exp(-dt * 3.2));
    const depthPercent = Math.round(spread * 100);
    if (lastDepth !== depthPercent) {
      lastDepth = depthPercent;
      if (document.activeElement !== depth || spreadOverride === null) depth.value = depthPercent;
      byId('depth-value').value = String(depthPercent).padStart(2, '0') + '%';
      depth.style.setProperty('--depth', depthPercent + '%');
    }

    if (phase === 'morph') animateChapter(morph);
    const progress = phase === 'intro' ? intro * .10 : phase === 'hold' ? .10 + .90 * elapsed / timings.hold : 1;
    tabs.forEach((tab, i) => {
      const fraction = i < displayed ? 1 : i > displayed ? 0 : progress;
      tab.style.setProperty('--progress', fraction);
    });
    scene.draw({ time: ambient, dt, morph, intro, outro, spread, pointer, pointerPower, orbit, zoom });
  }

  updateChapter(current);
  transition(phase);
  requestAnimationFrame(tick);
}

run().catch(error => {
  console.error(error);
  loading.textContent = '展演加载失败。请用支持 WebGL 2 的浏览器打开此页面。';
  exhibit.dataset.phase = 'error';
});
