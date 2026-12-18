// L'échelle d'une image jointe (imageScale) : le maximum que lisent les modèles actuels, 2576 px sur le grand côté et
// 3,75 mégapixels ; une capture en 1440p passe entière. Et prepareImage : une image que le principal ne sait pas
// décoder, d'un format accepté et de 3,75 Mio au plus, part telle quelle ; au-delà ou d'un autre format, null.
import { describe, expect, it, vi } from 'vitest';

// Un faux nativeImage : `decoded` est l'image que « décode » createFromBuffer (null = illisible).
let decoded: { w: number; h: number } | null = null;
const fake = (w: number, h: number): unknown => {
  const img: Record<string, unknown> = {
    isEmpty: () => false,
    getSize: () => ({ width: w, height: h }),
    resize: ({ width, height }: { width: number; height: number }) => fake(width, height),
    toPNG: () => Buffer.from(`png ${w}x${h}`),
    toJPEG: () => Buffer.from(`jpeg ${w}x${h}`),
  };
  return img;
};
vi.mock('electron', () => ({
  nativeImage: {
    createFromBuffer: () => (decoded ? fake(decoded.w, decoded.h) : { isEmpty: () => true }),
  },
}));
const { imageScale, prepareImage } = await import('technicals/images');

const MAX = 3.75 * 1024 * 1024;
const bytes = (n: number) => Buffer.alloc(n, 7);

describe('imageScale', () => {
  it('une capture 2560×1440, une image 1080p, un petit visuel : entières (1)', () => {
    expect([imageScale(2560, 1440), imageScale(1920, 1080), imageScale(800, 600)]).toEqual([1, 1, 1]);
  });

  it('plus longue que 2576 px : réduite à 2576 sur le grand côté', () => {
    expect(Math.round(3000 * imageScale(3000, 1000))).toBe(2576);
  });

  it('au-delà de 3,75 Mpx sans dépasser 2576 px de côté : réduite à 3,75 Mpx', () => {
    const s = imageScale(2500, 2500);
    expect(s).toBeLessThan(1);
    expect(Math.round(2500 * s * 2500 * s)).toBe(3_750_000);
  });
});

describe('prepareImage, image illisible ici', () => {
  // n octets qui commencent par l'en-tête du type (le reste n'est pas une image) ; sans en-tête connu : des 7.
  const HEAD: Record<string, string> = {
    'image/png': '\x89PNG\r\n\x1a\n', 'image/jpeg': '\xff\xd8\xff\xe0', 'image/gif': 'GIF89a', 'image/webp': 'RIFF\0\0\0\0WEBP',
  };
  const file = (type: string | undefined, n: number) =>
    n ? Buffer.concat([Buffer.from(HEAD[type ?? ''] ?? '', 'latin1'), bytes(n)]).subarray(0, n) : bytes(0);
  const unreadable = (type: string | undefined, n: number, extra: object = {}, data = file(type, n)) => {
    decoded = null;
    return prepareImage({ type, data, ...extra });
  };

  it('un PNG, un JPEG, un GIF, un WebP illisibles à l\'en-tête juste, de 3,75 Mio au plus : tels quels', () => {
    for (const type of ['image/png', 'image/jpeg', 'image/gif', 'image/webp']) {
      expect(unreadable(type, 100)).toEqual({ mediaType: type, data: file(type, 100).toString('base64') });
    }
  });

  it('un GIF déclaré image/png, un PNG déclaré image/jpeg, des octets quelconques : null', () => {
    expect(unreadable('image/png', 100, {}, file('image/gif', 100))).toBeNull();
    expect(unreadable('image/jpeg', 100, {}, file('image/png', 100))).toBeNull();
    expect(unreadable('image/png', 100, {}, bytes(100))).toBeNull();
    expect(unreadable('image/webp', 100, {}, Buffer.from('RIFF\0\0\0\0WAVE'))).toBeNull();
  });

  it('exactement 3,75 Mio : tel quel ; un octet de plus : null', () => {
    expect(unreadable('image/png', MAX)?.mediaType).toBe('image/png');
    expect(unreadable('image/png', MAX + 1)).toBeNull();
  });

  it('illisible et plus lourd que 3,75 Mio : null', () => {
    expect(unreadable('image/jpeg', 5 * 1024 * 1024)).toBeNull();
  });

  it('illisible, d\'un format refusé : null', () => {
    expect(unreadable('image/bmp', 100)).toBeNull();
    expect(unreadable('image/bmp', 100, {}, file('image/png', 100))).toBeNull();
    expect(unreadable('image/tiff', 100)).toBeNull();
    expect(unreadable(undefined, 100)).toBeNull();
  });

  it('le format vient de type, pas du nom', () => {
    expect(unreadable(undefined, 100, { name: 'capture.png' }, file('image/png', 100))).toBeNull();
    expect(unreadable('image/bmp', 100, { name: 'capture.png' }, file('image/png', 100))).toBeNull();
    expect(unreadable('image/png', 100, { name: 'capture.bmp' })?.mediaType).toBe('image/png');
  });

  it('sans données, ou vides : null', () => {
    expect(prepareImage(null)).toBeNull();
    expect(prepareImage({ type: 'image/png' })).toBeNull();
    expect(unreadable('image/png', 0)).toBeNull();
  });
});

describe('prepareImage, image lisible', () => {
  it('petite et d\'un format accepté : telle quelle', () => {
    decoded = { w: 800, h: 600 };
    expect(prepareImage({ type: 'image/png', data: bytes(100) })).toEqual({ mediaType: 'image/png', data: bytes(100).toString('base64') });
  });

  it('trop grande : réduite comme avant, en PNG', () => {
    decoded = { w: 3000, h: 1000 };
    const out = prepareImage({ type: 'image/png', data: bytes(100) });
    expect(out?.mediaType).toBe('image/png');
    expect(Buffer.from(out!.data, 'base64').toString()).toBe('png 2576x859');
  });

  it('lisible d\'un format refusé : réencodée en PNG', () => {
    decoded = { w: 800, h: 600 };
    const out = prepareImage({ type: 'image/bmp', data: bytes(100) });
    expect(out?.mediaType).toBe('image/png');
    expect(Buffer.from(out!.data, 'base64').toString()).toBe('png 800x600');
  });
});
