import * as THREE from './vendor/three.module.min.js';
import { surfaceCount, tileCount } from './pixels.js';
import { partCount, partPointCount } from './parts.js';
import { vertexShader, fragmentShader, trailFragmentShader } from './shaders.js';

const roles = {
  upper: 0,
  lower: 1,
  stream: 2,
  rays: 3,
  trails: 4,
  streamTrails: 5,
  peel: 6,
  zoomEcho: 7,
};
const lanes = tileCount * 2;
const counts = [surfaceCount, 58 * tileCount, 40 * lanes, 11 * tileCount, 4800, 4 * lanes, partPointCount, partPointCount];
const portraitCounts = [110 * tileCount, 42 * tileCount, 28 * lanes, 8 * tileCount, 4000, 4 * lanes, 5700 * partCount, 6750 * partCount];
const spectra = [
  [[.45, .28, 1], [1, .26, .59]],
  [[1, .22, .29], [1, .72, .14]],
  [[.18, 1, .78], [.35, .42, 1]],
];
const isStream = role => role === roles.stream || role === roles.streamTrails;
const isLine = role => role === roles.trails || role === roles.streamTrails;
const usesParts = role => role === roles.peel || role === roles.zoomEcho;

export function createScene(stage, patterns, reducedMotion) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.setClearColor(0x070709);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  stage.append(renderer.domElement);

  const world = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, .13, 120);
  const shared = {
    uTime: { value: 0 },
    uMorph: { value: 0 },
    uSpread: { value: 0 },
    uIntro: { value: 0 },
    uOutro: { value: 0 },
    uSize: { value: 1 },
    uPointerPower: { value: 0 },
    uReduced: { value: Number(reducedMotion) },
    uPortrait: { value: 0 },
    uPointer: { value: new THREE.Vector2() },
    uLayerShift: { value: new THREE.Vector3() },
    uZoomAxis: { value: new THREE.Vector3(1, 0, 0) },
    uViewUp: { value: new THREE.Vector3(0, 1, 0) },
    uZoomBands: { value: new THREE.Vector4() },
    uZoomOuter: { value: new THREE.Vector2() },
    uZoomEnergy: { value: 0 },
    uSpectrumA: { value: new THREE.Vector3() },
    uSpectrumB: { value: new THREE.Vector3() },
    uNextSpectrumA: { value: new THREE.Vector3() },
    uNextSpectrumB: { value: new THREE.Vector3() },
  };
  const pointerVelocity = new THREE.Vector2();
  const zoomCues = [];
  let viewYaw = 0;
  let viewPitch = 0;
  let viewZoom = 1;
  let compact = false;

  const clouds = counts.map((count, role) => {
    const geometry = new THREE.BufferGeometry();
    const ids = new Float32Array(count * 3);
    const line = isLine(role);
    const stream = isStream(role);
    const parts = usesParts(role);
    for (let i = 0; i < count; i++) {
      const sample = line ? Math.floor(i / 2) : i;
      ids[i * 3] = stream ? sample % lanes : sample + role * 7171;
      ids[i * 3 + 1] = line ? i % 2 : 0;
      ids[i * 3 + 2] = stream ? Math.floor(sample / lanes) : parts ? i % partCount : 0;
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(ids, 3));
    geometry.setDrawRange(0, count);

    const positionNames = stream ? ['aFrom', 'aTo', 'aStreamTop', 'aStreamBase'] : ['aFrom', 'aTo'];
    const colorNames = stream ? ['aColorFrom', 'aColorTo', 'aStreamTopColor', 'aStreamBaseColor'] : ['aColorFrom', 'aColorTo'];
    for (const name of positionNames) {
      geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage));
    }
    for (const name of colorNames) {
      geometry.setAttribute(name, new THREE.BufferAttribute(new Uint8Array(count * 3), 3, true).setUsage(THREE.DynamicDrawUsage));
    }

    const material = new THREE.ShaderMaterial({
      uniforms: { ...shared, uRole: { value: role } },
      vertexShader,
      fragmentShader: line ? trailFragmentShader : fragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: role >= roles.rays && !parts ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const object = line ? new THREE.LineSegments(geometry, material) : new THREE.Points(geometry, material);
    object.frustumCulled = false;
    object.renderOrder = [7, 2, 3, 1, 0, 4, 5, 6][role];
    world.add(object);
    return { object, geometry };
  });

  function resize() {
    const { width, height } = stage.getBoundingClientRect();
    if (!width || !height) return;
    compact = width <= 730;
    const dpr = Math.min(window.devicePixelRatio || 1, compact ? 1.35 : 1.6, 2400 / width, 1500 / height);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.setViewOffset(width, height, compact ? 0 : -width * .077, compact ? -height * .018 : height * .031, width, height);
    camera.updateProjectionMatrix();
    shared.uSize.value = dpr * THREE.MathUtils.clamp(Math.min(height, width * 1.45) / 760, .70, 1.5) * 1.65;
    shared.uPortrait.value = compact ? 1 : 0;
    clouds.forEach(({ geometry }, role) => geometry.setDrawRange(0, compact ? portraitCounts[role] : counts[role]));
  }
  resize();
  new ResizeObserver(resize).observe(stage);

  function bindAttribute(geometry, name, pattern, role) {
    const buffer = geometry.getAttribute(name);
    const size = buffer.itemSize;
    const source = usesParts(role) ? pattern.parts : pattern;
    const values = size === 4 ? source.positions : source.colors;
    if (!isStream(role) && !isLine(role)) {
      buffer.array.set(values.subarray(0, buffer.array.length));
    } else if (isStream(role)) {
      const verticesPerParticle = isLine(role) ? 2 : 1;
      const stride = lanes * size * verticesPerParticle;
      for (let lane = 0; lane < lanes; lane++) {
        const sample = values.subarray(pattern.anchors[lane] * size, (pattern.anchors[lane] + 1) * size);
        for (let offset = lane * size * verticesPerParticle; offset < buffer.array.length; offset += stride) {
          buffer.array.set(sample, offset);
          if (verticesPerParticle === 2) buffer.array.set(sample, offset + size);
        }
      }
    } else {
      for (let offset = 0; offset < buffer.array.length; offset += size * 2) {
        const sample = values.subarray(offset / 2, offset / 2 + size);
        buffer.array.set(sample, offset);
        buffer.array.set(sample, offset + size);
      }
    }
    buffer.needsUpdate = true;
  }

  let binding = '';
  function bind(from, to) {
    const key = from + '/' + to;
    if (binding === key) return;
    binding = key;
    const following = index => (index + 1) % patterns.length;
    shared.uSpectrumA.value.set(...spectra[from][0]);
    shared.uSpectrumB.value.set(...spectra[following(from)][1]);
    shared.uNextSpectrumA.value.set(...spectra[to][0]);
    shared.uNextSpectrumB.value.set(...spectra[following(to)][1]);
    const pairs = [
      [from, to],
      [following(from), following(to)],
      [from, following(from)],
      [from, to],
      [from, to],
      [from, following(from)],
      [from, to],
      [from, to],
    ];
    for (const [role, { geometry }] of clouds.entries()) {
      const [a, b] = pairs[role].map(index => patterns[index]);
      const attributes = [['aFrom', a], ['aTo', b], ['aColorFrom', a], ['aColorTo', b]];
      if (isStream(role)) {
        const top = patterns[to];
        const base = patterns[following(to)];
        attributes.push(['aStreamTop', top], ['aStreamBase', base], ['aStreamTopColor', top], ['aStreamBaseColor', base]);
      }
      for (const [attribute, pattern] of attributes) bindAttribute(geometry, attribute, pattern, role);
    }
  }

  function cueZoom(time, change) {
    const strength = THREE.MathUtils.clamp(.60 + change * 3.1, .60, 1);
    const previous = zoomCues[zoomCues.length - 1];
    if (previous && time - previous.time < .11) {
      previous.strength = Math.max(previous.strength, strength);
      return;
    }
    zoomCues.push({ time, strength });
  }

  function updateZoomBands(time, visible) {
    while (zoomCues.length && time - zoomCues[0].time > 1.57) zoomCues.shift();
    let energy = 0;
    for (let band = 0; band < partCount; band++) {
      let wave = 0;
      for (const cue of zoomCues) {
        const age = time - cue.time - band * .086;
        const onset = THREE.MathUtils.smoothstep(age, 0, .30);
        const falloff = 1 - THREE.MathUtils.smoothstep(age, .32, 1.12);
        wave = Math.max(wave, onset * falloff * cue.strength);
      }
      const amplitude = wave * visible * (reducedMotion ? .38 : 1);
      if (band < 4) shared.uZoomBands.value.setComponent(band, amplitude);
      else shared.uZoomOuter.value.setComponent(band - 4, amplitude);
      energy = Math.max(energy, amplitude);
    }
    shared.uZoomEnergy.value = energy;
    return energy;
  }

  function draw({ time, dt, morph, intro, outro, spread, pointer, pointerPower, orbit, zoom }) {
    const damping = 1 - Math.exp(-dt * 5);
    pointerVelocity.lerp(pointer, damping);
    const response = 1 - Math.exp(-dt * 10);
    viewYaw = THREE.MathUtils.lerp(viewYaw, orbit.yaw, response);
    viewPitch = THREE.MathUtils.lerp(viewPitch, orbit.pitch, response);
    viewZoom = THREE.MathUtils.lerp(viewZoom, zoom, response);
    shared.uTime.value = time;
    shared.uMorph.value = morph;
    shared.uSpread.value = spread;
    shared.uIntro.value = intro;
    shared.uOutro.value = outro;
    shared.uPointer.value.copy(pointerVelocity);
    shared.uPointerPower.value = THREE.MathUtils.lerp(shared.uPointerPower.value, pointerPower, damping);

    const motion = reducedMotion ? .30 : 1;
    const lift = Math.sin(morph * Math.PI) ** 2;
    const approach = THREE.MathUtils.smoothstep(intro, .08, .88);
    const tilt = THREE.MathUtils.clamp(THREE.MathUtils.lerp(.215, compact ? 1.08 : 1.12, spread) +
      (1 - approach) * .50 * motion + lift * .045 - pointerVelocity.y * .065 * motion + viewPitch, .13, 1.33);
    const fit = Math.max(1, (compact ? .92 : .94) / camera.aspect);
    const separation = THREE.MathUtils.smoothstep(spread, .18, .88);
    const reach = THREE.MathUtils.clamp(pointerVelocity.x * .77 + pointerVelocity.y * .72, -1, 1);
    const turn = -.11 + viewYaw + Math.sin(time * .33) * (.10 + .20 * spread) * motion + pointerVelocity.x * .18 * motion + lift * .15 + (1 - approach) * -.34 * motion;
    shared.uZoomAxis.value.set(Math.cos(turn), 0, -Math.sin(turn));
    shared.uViewUp.value.set(-Math.cos(tilt) * Math.sin(turn), Math.sin(tilt), -Math.cos(tilt) * Math.cos(turn));
    const zoomEnergy = updateZoomBands(time, approach * (1 - THREE.MathUtils.smoothstep(outro, 0, .42)));
    const unfoldingRoom = zoomEnergy * (compact ? 1.48 : 1.16)
      + (1 - spread) * shared.uZoomOuter.value.y * (compact ? 4.10 : 2.46);
    const distance = (13.0 + (compact ? 2.65 : 2.9) * spread + (1 - approach) * 3.4 * motion + outro * 1.23
      + Math.abs(reach) * separation * (compact ? .72 : .55) + unfoldingRoom) * fit / viewZoom;
    const fore = (.48 + (Math.sin(time * .43) * .51 + reach * (compact ? 4.45 : 3.15)) * motion) * separation;
    const height = Math.cos(tilt) * distance;
    const plane = Math.sin(tilt) * distance;
    const target = -spread * (compact ? 1.61 : 1.25) + Math.max(0, fore - .6) * .22;
    camera.position.set(Math.sin(turn) * plane, target + height, Math.cos(turn) * plane);
    camera.lookAt(0, target, 0);
    // Depth motion follows the view axis so it does not close the visible vertical gap.
    const lateral = ((compact ? -.48 : -.69) + (Math.sin(time * .36) * .26 + pointerVelocity.x * 1.18) * motion) * separation;
    const planarFore = fore * Math.sin(tilt);
    shared.uLayerShift.value.set(
      lateral * Math.cos(turn) + planarFore * Math.sin(turn),
      fore * Math.cos(tilt) + pointerVelocity.y * .25 * separation * motion,
      planarFore * Math.cos(turn) - lateral * Math.sin(turn),
    );

    clouds[roles.rays].object.visible = intro < 1 || (outro > 0 && outro < 1);
    clouds[roles.trails].object.visible = clouds[roles.rays].object.visible;
    clouds[roles.lower].object.visible = spread > .06;
    clouds[roles.stream].object.visible = spread > .13;
    clouds[roles.streamTrails].object.visible = clouds[roles.stream].object.visible;
    clouds[roles.upper].object.visible = outro < 1;
    clouds[roles.peel].object.visible = spread > .15 && intro > .74 && outro < .68;
    clouds[roles.zoomEcho].object.visible = zoomEnergy > .014;
    renderer.render(world, camera);
  }

  return { bind, draw, cueZoom };
}
