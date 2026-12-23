// Règles de structure : les deux langues de l'écran. Un texte français montré par la page est dans la
// table `fr` d'une paire fr / en, jamais écrit en dur ; les deux tables d'un panneau livré ont les mêmes textes (ses
// mots français hors de la table sont ceux des fichiers qu'il lit). Repère le français à ses accents et à ses guillemets : un mot sans accent passe. Côté principal, `say` et le
// typage obligent déjà la paire. Ne connaît pas le comportement de l'appli. Utilisée par npm test.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sources, withoutComments } from './sources';

const root = resolve(__dirname, '../..');
const panels = resolve(root, 'resources/vibecoder/plugin/panels');

// Sans la valeur des clés `fr:` et des tables `const fr =` : un objet, une fonction ou une chaîne, jusqu'à la virgule ou la fermeture de son niveau.
function withoutFrench(text: string): string {
  const at = /\bfr(?::| =) /.exec(text);
  if (!at) return text;
  let i = at.index + at[0].length, depth = 0, quote = '';
  for (; i < text.length; i += 1) {
    const c = text[i];
    if (quote) { if (c === '\\') i += 1; else if (c === quote) quote = ''; continue; }
    if (/['"`]/.test(c)) quote = c;
    else if (/[{([]/.test(c)) depth += 1;
    else if (/[})\]]/.test(c) && --depth < 0) break;
    else if (c === ',' && !depth) break;
  }
  return text.slice(0, at.index) + withoutFrench(text.slice(i));
}
const FRENCH = /[éèêàâçôîùûÉÈÀÊ«»]/;
const hardcoded = (text: string) => withoutFrench(withoutComments(text)).split('\n').filter((l) => FRENCH.test(l)).map((l) => l.trim());

describe('les deux langues', () => {
  it('la page : aucun texte français hors d’une table fr', () => {
    const all = sources(resolve(root, 'src/renderer'), /\.tsx$/);
    expect(all.length).toBeGreaterThan(10);
    expect(all.flatMap(([p, s]) => hardcoded(s).map((l) => `${p.slice(root.length + 1)} : ${l}`))).toEqual([]);
  });

  it('témoin : un texte en dur est relevé ; une paire, un commentaire non', () => {
    expect(hardcoded('<p>Déjà lu</p>')).toEqual(['<p>Déjà lu</p>']);
    expect(hardcoded('const T = { fr: { a: \'d\\\'été, là\', b: (n) => `${n} à lire` }, en: { a: \'é\' } };')).toHaveLength(1);
    expect(hardcoded('say({ fr: \'été\', en: \'summer\' }); // été')).toEqual([]);
  });

  it.each(readdirSync(panels))('panneau %s : deux tables aux mêmes textes, son titre dans les deux langues', (name) => {
    const table = /const T = (\{[\s\S]*?\n\})\[vibe\.lang\];/.exec(readFileSync(resolve(panels, name, 'index.html'), 'utf8'))?.[1];
    expect(table).toBeDefined();
    const { fr, en } = new Function(`return ${table}`)() as Record<string, Record<string, unknown>>;
    expect(Object.keys(en).sort()).toEqual(Object.keys(fr).sort());
    const { title, titles } = JSON.parse(readFileSync(resolve(panels, name, 'panel.json'), 'utf8')) as { title: string; titles?: { en?: string } };
    if (FRENCH.test(title)) expect(titles?.en).toBeTruthy();
  });
});
