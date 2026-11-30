import { partPackets } from './parts-data.js';

export const partCount = 6;
export const partPointCount = partCount * 10240;

export function readParts(theme) {
  const source = atob(partPackets[theme]);
  const bytes = Uint8Array.from(source, character => character.charCodeAt(0));
  const packet = new DataView(bytes.buffer);
  const positions = new Float32Array(partPointCount * 4);
  const colors = new Uint8Array(partPointCount * 3);
  for (let particle = 0; particle < partPointCount; particle++) {
    const offset = particle * 8;
    const position = particle * 4;
    const color = particle * 3;
    const weight = bytes[offset + 7] / 255;
    positions[position] = packet.getInt16(offset, true) / 4096;
    positions[position + 1] = packet.getInt16(offset + 2, true) / 4096;
    positions[position + 2] = weight * .105;
    positions[position + 3] = weight;
    colors[color] = bytes[offset + 4];
    colors[color + 1] = bytes[offset + 5];
    colors[color + 2] = bytes[offset + 6];
  }
  return { positions, colors };
}
