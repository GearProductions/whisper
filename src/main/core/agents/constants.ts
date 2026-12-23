/** constants — la consigne <audio> par défaut, la règle d'écriture courte, et
 *  les choix proposés pour un agent (modèle, effort, mode).
 *  writingRule : une ligne ajoutée par l'appli après la consigne de
 *  l'utilisateur, jamais écrite dans son fichier.
 *  Ne connaît pas : le fichier de la consigne, VibeCoder.
 *  Utilisé par : core/agents, app/menus, app/settings (AUDIO_RULES),
 *  app/controllers (agents : writingRule, survey : les choix). */
import type { VibeLang } from 'shared/bridge';

export const AUDIO_RULES = [
  'Tu réponds à travers Whisper, une application vocale : l\'utilisateur DICTE ses messages (tolère les fautes de',
  'transcription, surtout sur les termes techniques) et peut ÉCOUTER ta réponse au lieu de la lire.',
  'Réponds normalement, puis termine TOUJOURS par un bloc <audio>…</audio>. Ce bloc est lu par une synthèse vocale :',
  '- un résumé oral court de ta réponse, en 2 à 4 phrases, dans la langue de l\'utilisateur ;',
  '- ce qui a été fait ou trouvé, puis ta question s\'il y en a une ;',
  '- aucun Markdown, code, chemin de fichier, symbole ni liste : des phrases simples qui se disent à voix haute.',
  'N\'écris rien après ce bloc.',
].join('\n');

// La règle d'écriture courte, en une ligne, pour tout ce que l'agent écrit à l'utilisateur.
export function writingRule(): string {
  return 'L\'essentiel d\'abord, en une phrase. Une idée par phrase, 20 mots au plus. Pas de parenthèses ni de points-virgules qui enchaînent les idées. Des blocs de trois lignes au plus. Cela vaut pour ce que tu écris à l\'utilisateur ; le code, les commits et les fichiers lus par l\'appli gardent leur format.';
}

// [valeur, libellés] pour les menus. '' : le réglage par défaut de Claude Code.
export type Choice = [value: string, label: Record<VibeLang, string>];
const same = (name: string) => ({ fr: name, en: name });
const byDefault: Choice = ['', { fr: 'Par défaut', en: 'Default' }];
export const MODELS: Choice[] = [byDefault, ['fable', same('Fable')], ['opus', same('Opus')], ['sonnet', same('Sonnet')], ['haiku', same('Haiku')]];
export const EFFORTS: Choice[] = [
  byDefault, ['low', { fr: 'Faible', en: 'Low' }], ['medium', { fr: 'Moyen', en: 'Medium' }], ['high', { fr: 'Élevé', en: 'High' }],
  ['xhigh', { fr: 'Très élevé', en: 'Extra high' }], ['max', { fr: 'Maximal', en: 'Max' }],
];
export const MODES: Choice[] = [
  ['default', { fr: 'Manuel (demander avant d\'agir)', en: 'Manual (ask before acting)' }],
  ['acceptEdits', { fr: 'Accepter les modifications de fichiers', en: 'Accept file edits' }],
  ['auto', same('Auto')],
  ['plan', { fr: 'Plan (lecture seule)', en: 'Plan (read only)' }],
];

// Les outils qu'« Accepter les modifications » n'interroge plus.
export const EDIT_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
