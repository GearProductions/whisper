/** channels — les canaux du pont, par sens : `send` (page → principal, sans
 *  réponse), `invoke` (avec réponse), `events` (principal → page). Le pont
 *  n'emprunte que ceux-là, la table de gestionnaires de la fenêtre les couvre
 *  tous (vérifié par le typage) et rien d'autre. Aucun canal ne colle, ne copie
 *  ni ne lit un texte fourni par une page (I-2, I-3) ; un panneau n'écrit que
 *  son propre état (panel:save).
 *  Ne connaît pas : Electron. Utilisé par : src/preload, src/main (app/ipc),
 *  tests/invariants/bridges.test.ts. */

export const PANEL_CHANNELS = {
  send: ['conv:ready', 'conv:open', 'conv:resume', 'conv:current',
    'conv:attach', 'conv:answer', 'conv:openLink', 'conv:showFile',
    'conv:vibeSet', 'conv:vibeOpen', 'conv:vibeProcess', 'conv:vibeFollow',
    'panel:error', 'dictation:recording', 'config:setDevice', 'tts:cancel',
    'agent:show', 'agent:menu', 'agent:add'],
  invoke: ['conv:history', 'conv:probe', 'conv:send', 'conv:withdraw', 'conv:aside', 'conv:vibeRun', 'conv:vibeSave',
    'conv:vibeDrop', 'panel:read', 'panel:save', 'config:get', 'dictation:transcribe', 'conv:speak', 'settings'],
  events: ['conv:thread', 'conv:notice', 'conv:attached', 'conv:focusInput', 'conv:vibe', 'conv:vibeCode',
    'tts:chunk', 'tts:end', 'agents:state', 'conv:guide'],
} as const;

export type Channels = { send: readonly string[]; invoke: readonly string[]; events: readonly string[] };

// La table de gestionnaires d'une fenêtre : un par canal reçu, ni plus ni moins.
// Les arguments viennent d'une page : à vérifier avant usage.
export type HandlerTable<C extends Channels> = {
  on: { [K in C['send'][number]]: (...args: unknown[]) => void };
  handle: { [K in C['invoke'][number]]: (...args: unknown[]) => unknown };
};
