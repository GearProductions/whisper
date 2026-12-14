/** open-pr — la PR ouverte par l'appli, sans modèle (F-103, F-114 ; note 0.16.0-ci-pr-sans-modele) : ce qui l'empêche,
 *  son titre et son corps, tirés de la note seule.
 *  prBlocker(f: PrFacts): string | null — la raison de ne pas l'ouvrir, une ligne en anglais (comme les autres actions
 *  directes), sinon null : sur la base (branch égale à base, ou base inconnue) ; des commits fixup!, squash! ou amend!
 *  pas repliés, hors historique simple ; des fichiers suivis modifiés (dirty).
 *  simpleHistory(conventions: string): boolean — les mots « Historique simple » ou « Simple history » dans la convention
 *  du projet (le texte d'AGENTS.md et de CLAUDE.md, passés).
 *  prTitle(note: string): string — le titre de la note (sa ligne « # »), son « <version> — » de tête changé en
 *  « <version> : » ; sans version : tel quel ; sans titre : ''.
 *  prBody(note: string): string — trois rubriques de la note recopiées telles quelles : « Ce que ça fait », les blocs
 *  des modules de la Forme, les lignes « → invariant » de « Ce que ça ne doit pas faire » ; puis une ligne `Closes #n`
 *  par numéro de la ligne « Issues : … » de la note (aucune ligne : aucun Closes ; un #n ailleurs n'est que cité).
 *  Aucun lien ni chemin vers la note, aucun résumé.
 *  Ne connaît pas : git, gh, le disque, la langue de l'écran (le texte de la note passé, tel quel).
 *  Utilisé par : app/controllers/vibecoder (runDirect, l'action pr). */

import { parseNote } from 'core/vibecoder/note';

// Ce que l'appelant a lu de git pour la branche du créateur.
export type PrFacts = {
  branch: string;           // la branche en cours
  base: string | null;      // la base du dépôt, sans « origin/ » ; null : introuvable
  fixups: number;           // les commits fixup!, squash! ou amend! de <base>..HEAD
  simple: boolean;          // l'historique simple du projet (simpleHistory)
  dirty: boolean;           // des fichiers suivis modifiés (git status --porcelain --untracked-files=no)
};

export function prBlocker(f: PrFacts): string | null {
  if (!f.base) return 'The base branch of the repository is unknown.';
  if (f.branch === f.base) return `You are on the base branch (${f.base}): switch to the ticket branch first.`;
  if (f.fixups && !f.simple) return 'Fixup commits are not folded yet: fold them first (autosquash), then open the PR.';
  if (f.dirty) return 'Tracked files are modified: commit or restore them first.';
  return null;
}

export const simpleHistory = (conventions: string): boolean => /historique simple|simple history/i.test(conventions);

export function prTitle(note: string): string {
  return parseNote(note).title.replace(/^(\d+(?:\.\d+)*) — /, '$1 : ');
}

export function prBody(note: string): string {
  const { sections, forme, mustNot } = parseNote(note);
  const rubric = (re: RegExp, text?: string) => {
    const s = sections.find((x) => re.test(x.name.toLowerCase()));
    return s && (text ?? s.text) ? `## ${s.name}\n\n${text ?? s.text}` : '';
  };
  // Les blocs de code de la Forme (ses modules) ; sans bloc, la Forme entière.
  const blocks = forme.match(/^\s*```[^\n]*\n[\s\S]*?\n\s*```$/gm)?.map((b) => b.replace(/^\n+/, '')).join('\n\n') ?? forme;
  const invariants = mustNot.filter((m) => m.mark === 'invariant').map((m) => `- ${m.text}`).join('\n');
  const closes = [...(/^\s*(?:[-*+]\s+)?(?:\*\*)?Issues?\s*:(.*)$/im.exec(note)?.[1].matchAll(/#(\d+)/g) ?? [])].map((m) => `Closes #${m[1]}`);
  return [
    rubric(/^(ce que (ça|ca) fait|what it does)/),
    rubric(/^(forme|shape|form)\b/, blocks),
    rubric(/^(ce que (ça|ca) ne doit|what it (must|should))/, invariants),
    closes.join('\n'),
  ].filter(Boolean).join('\n\n');
}
