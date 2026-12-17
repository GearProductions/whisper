/** constants — la consigne <audio> par défaut, la règle d'écriture courte, et les choix proposés pour un
 *  agent (modèle, effort, mode).
 *  writingRule(): string (note 0.16.0-liste-a-faire) — une ligne de consigne : l'essentiel d'abord, en une phrase ;
 *  une idée par phrase, 20 mots au plus ; ni parenthèses ni points-virgules qui enchaînent les idées ; des blocs de
 *  trois lignes au plus ; elle dit sa portée (ce qui est écrit à l'utilisateur : le code, les commits et les fichiers
 *  lus par l'appli gardent leur format). Ajoutée par l'appli après la consigne de l'utilisateur, jamais écrite dans son fichier.
 *  Ne connaît pas : le fichier de la consigne, VibeCoder.
 *  Utilisé par : core/agents, app/menus, app/settings (AUDIO_RULES), app/controllers/vibecoder (les choix),
 *  app/controllers/agents (writingRule). */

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

// [valeur, libellé] pour les menus. '' : le réglage par défaut de Claude Code.
export const MODELS: [string, string][] = [['', 'Par défaut'], ['fable', 'Fable'], ['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']];
export const EFFORTS: [string, string][] = [['', 'Par défaut'], ['low', 'Faible'], ['medium', 'Moyen'], ['high', 'Élevé'], ['xhigh', 'Très élevé'], ['max', 'Maximal']];
export const MODES: [string, string][] = [
  ['default', 'Manuel (demander avant d\'agir)'],
  ['acceptEdits', 'Accepter les modifications de fichiers'],
  ['auto', 'Auto'],
  ['plan', 'Plan (lecture seule)'],
];

// Les outils qu'« Accepter les modifications » n'interroge plus.
export const EDIT_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
