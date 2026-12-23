/** field — ce que l'écran écrit dans le champ de la conversation, sans jamais
 *  rien envoyer : une commande du plugin en tête (withSkill), un passage cité à
 *  la suite (withQuote).
 *  Ne connaît pas : le DOM, React, le pont.
 *  Utilisé par : app/panel (panel-app). */
import { excerpt } from './note';

export const SKILLS = ['note', 'conception', 'forme', 'invariants', 'coder', 'revue', 'audit', 'livrer'] as const;
export type Skill = (typeof SKILLS)[number];

const QUOTE_MAX = 300;

/** Le champ, précédé de la commande du skill ; celle d'un autre skill déjà en tête est remplacée. */
export const withSkill = (field: string, id: Skill): string =>
  `/vibecoder:${id} ${field.replace(/^\s*\/vibecoder:[\w-]+\s*/, '').trimStart()}`;

/** Le champ, suivi du passage cité sur une ligne (`say` : la phrase qui l'entoure). */
export function withQuote(field: string, quote: string, say: (quote: string) => string): string {
  const text = say(excerpt(quote, QUOTE_MAX));
  return field.trim() ? `${field.trimEnd()}\n${text}` : text;
}
