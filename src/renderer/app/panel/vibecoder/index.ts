/** vibecoder — l'écran d'un agent (VibeCoder) et ce que la page y pose : les
 *  espaces à gauche, le guide, la palette, la page des réglages, l'accueil, les commandes
 *  du parcours ; et ce que la conversation partage avec lui : le Markdown rendu,
 *  le champ de saisie, son micro, ses images en grand, la saisie gardée. */
export type { VibeActs } from './acts';
export { useArtifactMention } from './artifact-mention';
export { FullText } from './full-text';
export { Guide } from './guide';
export { useKept } from './kept-scope';
export { InlineMd, MarkdownView } from './markdown-view';
export { NoAgent } from './no-agent';
export { Palette } from './palette';
export { Passages, type Shown } from './passages';
export { PromptField, Zoom } from './prompt-field';
export { Mic } from './prompt-tools';
export { SettingsView as SettingsPage } from './settings-view';
export { SkillChips } from './skill-chips';
export { Spaces } from './spaces';
export { VibeCoder, type Reveal } from './vibe-coder';
