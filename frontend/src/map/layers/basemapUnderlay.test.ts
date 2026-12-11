import { describe, expect, it, vi } from 'vitest';

vi.mock('maplibre-gl', () => ({ default: { addProtocol: vi.fn() } }));

const { clearNoData } = await import('./basemapUnderlay');

const W = 6;
const WHITE = [255, 255, 255, 255];
const RING = [246, 248, 251, 255]; // JPEG ringing beside the no-data edge
const GREEN = [60, 90, 40, 255];

/** rows of 'w' (no-data white), 'r' (ringing), 'g' (imagery) */
function tile(rows: string[]): ImageData {
  const data = new Uint8ClampedArray(W * rows.length * 4);
  rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      data.set(c === 'w' ? WHITE : c === 'r' ? RING : GREEN, (y * W + x) * 4);
    }),
  );
  return { data, width: W, height: rows.length, colorSpace: 'srgb' } as ImageData;
}

const alpha = (img: ImageData) =>
  Array.from({ length: img.height }, (_, y) =>
    Array.from({ length: W }, (_, x) => (img.data[(y * W + x) * 4 + 3] ? 'o' : '.')).join(''),
  );

describe('clearNoData', () => {
  it('clears the white reaching the tile edge, ringing included, and keeps interior white', () => {
    const img = tile([
      'wwwwww',
      'wwwrgg',
      'wwrggg',
      'wrgwgg', // the lone interior 'w' is a white roof, not no-data
      'rggggg',
      'gggggg',
    ]);
    expect(clearNoData(img)).toBe(true);
    expect(alpha(img)).toEqual([
      '......',
      '....oo',
      '...ooo',
      '..oooo',
      '.ooooo',
      'oooooo',
    ]);
    // cleared pixels are transparent black, so filtering makes no halo
    expect([...img.data.slice(0, 4)]).toEqual([0, 0, 0, 0]);
  });

  it('leaves a tile with no edge white untouched', () => {
    const img = tile(['gggggg', 'ggwwgg', 'ggwwgg', 'gggggg']);
    const before = [...img.data];
    expect(clearNoData(img)).toBe(false);
    expect([...img.data]).toEqual(before);
  });

  it('clears a whole blank tile', () => {
    const img = tile(['wwwwww', 'wwwwww', 'wwwwww']);
    expect(clearNoData(img)).toBe(true);
    expect(img.data.every((v) => v === 0)).toBe(true);
  });
});
