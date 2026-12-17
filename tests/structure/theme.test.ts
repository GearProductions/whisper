// Règles de structure : le thème. Elles lisent le code au lieu d'observer un
// comportement ; une retouche se signale dans la PR. Aucune couleur en dur dans la
// page hors de core/ui/theme.css ; prefers-color-scheme dans ce seul fichier ; le
// principal ne suit jamais le thème du système (themeSource jamais 'system', aucun
// shouldUseDarkColors) ; la palette claire redéfinit toute variable de la sombre ;
// --vc-wait, réservée, n'a la teinte d'aucune autre variable. Ne connaît pas le
// comportement de l'appli. Utilisée par npm test.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sources, withoutComments } from './sources';

const root = resolve(__dirname, '../..');
const themePath = resolve(root, 'src/renderer/core/ui/theme.css');
const theme = withoutComments(readFileSync(themePath, 'utf8'));

const COLOR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;
const hasColor = (text: string) => COLOR.test(withoutComments(text));

const vars = (block: string) => new Map([...block.matchAll(/(--vc-[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const dark = vars(/:root\s*\{([\s\S]*?)\}/.exec(theme)?.[1] ?? '');
const light = vars(/@media\s*\(prefers-color-scheme:\s*light\)\s*\{\s*:root\s*\{([\s\S]*?)\}\s*\}/.exec(theme)?.[1] ?? '');
const NOT_COLORS = ['--vc-radius', '--vc-sans', '--vc-mono'];

describe('le thème : les couleurs vivent dans theme.css', () => {
  it('aucune couleur (#…, rgb(), hsl()) dans la page hors de theme.css et des tests', () => {
    const all = sources(resolve(root, 'src/renderer'), /\.(tsx?|mjs|css|html)$/);
    expect(all.length).toBeGreaterThan(10);
    const flagged = all.filter(([p, s]) => p !== themePath && hasColor(s)).map(([p]) => p.slice(root.length + 1));
    expect(flagged).toEqual([]);
  });

  it('témoin : une couleur en dur est relevée, un commentaire ou une variable non', () => {
    expect(hasColor('a { color: #fff; }')).toBe(true);
    expect(hasColor('a { box-shadow: 0 0 4px rgba(0, 0, 0, 0.4); }')).toBe(true);
    expect(hasColor('a { color: hsl(10 50% 50%); }')).toBe(true);
    expect(hasColor('/* #fff */ #lightbox { color: var(--vc-text); }')).toBe(false);
  });

  it('prefers-color-scheme : dans theme.css seulement (la page ne lit que le média)', () => {
    const all = sources(resolve(root, 'src/renderer'), /\.(tsx?|mjs|css|html)$/);
    const users = all.filter(([, s]) => /prefers-color-scheme/.test(withoutComments(s))).map(([p]) => p);
    expect(users).toEqual([themePath]);
  });
});

describe('le thème : seul le réglage Apparence le choisit', () => {
  const main = sources(resolve(root, 'src/main')).map(([p, s]) => [p.slice(root.length + 1), withoutComments(s)] as const);

  it('themeSource n’est jamais posé à « system »', () => {
    expect(main.filter(([, s]) => /themeSource[^;\n]*['"`]system['"`]/.test(s)).map(([p]) => p)).toEqual([]);
  });

  it('aucun shouldUseDarkColors dans le principal', () => {
    expect(main.filter(([, s]) => /shouldUseDarkColors/.test(s)).map(([p]) => p)).toEqual([]);
  });
});

describe('le thème : les deux palettes', () => {
  it('la palette claire redéfinit toute variable de la sombre (hors rayon et polices)', () => {
    expect(dark.size).toBeGreaterThan(40);
    const missing = [...dark.keys()].filter((k) => !NOT_COLORS.includes(k) && !light.has(k));
    expect(missing).toEqual([]);
  });

  it('--vc-wait existe dans les deux et aucune autre variable n’en prend la valeur', () => {
    for (const palette of [dark, light]) {
      const wait = palette.get('--vc-wait');
      expect(wait).toBeTruthy();
      expect([...palette].filter(([k, v]) => k !== '--vc-wait' && v === wait).map(([k]) => k)).toEqual([]);
    }
  });

  it('--vc-ink, l’encre des aplats pleins, reste lisible (4,5 : 1) sur l’accent, le micro et le rouge de chaque thème', () => {
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    for (const palette of [dark, light]) {
      for (const fill of ['--vc-accent', '--vc-mic', '--vc-ko']) {
        expect(contrast(palette.get('--vc-ink')!, palette.get(fill)!), fill).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('le fond clair n’est pas du blanc pur', () => {
    expect(light.get('--vc-bg')).toBeTruthy();
    expect(light.get('--vc-bg')).not.toMatch(/^#f{3}(f{3})?$/i);
  });
});
