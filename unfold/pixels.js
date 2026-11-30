const imageSize = 1280;
const tiles = 32;
const samplesPerTile = 160;
export const surfaceCount = tiles * tiles * samplesPerTile;
export const tileCount = tiles * tiles;

function random(number) {
  const value = Math.sin(number * 12.9898 + 78.233) * 43758.5453;
  return value - Math.floor(value);
}

function mortonTiles() {
  return Array.from({ length: tiles * tiles }, (_, index) => {
    let x = 0;
    let y = 0;
    for (let bit = 0; bit < 5; bit++) {
      x |= ((index >> (bit * 2)) & 1) << bit;
      y |= ((index >> (bit * 2 + 1)) & 1) << bit;
    }
    return [x, y];
  });
}

export async function readPattern(url) {
  const image = new Image();
  image.src = url;
  await image.decode();

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = imageSize;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, imageSize, imageSize);
  const { data } = ctx.getImageData(0, 0, imageSize, imageSize);
  const luminance = new Float32Array(imageSize * imageSize);
  for (let i = 0; i < luminance.length; i++) {
    const j = i * 4;
    luminance[i] = (data[j] * .2126 + data[j + 1] * .7152 + data[j + 2] * .0722) / 255;
  }

  const positions = new Float32Array(surfaceCount * 4);
  const colors = new Uint8Array(surfaceCount * 3);
  const tileSize = imageSize / tiles;
  const cdf = new Float32Array(tileSize ** 2);
  const strength = new Float32Array(cdf.length);
  const tileOrder = mortonTiles();

  for (const [tile, [tx, ty]] of tileOrder.entries()) {
    const x0 = tx * tileSize;
    const y0 = ty * tileSize;
    let sum = 0;
    for (let j = 0; j < cdf.length; j++) {
      const x = x0 + j % tileSize;
      const y = y0 + Math.floor(j / tileSize);
      const i = y * imageSize + x;
      const l = luminance[i];
      const edge = Math.max(
        Math.abs(luminance[y * imageSize + Math.max(0, x - 2)] - luminance[y * imageSize + Math.min(imageSize - 1, x + 2)]),
        Math.abs(luminance[Math.max(0, y - 2) * imageSize + x] - luminance[Math.min(imageSize - 1, y + 2) * imageSize + x])
      );
      const b = i * 4;
      const peak = Math.max(data[b], data[b + 1], data[b + 2]) / 255;
      const chroma = peak - Math.min(data[b], data[b + 1], data[b + 2]) / 255;
      const alpha = data[b + 3] / 255;
      const shape = Math.min(1, Math.pow(l, 1.7) * .89 + Math.pow(peak, 4) * chroma * .42 + edge * .84);
      strength[j] = alpha * (.10 + shape * .90);
      sum += .009 + alpha * (Math.pow(l, 2.4) * .86 + chroma * Math.pow(peak, 4) * .23 + edge * 1.24);
      cdf[j] = sum;
    }
    const shift = random(tile + 1);
    for (let n = 0; n < samplesPerTile; n++) {
      const fraction = (shift + n * .618033988749895) % 1;
      const target = fraction * sum;
      let lo = 0;
      let hi = cdf.length - 1;
      while (lo < hi) {
        const middle = (lo + hi) >>> 1;
        if (cdf[middle] < target) lo = middle + 1;
        else hi = middle;
      }
      const x = x0 + lo % tileSize;
      const y = y0 + Math.floor(lo / tileSize);
      const src = (y * imageSize + x) * 4;
      const point = n * tileOrder.length + tile;
      const p = point * 4;
      const c = point * 3;
      positions[p] = ((x + random(point * 2 + 1)) / imageSize - .5) * 7.5;
      positions[p + 1] = ((y + random(point * 2 + 2)) / imageSize - .5) * 7.5;
      positions[p + 2] = strength[lo] * .19 + (random(point + 5440) - .5) * .105;
      positions[p + 3] = strength[lo];
      colors[c] = data[src];
      colors[c + 1] = data[src + 1];
      colors[c + 2] = data[src + 2];
    }
  }
  const anchors = new Uint32Array(tileCount * 2);
  for (let lane = 0; lane < anchors.length; lane++) {
    const tile = lane % tileCount;
    const group = Math.floor(lane / tileCount);
    let best = tile;
    let score = -1;
    for (let n = group; n < 32; n += 2) {
      const index = tile + n * tileCount;
      const prominence = positions[index * 4 + 3] + .24 * random(index + 712);
      if (prominence > score) {
        best = index;
        score = prominence;
      }
    }
    anchors[lane] = best;
  }
  return { positions, colors, anchors };
}
