import { readPattern } from './pixels.js';
import { createScene } from './scene.js';

const chapters = [
  { key: 'ming', name: '鸣', en: 'MÍNG', caption: '虎座鸟架鼓纹样', accent: '#e98adf' },
  { key: 'zhi', name: '织', en: 'ZHĪ', caption: '龙凤虎纹绣罗单衣', accent: '#ffac62' },
  { key: 'rong', name: '容', en: 'RÓNG', caption: '东周铜盖豆', accent: '#74f1d7' },
];

if (new URLSearchParams(window.location.search).get('view') === 'mobile') {
  document.documentElement.dataset.view = 'mobile';
}
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const timings = { intro: 5.4, hold: 10.4, morph: 3.9, outro: 5.9, blackout: 1.0 };
const step = (lo, hi, x) => {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
const clamp = value => Math.max(0, Math.min(1, value));
const byId = id => document.getElementById(id);
const stage = byId('stage');
const exhibit = document.querySelector('.exhibit');
const loading = byId('loading');
const closing = byId('closing');
const play = byId('play');
const depth = byId('depth');
const chapterPanel = byId('chapter-panel');
const incomingPanel = byId('chapter-incoming');
const tabs = [...document.querySelectorAll('[data-chapter]')];

async function run() {
  const patterns = await Promise.all(chapters.map(({ key }) => {
    const embedded = byId('pattern-' + key);
    return readPattern(embedded?.textContent ?? './assets/' + key + '.png');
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
  let touch = null;
  let lastTouchEnded = -Infinity;
  const pointer = { x: 0, y: 0 };

  loading.hidden = true;
  scene.bind(current, current);

  function updateChapter(index) {
    if (displayed === index) return;
    displayed = index;
    const chapter = chapters[index];
    const number = String(index + 1).padStart(2, '0');
    exhibit.style.setProperty('--accent', chapter.accent);
    byId('chapter-number').textContent = number;
    byId('chapter-name').textContent = chapter.name;
    byId('chapter-en').textContent = chapter.en;
    byId('chapter-caption').textContent = chapter.caption;
    byId('announcer').textContent = chapter.name + '，' + chapter.caption;
    tabs.forEach((tab, i) => {
      if (i === index) tab.setAttribute('aria-current', 'true');
      else tab.removeAttribute('aria-current');
    });
  }

  function prepareIncomingChapter(index) {
    const chapter = chapters[index];
    incomingPanel.querySelector('.chapter-number span').textContent = String(index + 1).padStart(2, '0');
    incomingPanel.querySelector('.chapter-title').textContent = chapter.name;
    incomingPanel.querySelector('.transliteration').textContent = chapter.en;
    incomingPanel.querySelector('.caption').textContent = chapter.caption;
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
    const finished = phase === 'end';
    byId('play-label').textContent = finished ? '重看展演' : showing ? '暂停展演' : '继续展演';
    byId('play-icon').className = showing && !finished ? 'pause' : 'play';
  }

  function transition(nextPhase) {
    phase = nextPhase;
    elapsed = 0;
    exhibit.dataset.phase = phase;
    closing.hidden = phase !== 'end';
    animateChapter(0);
    updatePlay();
  }

  function morphTo(index, manual = false) {
    if (['intro', 'morph', 'outro', 'blackout'].includes(phase)) {
      pending = index;
      return;
    }
    if (phase === 'end') {
      current = index;
      destination = index;
      showing = true;
      scene.bind(index, index);
      updateChapter(index);
      spread = 0;
      spreadOverride = null;
      transition(reducedMotion ? 'hold' : 'intro');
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

  function restart() {
    current = initialChapter;
    destination = initialChapter;
    pending = null;
    spread = 0;
    spreadOverride = null;
    showing = true;
    scene.bind(current, current);
    updateChapter(current);
    transition(reducedMotion ? 'hold' : 'intro');
  }

  function togglePlay() {
    if (phase === 'end') restart();
    else {
      showing = !showing;
      updatePlay();
    }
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

  stage.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' || !event.isPrimary) return;
    touch = { id: event.pointerId, x: event.clientX, y: event.clientY, depth: spreadOverride ?? spread, direction: null };
    stage.setPointerCapture(event.pointerId);
    updatePointer(event);
  });
  stage.addEventListener('pointermove', event => {
    if (event.pointerType === 'mouse') {
      updatePointer(event);
      return;
    }
    if (touch?.id !== event.pointerId) return;
    const dx = event.clientX - touch.x;
    const dy = event.clientY - touch.y;
    if (!touch.direction && Math.hypot(dx, dy) > 10) touch.direction = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
    updatePointer(event);
    if (touch.direction === 'vertical') {
      spreadOverride = clamp(touch.depth - dy / Math.max(170, stage.clientHeight * .34));
    }
  });
  function finishTouch(event) {
    if (touch?.id !== event.pointerId) return;
    const distance = Math.hypot(event.clientX - touch.x, event.clientY - touch.y);
    const tapped = event.type === 'pointerup' && !touch.direction && distance < 12;
    touch = null;
    lastTouchEnded = performance.now();
    releasePointer();
    if (tapped) advance();
  }
  stage.addEventListener('pointerup', finishTouch);
  stage.addEventListener('pointercancel', finishTouch);
  stage.addEventListener('pointerleave', () => {
    if (!touch) releasePointer();
  });
  stage.addEventListener('click', event => {
    if (event.pointerType !== 'touch' && performance.now() - lastTouchEnded > 700) advance();
  });
  stage.addEventListener('wheel', event => {
    event.preventDefault();
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1;
    spreadOverride = clamp((spreadOverride ?? spread) + event.deltaY * scale * .0013);
  }, { passive: false });
  stage.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    loading.textContent = '正在恢复三维展演';
    loading.hidden = false;
  }, true);
  stage.addEventListener('webglcontextrestored', () => { loading.hidden = true; }, true);
  depth.addEventListener('input', () => { spreadOverride = Number(depth.value) / 100; });
  tabs.forEach((tab, i) => tab.addEventListener('click', () => morphTo(i, true)));
  play.addEventListener('click', togglePlay);
  byId('replay').addEventListener('click', restart);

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
    if (phase === 'blackout' && elapsed >= timings.blackout) {
      showing = false;
      transition('end');
      if (pending !== null) {
        const next = pending;
        pending = null;
        morphTo(next, true);
      }
    }

    const morph = phase === 'morph' ? clamp(elapsed / morphDuration) : 0;
    const intro = phase === 'intro' ? clamp(elapsed / timings.intro) : 1;
    const outro = phase === 'outro' ? clamp(elapsed / timings.outro) : phase === 'blackout' || phase === 'end' ? 1 : 0;
    let autoDepth = 0;
    if (phase === 'hold') {
      const floor = current === initialChapter ? .06 : .46;
      autoDepth = floor + (.97 - floor) * step(.65, 4.8, elapsed);
    }
    if (phase === 'morph') autoDepth = .46 + .51 * (1 - step(.58, 1, morph));
    const desiredDepth = spreadOverride ?? (reducedMotion ? .10 : autoDepth);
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
    scene.draw({ time: ambient, dt, morph, intro, outro, spread, pointer, pointerPower });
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
