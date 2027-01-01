export const size = 32;

/** Draws a symmetric pattern in ARGB network order, stable for each application. */
export function fallbackIcon(id: string): Buffer {
  let hash = 0;
  for (const c of id) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0;
  const color = 0xff203040 + (hash & 0x7f7f7f);
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (Math.hypot(Math.max(0, Math.abs(x - 15.5) - 9), Math.max(0, Math.abs(y - 15.5) - 9)) > 7)
        continue;
      const col = Math.floor((x - 6) / 4);
      const row = Math.floor((y - 6) / 4);
      const inside = col >= 0 && col < 5 && row >= 0 && row < 5;
      const ink = inside && (hash | 128) & (1 << (row * 3 + Math.min(col, 4 - col)));
      pixels.writeUInt32BE(ink ? 0xffffffff : color, (y * size + x) * 4);
    }
  }
  return pixels;
}

export function withBadge(base: Buffer) {
  const pixels = Buffer.from(base);
  for (let y = 0; y < 14; y++) {
    for (let x = size - 14; x < size; x++) {
      const distance = Math.hypot(x - (size - 7), y - 6);
      if (distance <= 6.5)
        pixels.writeUInt32BE(distance <= 5 ? 0xffdc2638 : 0xffffffff, (y * size + x) * 4);
    }
  }
  return pixels;
}
