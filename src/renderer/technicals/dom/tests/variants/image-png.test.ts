// fitScale et imagePng : une image collée tient dans ce que lit Claude (2576 px sur le grand côté, 3,75 Mpx, 3,75 Mio),
// redessinée par le navigateur (canvas) : un PNG toujours (le principal, plus strict, le lit ainsi), en JPEG s'il pèse
// plus de 3,75 Mio ; un JPEG, un GIF ou un WebP qui tient part tel quel ; illisible pour le navigateur : l'originale.
import { afterEach, expect, it, vi } from 'vitest';
import { fitScale, imagePng } from 'technicals/dom';

const MIO = 1024 * 1024;
const MAX = 3.75 * MIO;
const file = (type: string, bytes: number[] | ArrayBuffer = [1, 2, 3]) =>
  ({ type, arrayBuffer: async () => (bytes instanceof ArrayBuffer ? bytes : new Uint8Array(bytes).buffer) }) as unknown as File;
const PNG = new Uint8Array([137, 80, 78, 71]).buffer;
const JPG = new Uint8Array([255, 216]).buffer;

afterEach(() => vi.unstubAllGlobals());

// Un navigateur factice : l'image lue fait width × height ; le canvas rend `png` ou `jpeg` selon le type demandé.
function browser(o: { width?: number; height?: number; ok?: boolean; png?: ArrayBuffer; jpeg?: ArrayBuffer } = {}) {
  const { width = 4, height = 3, ok = true, png = PNG, jpeg = JPG } = o;
  const seen = { canvases: [] as { width: number; height: number }[], drawn: [] as unknown[][], types: [] as string[], filled: [] as string[] };
  vi.stubGlobal('createImageBitmap', async () => { if (!ok) throw new Error('illisible'); return { width, height, close() {} }; });
  vi.stubGlobal('OffscreenCanvas', class {
    constructor(public width: number, public height: number) { seen.canvases.push(this); }
    getContext() {
      const ctx = { fillStyle: '', globalCompositeOperation: 'source-over', drawImage: (...a: unknown[]) => seen.drawn.push(a),
        fillRect: () => seen.filled.push(`${ctx.globalCompositeOperation} ${ctx.fillStyle}`) };
      return ctx;
    }
    async convertToBlob(t: { type: string }) {
      seen.types.push(t.type);
      return { type: t.type, arrayBuffer: async () => (t.type === 'image/jpeg' ? jpeg : png) };
    }
  });
  return seen;
}

const fits = (w: number, h: number) => w <= 2576 && h <= 2576 && w * h <= 3.75e6;

it('fitScale : 2560 × 1440 tient, plus large : 2576 px, plus grande : 3,75 Mpx', () => {
  expect([fitScale(2560, 1440), fitScale(1920, 1080), fitScale(2576, 1455)]).toEqual([1, 1, 1]);
  expect(3000 * fitScale(3000, 1000)).toBeCloseTo(2576, 6);
  expect(2500 * fitScale(2500, 2500) * 2500 * fitScale(2500, 2500)).toBeCloseTo(3.75e6, 0);
});

it('fitScale : en portrait, le grand côté est la hauteur', () => {
  expect(3000 * fitScale(1000, 3000)).toBeCloseTo(2576, 6);
  expect(fitScale(1000, 2576)).toBe(1);
});

it('une capture PNG qui tient : redessinée à sa taille, rendue en PNG', async () => {
  const b = browser();
  expect(await imagePng(file('image/png'))).toEqual({ type: 'image/png', data: PNG });
  expect(b.drawn).toHaveLength(1);
  expect(b.canvases[0]).toMatchObject({ width: 4, height: 3 });
});

it('une capture de tous les écrans : redessinée à la taille de fitScale, sans dépasser les bornes', async () => {
  for (const [w, h] of [[7680, 1440], [3000, 3000], [3840, 2160], [1000, 7001], [2577, 1]]) {
    const b = browser({ width: w, height: h });
    const out = await imagePng(file('image/png'));
    const s = fitScale(w, h);
    const { width, height } = b.canvases[0];
    expect(out.type).toBe('image/png');
    expect(fits(width, height)).toBe(true);
    expect([width, height]).toEqual([Math.max(1, Math.floor(w * s + 1e-6)), Math.max(1, Math.floor(h * s + 1e-6))]);
    expect(b.drawn[0].slice(1)).toEqual([0, 0, width, height]);   // dessinée à cette taille, pas à l'original
  }
});

it('un PNG réduit plus lourd que 3,75 Mio : en JPEG', async () => {
  const b = browser({ width: 3000, height: 3000, png: new ArrayBuffer(MAX + 1) });
  const out = await imagePng(file('image/png'));
  expect(out).toEqual({ type: 'image/jpeg', data: JPG });
  expect(b.types).toEqual(['image/png', 'image/jpeg']);
  expect(b.filled).toEqual(['destination-over white']);   // un fond blanc sous le transparent, avant le JPEG seulement
});

it('un PNG réduit de 3,75 Mio pile : gardé en PNG', async () => {
  const exact = new ArrayBuffer(MAX);
  const b = browser({ png: exact });
  expect((await imagePng(file('image/png'))).data).toBe(exact);
  expect(b.types).toEqual(['image/png']);
});

it('un JPEG, un WebP ou un GIF qui tient : tel quel, pas redessiné', async () => {
  const b = browser({ width: 2560, height: 1440 });
  for (const type of ['image/jpeg', 'image/webp', 'image/gif']) {
    const out = await imagePng(file(type, [5, 6]));
    expect([out.type, [...new Uint8Array(out.data)]]).toEqual([type, [5, 6]]);
  }
  expect(b.drawn).toHaveLength(0);
});

it('un JPEG trop grand : réduit', async () => {
  const b = browser({ width: 5000, height: 1000 });
  const out = await imagePng(file('image/jpeg', [5]));
  expect(out.data).toBe(PNG);
  expect(b.canvases[0]).toMatchObject({ width: 2576, height: 515 });
});

it('un JPEG qui tient en pixels mais pèse plus de 3,75 Mio : redessiné', async () => {
  const b = browser({ width: 2000, height: 1000 });
  const out = await imagePng(file('image/jpeg', new ArrayBuffer(MAX + 1)));
  expect(out.data).toBe(PNG);
  expect(b.drawn).toHaveLength(1);
});

it('un JPEG de 3,75 Mio pile qui tient : tel quel', async () => {
  const b = browser({ width: 2000, height: 1000 });
  const out = await imagePng(file('image/jpeg', new ArrayBuffer(MAX)));
  expect([out.type, out.data.byteLength]).toEqual(['image/jpeg', MAX]);
  expect(b.drawn).toHaveLength(0);
});

it('le navigateur ne la lit pas : l’originale, telle quelle (PNG ou autre)', async () => {
  browser({ ok: false });
  for (const type of ['image/png', 'image/jpeg']) {
    const out = await imagePng(file(type, [9]));
    expect([out.type, [...new Uint8Array(out.data)]]).toEqual([type, [9]]);
  }
});
