/** acts — ce que les blocs de l'écran peuvent demander, fourni par panel-app :
 *  une opération de l'appli, un réglage, un fichier par son id, un texte écrit
 *  dans le champ (skill, quote, propose : jamais envoyé), l'état d'un panneau.
 *  Types seuls. Utilisé par : panel-app, vibe-coder et ses blocs. */
import type { Skill } from 'core/vibecoder';
import type { PanelText, SendResult, VibeOpArgs, VibeOpId, VibePatch, VibeProcessOp } from 'technicals/bridge';

export type VibeActs = {
  run(op: VibeOpId, args?: VibeOpArgs): Promise<boolean>;   // faite ? un échec se lit dans son bloc
  set(patch: VibePatch): void;
  open(id: string): void;                        // dans l'éditeur, par son id
  follow(id: string | null): void;               // l'artefact dont le texte arrive par `code`
  saveNote(text: string): Promise<boolean>;
  drop(files: File[], folder?: string): void;
  openLink(url: string): void;
  process(op: VibeProcessOp, index?: number): void;
  skill(id: Skill): void;
  quote(text: string): void;
  propose(text: string): void;
  panelRead(panel: string, source: string): Promise<PanelText>;
  panelSave(panel: string, text: string): Promise<SendResult>;
  panelError(panel: string, message: string): void;
};
