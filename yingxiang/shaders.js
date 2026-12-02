export const vertexShader = /* glsl */ `
uniform float uTime;
uniform float uMorph;
uniform float uSpread;
uniform float uIntro;
uniform float uOutro;
uniform float uSize;
uniform float uRole;
uniform float uPointerPower;
uniform float uReduced;
uniform float uPortrait;
uniform vec2 uPointer;
uniform vec3 uLayerShift;
uniform vec3 uZoomAxis;
uniform vec3 uViewUp;
uniform vec4 uZoomBands;
uniform vec2 uZoomOuter;
uniform float uZoomEnergy;
uniform vec3 uSpectrumA;
uniform vec3 uSpectrumB;
uniform vec3 uNextSpectrumA;
uniform vec3 uNextSpectrumB;

attribute vec4 aFrom;
attribute vec4 aTo;
attribute vec3 aColorFrom;
attribute vec3 aColorTo;
attribute vec4 aStreamTop;
attribute vec4 aStreamBase;
attribute vec3 aStreamTopColor;
attribute vec3 aStreamBaseColor;

varying vec3 vColor;
varying float vAlpha;
varying float vGlyph;
varying float vGlint;
varying float vTrail;

const float TAU = 6.28318530718;
const float PI = 3.14159265359;

float hash(float x) { return fract(sin(x * 12.9898 + 38.71) * 43758.5453); }
mat2 spin(float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)); }

vec3 plateCenter(float lower, float spread, float time) {
  float lift = mix(sin(time * .77), sin(time * .64 + 2.1), lower);
  float height = (mix(1.60, -3.75, lower) + lift * .24) * spread * mix(1.0, 1.28, uPortrait);
  return vec3(0.0, height, 0.0) + uLayerShift * (1.0 - lower * 2.0);
}

vec3 plate(vec4 uv, float lower, float spread, float time) {
  float r = length(uv.xy) / 5.3;
  float breathe = sin(time * .91 + r * 6.7) * .042;
  float rotation = mix(sin(time * .67), -sin(time * .49 + .72), lower);
  float twist = sin(time * .36) * .075 + (lower * -.58 + .30 + rotation * .15) * spread;
  float scale = mix(1.0, mix(.91, .73, lower), spread) * (1.0 + breathe * .24);
  vec2 xz = spin(twist) * uv.xy * scale;
  float surface = (xz.y * mix(-.12, .04, lower) + xz.x * rotation * .096) * spread;
  float pleat = sin(uv.x * 1.65 + time * .81) * cos(uv.y * 1.49 - time * .62);
  return vec3(xz.x, surface + uv.z * (.85 + spread * .68) + breathe + spread * pleat * .063, xz.y);
}

vec3 movingPlate(vec4 uv, float lower, float spread, float time, float energy, vec3 seed, vec3 center) {
  vec3 p = plate(uv, lower, spread, time);
  float turn = energy * (.21 + .11 * sin(uv.x * 1.8 + uv.y * 1.4));
  p.xz = mix(p.xz, spin(turn) * p.xz, .88) + (seed.xz - .5) * energy * .56;
  p.y += energy * (sin(length(uv.xy) * 1.7 - time * .96 + seed.x * 1.6) * .39 + (seed.y - .46) * 1.4);
  return p + center;
}

vec3 filament(vec3 top, vec3 base, vec3 center, float t, float time, float angle, float band, float spread) {
  float bend = sin(PI * t) * spread;
  vec3 p = mix(top, base, t);
  float roll = sin(angle * 2.0 + time * 1.04 - t * 8.5);
  float fold = sin(angle * 4.0 - time * .71 + t * 7.0);
  p.xz = center.xz + spin(bend * (roll * .22 + fold * .075 + (band - .4) * .45)) * (p.xz - center.xz);
  vec2 radial = vec2(cos(angle), sin(angle));
  float pulse = sin(angle * 2.0 + time * 1.14 - t * 11.6);
  p.xz += radial * bend * (.47 * roll + .31 * fold + (band - .5) + pulse * mix(.12, .43, band));
  p.y += bend * .17 * sin(angle * 3.0 - t * 12.0 + time * 2.2);
  return p;
}

vec3 digitalColor(vec3 color, float strength) {
  float peak = max(max(color.r, color.g), color.b);
  float floorChannel = min(min(color.r, color.g), color.b);
  float chroma = peak - floorChannel;
  vec3 saturated = mix(vec3(peak), color, 1.0 + strength * chroma * .43);
  float gain = 1.0 + min(peak, 1.0 - peak) * strength * 1.1;
  return clamp(saturated * gain, 0.0, 1.0);
}

float zoomWave(float rank) {
  if (rank < .5) return uZoomBands.x;
  if (rank < 1.5) return uZoomBands.y;
  if (rank < 2.5) return uZoomBands.z;
  if (rank < 3.5) return uZoomBands.w;
  if (rank < 4.5) return uZoomOuter.x;
  return uZoomOuter.y;
}

vec3 unfoldPart(vec3 p, float rank, float wave) {
  float expansion = (.105 + rank * .073) * wave;
  vec3 relative = vec3(p.x - uLayerShift.x, 0.0, p.z - uLayerShift.z);
  vec3 along = uZoomAxis * dot(relative, uZoomAxis);
  return p + (along + (relative - along) * .66) * expansion;
}

void main() {
  float id = position.x;
  vec3 seed = vec3(hash(id + 11.0), hash(id + 97.0), hash(id + 541.0));
  float time = uTime * mix(1.0, .22, uReduced);
  float spread = uSpread;
  float m = smoothstep(.12 * seed.x, .78 + seed.z * .22, uMorph);
  float energy = sin(m * PI);
  vec4 uv = mix(aFrom, aTo, m);
  float lower = step(.5, uRole);
  vec3 topCenter = plateCenter(0.0, spread, time);
  vec3 baseCenter = plateCenter(1.0, spread, time);
  vec3 tone = digitalColor(mix(aColorFrom, aColorTo, m), .45 + spread * .38);
  vec3 p;
  float outer = smoothstep(3.29, 3.76, max(abs(uv.x), abs(uv.y)));
  float grain = .76 + .24 * seed.z;
  float alpha = (.13 + .83 * pow(uv.w, .75)) * grain * mix(1.0, .71, outer);
  float size = mix(1.12, 1.94, uv.w) * (.85 + .37 * seed.x);
  float pointNoise = sin(time * .9 + seed.y * TAU + uv.x * .69 + uv.y * .55);
  float tail = smoothstep(.42, .95, spread) * smoothstep(.68, 1.0, seed.z);
  float open = smoothstep(.23 + .22 * seed.x, .77 + .21 * seed.y, uIntro);
  float release = smoothstep(.05 + seed.y * .34, .8 + .20 * seed.z, uOutro);
  float angle = seed.x * TAU + seed.y * .55;

  vGlyph = 0.0;
  vGlint = 0.0;
  vTrail = position.y;
  if (uRole < 1.5) {
    p = movingPlate(uv, lower, spread, time, energy, seed, mix(topCenter, baseCenter, lower));
    p.y += tail * (seed.x - .64) * 1.04;
    p.xz += tail * (seed.xz - .5) * .40;
    alpha *= 1.0 - tail * .41;
    size *= 1.0 - spread * .19;
    if (lower > .5) {
      alpha *= smoothstep(.06, .71, spread) * (.74 + .15 * energy);
      size *= .91;
    } else {
      alpha *= 1.0 - .97 * smoothstep(.045, .61, uZoomEnergy);
    }
    if (uIntro < 1.0) {
      float coil = angle + .99 * (1.0 - open) + time * .52;
      float radius = .08 + (1.0 - smoothstep(.03, .43, uIntro)) * (1.0 + seed.z * 9.0);
      vec3 start = vec3(cos(coil) * radius, (seed.y - .44) * radius * 1.2, sin(coil) * radius);
      p = mix(start, p, open);
      alpha *= mix(.10 * smoothstep(.0, .20, uIntro), 1.0, open);
      alpha *= mix(1.0, open, lower);
      size *= mix(.74, 1.0, open);
    }
    if (uOutro > 0.0) {
      vec2 spiral = spin(release * (.18 + seed.z * .80)) * uv.xy;
      p.xz = mix(p.xz, spiral, release) + vec2(cos(angle), sin(angle)) * release * release * (1.4 + seed.x * 4.0);
      p.y += release * (1.4 + seed.y * 6.3) * mix(-.8, 1.1, step(.29, seed.z));
      alpha *= 1.0 - smoothstep(.41 + seed.x * .18, .92, release);
      size *= 1.0 - .36 * release;
    }
  } else if (uRole < 2.5 || (uRole > 4.5 && uRole < 5.5)) {
    float line = step(4.5, uRole);
    vec4 topUV = mix(aFrom, aStreamTop, m);
    vec4 baseUV = mix(aTo, aStreamBase, m);
    vec2 anchor = mix(topUV.xy, baseUV.xy, .5);
    float azimuth = atan(anchor.y, anchor.x);
    float radius = length(anchor) / 5.3;
    float rate = .29 + seed.z * .25 + radius * .09 + energy * .09;
    float ordinal = position.z;
    float grainSeed = fract(seed.x + ordinal * .754877666);
    float start = fract(seed.y + ordinal * .618033989 + line * .381966011 + time * rate);
    float t = clamp(start - line * position.y * (.035 + grainSeed * .064 + energy * .027), 0.0, 1.0);
    vec3 top = movingPlate(topUV, 0.0, spread, time, energy, seed, topCenter);
    vec3 base = movingPlate(baseUV, 1.0, spread, time, energy, seed, baseCenter);
    p = filament(top, base, mix(topCenter, baseCenter, t), t, time, azimuth, seed.x, spread);
    p.xz += (vec2(grainSeed, fract(grainSeed * 7.23)) - .5) * sin(PI * t) * spread * .20 * (1.0 - line);
    vec3 topColor = mix(aColorFrom, aStreamTopColor, m);
    vec3 baseColor = mix(aColorTo, aStreamBaseColor, m);
    vec3 tintA = mix(uSpectrumA, uNextSpectrumA, m);
    vec3 tintB = mix(uSpectrumB, uNextSpectrumB, m);
    float beat = sin(time * 3.8 - t * 19.0 + azimuth * 3.0 + radius * 6.0);
    float wave = smoothstep(.12, .94, beat * .5 + .5);
    float band = pow(.5 + .5 * sin(azimuth * 9.0 + radius * 13.7 - time * 1.43 + t * 9.3), 2.8);
    float pigment = max(topUV.w, baseUV.w);
    float pulse = (.26 + .74 * band) * (.30 + .70 * wave);
    vec3 spectral = mix(tintA, tintB, smoothstep(.12, .88, t));
    tone = digitalColor(mix(mix(topColor, baseColor, t), spectral, .32 + .49 * pulse), .94);
    float gate = smoothstep(.12, .63, spread) * smoothstep(.54, .93, uIntro) * (1.0 - smoothstep(.12, .81, uOutro));
    float charge = mix(.83, 1.09, energy);
    float life = smoothstep(.0, .07, t) * (1.0 - smoothstep(.91, 1.0, t));
    alpha = gate * life * charge * (.09 + .66 * pow(pigment, .75)) * (.37 + pulse * 1.0);
    alpha *= 1.0 - .61 * smoothstep(.23, .86, spread);
    size = (.91 + grainSeed * .82 + pulse * .38) * (1.0 + energy * .16);
    if (line > .5) {
      alpha *= (.26 + pulse * .48) * smoothstep(.19, .79, pigment);
    } else {
      vTrail = smoothstep(.43, .98, grainSeed) * (1.0 + pulse * .75);
      vGlint = pulse * .28;
      if (grainSeed > .993 && pulse > .28 && spread > .35) {
        size *= 3.9;
        vGlyph = 1.0 + floor(seed.z * 6.0);
        tone = mix(tone, vec3(1.0), .28);
        alpha *= 1.31;
      }
    }
  } else if (uRole > 5.5) {
    if (uv.w <= .0001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 1.0;
      vColor = vec3(0.0);
      vAlpha = 0.0;
      return;
    }
    float rank = position.z;
    float weight = pow(uv.w, .81);
    float life = smoothstep(.74, .98, uIntro) * (1.0 - smoothstep(.12, .64, uOutro));
    vec3 source = movingPlate(uv, 0.0, spread, time, energy, seed, topCenter);

    if (uRole < 6.5) {
      // Each part was sampled separately from the artist's supplied breakdown.
      float tier = 5.0 - rank;
      float threshold = .13 + tier * .085;
      float opened = smoothstep(threshold, threshold + .25, spread);
      float fraction = opened * (.23 + tier * .109);
      float swing = sin(time * .67 + tier * .98);
      vec3 support = movingPlate(uv, 1.0, spread, time, energy, seed, baseCenter);
      p = mix(source, support, fraction);
      vec3 center = mix(topCenter, baseCenter, fraction);
      float turn = opened * ((tier - 2.0) * .095 + swing * .061);
      p.xz = center.xz + spin(turn) * (p.xz - center.xz);
      float panelHeight = dot(p - center, uViewUp);
      p -= uViewUp * panelHeight * opened * (.55 + tier * .024);
      float curl = sin(uv.x * .74 + uv.y * .29 + tier * .69 + time * .62);
      p.y += opened * .11 * swing + sin(opened * PI) * curl * .42;
      alpha = life * opened * weight * (.51 + seed.y * .16);
      size = 1.12 + weight * .48;
      vGlint = weight * .105;
    } else {
      float wave = zoomWave(rank);
      p = unfoldPart(source, rank, wave);
      p.y += wave * rank * .068;
      alpha = life * smoothstep(.045, .61, uZoomEnergy) * weight * (.99 + wave * .15);
      size = 1.29 + weight * .61;
      vGlint = wave * weight * .17;
    }
  } else {
    float line = step(3.5, uRole);
    float lane = floor(seed.x * 29.0);
    float laneAngle = hash(lane + 7.0) * TAU;
    float rate = .19 + hash(lane) * .14;
    float direction = mix(-1.0, 1.0, step(.001, uOutro));
    float head = fract(seed.z + direction * time * rate);
    float travel = clamp(head - direction * line * position.y * (.047 + .062 * seed.y), 0.0, 1.0);
    float breath = sin(uIntro * PI) * (1.0 - smoothstep(.55, .96, uIntro));
    float wave = sin(uOutro * PI) * (1.0 - smoothstep(.76, 1.0, uOutro));
    float extension = max(breath, wave);
    float r = pow(travel, 1.39) * (3.5 + hash(lane + 77.0) * 12.7) * (.19 + extension);
    float width = (.019 + .034 * seed.z) * (seed.y - .5);
    float turn = laneAngle + r * (.062 * sin(lane * .81) + .012 * sin(time * 1.5)) + width;
    float height = (hash(lane + 19.0) - .50) * (r * 1.65 + .50) + width * r * 1.8;
    vec3 ingress = vec3(cos(turn) * r, height, sin(turn) * r);
    vec3 egress = vec3(cos(turn) * r * .63, height * .85 + travel * (2.0 + hash(lane + 93.0) * 7.7), sin(turn) * r * .64);
    p = mix(ingress, egress, smoothstep(.01, .45, uOutro));
    alpha = max(breath * smoothstep(.015, .24, uIntro), wave);
    alpha *= (.23 + uv.w * .55) * sin(travel * PI) * (.65 + .35 * grain);
    alpha *= mix(1.0, .43, line);
    size = .96 + seed.y * 1.34;
    vGlint = .19;
  }

  vec4 world = vec4(p, 1.0);
  vec4 view = modelViewMatrix * world;
  vec4 clip = projectionMatrix * view;
  if ((uRole < 2.5 || uRole > 4.5) && uPointerPower > .001) {
    vec2 screen = clip.xy / max(.01, clip.w);
    vec2 diff = screen - uPointer;
    diff.x *= projectionMatrix[1][1] / projectionMatrix[0][0];
    float radius = length(diff);
    float force = exp(-radius * radius * 28.0) * uPointerPower;
    vec2 tangent = vec2(-diff.y, diff.x);
    vec2 push = diff * 1.8 + tangent * (pointNoise * 1.31);
    view.xy += push * force * 1.75;
    view.z += (seed.y - .27) * force * .83;
    alpha *= 1.0 - .20 * force;
    clip = projectionMatrix * view;
  }

  float distanceFade = smoothstep(.4, 3.6, -view.z) * (1.0 - smoothstep(23.0 + uPortrait * 11.0, 44.0 + uPortrait * 17.0, -view.z));
  gl_Position = clip;
  gl_PointSize = clamp(size * uSize * ((12.4 + uPortrait * 6.0) / max(-view.z, 1.0)), .55, 14.0);
  vAlpha = alpha * distanceFade;
  vColor = tone;
  vGlint += uv.w * .10 * (pointNoise * .5 + .5);
}
`;

export const fragmentShader = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
varying float vGlyph;
varying float vGlint;
varying float vTrail;

float glyph(vec2 xy, float kind) {
  vec2 g = abs(xy);
  float vertical = 1.0 - smoothstep(.08, .23, g.x);
  float horizontal = 1.0 - smoothstep(.08, .23, g.y);
  float diagonal = 1.0 - smoothstep(.09, .25, abs(g.x - g.y));
  if (kind < 1.5) return max(vertical, horizontal) * (1.0 - smoothstep(.61, .84, max(g.x, g.y)));
  if (kind < 2.5) return horizontal * (1.0 - smoothstep(.65, .88, g.x));
  if (kind < 3.5) return diagonal * (1.0 - smoothstep(.61, .84, max(g.x, g.y)));
  if (kind < 4.5) return 1.0 - smoothstep(.08, .23, abs(length(xy * vec2(1.25, .9)) - .61));
  if (kind < 5.5) return vertical * (1.0 - smoothstep(.63, .84, g.y));
  return (1.0 - smoothstep(.07, .19, abs(g.y - .28))) * (1.0 - smoothstep(.57, .8, g.x));
}

void main() {
  vec2 uv = gl_PointCoord * 2.0 - 1.0;
  if (vGlyph < .5) uv.x *= 1.0 + vTrail * 1.3;
  float r2 = dot(uv, uv);
  float core = exp(-2.75 * r2) * (1.0 - smoothstep(.68, 1.0, r2));
  float aura = (1.0 - smoothstep(.15, 1.0, r2)) * vGlint * .38;
  float shape = vGlyph > .5 ? glyph(uv, vGlyph) : core + aura;
  if (shape * vAlpha < .007) discard;
  gl_FragColor = vec4(vColor, clamp(shape * vAlpha, 0.0, 1.0));
}
`;

export const trailFragmentShader = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
varying float vTrail;

void main() {
  float opacity = vAlpha * pow(1.0 - vTrail, 1.45);
  if (opacity < .012) discard;
  gl_FragColor = vec4(vColor, opacity);
}
`;
