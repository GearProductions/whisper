/** guide — la carte de l'interface : les contrôles que l'agent peut montrer du
 *  doigt (CONTROLS : un id stable, « bloc.contrôle », et ce qu'il fait, en
 *  anglais, pour l'agent), l'id posé sur le contrôle (ui), les étapes que
 *  l'agent envoie, lues sans s'y fier (parseSteps), et ce qu'il faut ouvrir pour
 *  voir une cible (placeOf). Un onglet se désigne par son bloc. Du texte à
 *  l'écran, un seul : un passage de la note (quote), reconnu sans ses marques
 *  Markdown (flat).
 *  Pur. Ne connaît pas : le DOM. Utilisé par : controllers/tools, les vues de la page. */
import { BLOCKS, isBlock, type BlockId } from 'shared/layout';

export const CONTROLS = {
  spaces: 'the projects and their worktrees, on the left; what each agent does or waits for is under its name',
  'spaces.add': 'add a project folder and its agent (Ctrl+N)',
  'spaces.fold': 'fold the left column to the robots (Ctrl+B)',
  'spaces.menu': 'the shown agent\'s menu: folder, terminal, editor, GitHub, worktrees, new session, remove',
  branch: 'the current branch, with what is to pull (↓) and to push (↑); shows the Branches block',
  search: 'find an agent, a block, an action (Ctrl+K)',
  side: 'hide or show the conversation side',
  settings: 'the settings page',
  'settings.dictation': 'settings: microphone, language, vocabulary, sounds',
  'settings.speech': 'settings: read aloud, its voice and volume',
  'settings.interface': 'settings: language, theme, text size',
  'settings.agents': 'settings: the claude command, the editor, the terminal',
  'settings.general': 'settings: versions, repair',
  'tab.menu': 'the menu of a block: move it to a side, close it',
  'tab.add': 'reopen a closed block, or go back to the original layout',
  'note.write': 'ask for the ticket note (when the branch has none)',
  'note.edit': 'edit the note in place',
  'note.seen': 'mark the note\'s changes as seen (when something changed)',
  'branches.pull': 'pull (greyed when there is nothing to pull)',
  'branches.push': 'push (greyed when there is nothing to push)',
  'branches.fetch': 'read the remote repository again',
  'branches.rebase': 'rebase on the base branch, or on the branch chosen beside',
  'branches.new-here': 'create a branch in this folder',
  'branches.new-worktree': 'create a branch in a worktree, with its own agent beside this one',
  'branches.remove-worktree': 'remove this worktree (in a worktree only)',
  'processes.setup': 'prepare a fresh copy of the project',
  'processes.edit': 'the file that lists the project\'s commands',
  'conversation.history': 'the past conversations of this folder',
  'conversation.listen': 'read the last reply aloud',
  'conversation.skills': 'the steps of a ticket: Note, Conception, Forme, Invariants, Coder, Revue, Audit, Livrer',
  'conversation.field': 'the message to the agent; / lists the commands, @ the artifacts',
  'conversation.attach': 'attach a file or the selected text',
  'conversation.mic': 'dictate: hold, speak, release',
  'conversation.send': 'send the message',
  'status.model': 'the agent\'s model',
  'status.effort': 'the agent\'s effort',
  'status.mode': 'the agent\'s mode: manual, accept edits, auto, plan',
  'status.context': 'how full the context is, and what fills it',
} as const;

export type ControlId = keyof typeof CONTROLS;
export type GuideTarget = ControlId | BlockId;
// quote : avec la cible « note », le passage à montrer, tel qu'il y est écrit.
export type GuideStep = { target: GuideTarget; text: string; quote?: string };

export const STEPS_MAX = 10;
export const STEP_TEXT_MAX = 400;

// Un texte sans ce qui ne se compare pas : puces, titres, marques Markdown, colonnes, blancs, casse, apostrophes.
export const flat = (text: string) => text.replace(/\[([^\]]*)\]\([^)\s]*\)/g, '$1')
  .replace(/^[ \t]*(?:[-*+]|\d+[.)]|#+|>)[ \t]+(?:\[[ xX]\][ \t]+)?/gm, '')
  .replace(/[*_`~]/g, '').replace(/\|/g, ' ').replace(/[’‘]/g, '\'').replace(/\s+/g, ' ').trim().toLowerCase();

export const ui = (id: GuideTarget) => ({ 'data-ui': id });

const isTarget = (v: unknown): v is GuideTarget => isBlock(v) || (typeof v === 'string' && Object.hasOwn(CONTROLS, v));

// Les étapes, ou la phrase (en anglais, pour l'agent) qui dit laquelle est fautive.
export function parseSteps(raw: unknown): { ok: true; steps: GuideStep[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || !raw.length || raw.length > STEPS_MAX) return { ok: false, error: `steps: 1 to ${STEPS_MAX} of them` };
  const steps: GuideStep[] = [];
  for (const [i, s] of raw.entries()) {
    if (!isTarget(s?.target)) return { ok: false, error: `steps[${i}]: no control named "${String(s?.target)}". A block (${BLOCKS.join(', ')}, panel:<name>) or one of: ${Object.keys(CONTROLS).join(', ')}` };
    const text = typeof s.text === 'string' ? s.text.trim() : '';
    if (!text || text.length > STEP_TEXT_MAX) return { ok: false, error: `steps[${i}]: a text of ${STEP_TEXT_MAX} characters at most` };
    const { quote } = s;
    if (quote !== undefined && (typeof quote !== 'string' || !flat(quote) || s.target !== 'note')) return { ok: false, error: `steps[${i}]: quote is a passage of the note, with the target "note" only` };
    steps.push({ target: s.target, text, ...(quote ? { quote } : {}) });
  }
  return { ok: true, steps };
}

// Ce qu'il faut ouvrir pour voir la cible : son bloc, les espaces, la page des réglages ; sinon rien.
export function placeOf(target: GuideTarget): BlockId | 'spaces' | 'settings' | null {
  if (isBlock(target)) return target;
  const [first, second] = target.split('.');
  if (isBlock(first) || first === 'spaces') return first;
  return first === 'settings' && second ? 'settings' : null;
}
