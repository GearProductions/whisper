// Aide des règles de structure : les fichiers .ts / .tsx / .mjs d'un dossier, hors
// des dossiers `tests`, avec leur texte. Ne connaît rien du comportement de
// l'appli. Utilisée par no-shell, bridges, no-html, direct et theme.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// `ext` : les fichiers lus (par défaut le code ; la règle des couleurs ajoute .css et .html).
export function sources(dir: string, ext = /\.(tsx?|mjs)$/): [string, string][] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === 'tests' ? [] : sources(p, ext);
    return ext.test(n) ? [[p, readFileSync(p, 'utf8')] as [string, string]] : [];
  });
}

// Le texte sans ses commentaires (/* */ et //).
// ponytail: un « // » dans une chaîne coupe le reste de sa ligne ; un analyseur
// seulement si une règle laisse passer un vrai cas.
export const withoutComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/.*$/gm, '');

// Le texte écrit-il du HTML ? Les commentaires ne comptent pas.
const HTML = /\b(innerHTML|outerHTML|insertAdjacentHTML|dangerouslySetInnerHTML|createContextualFragment)\b|document\s*\.\s*write\b/;
export const insertsHtml = (text: string) => HTML.test(withoutComments(text));
