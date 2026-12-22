/** vibecoder — l'écran d'un agent (VibeCoder) et ce que la page y pose : les
 *  robots des agents, la palette, la page des réglages, l'accueil, les commandes
 *  du parcours ; et ce que la conversation partage avec lui : le Markdown rendu,
 *  le champ de saisie, son micro, ses images en grand, la saisie gardée. */
export type { VibeActs } from './acts';
export { AgentNotices } from './agent-notices';
export { useArtifactMention } from './artifact-mention';
export { useKept } from './kept-scope';
export { InlineMd, MarkdownView } from './markdown-view';
export { NoAgent } from './no-agent';
export { Palette } from './palette';
export { PromptField, Zoom } from './prompt-field';
export { Mic } from './prompt-tools';
export { SettingsView as SettingsPage } from './settings-view';
export { SkillChips } from './skill-chips';
export { VibeCoder, type Reveal } from './vibe-coder';
