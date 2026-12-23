/** panel — le pont de la fenêtre (window.conv) : la conversation affichée,
 *  l'historique, la lecture d'une réponse par son rang, le micro (le son part
 *  par transcribe, le texte de whisper revient à la page), les messages et les
 *  réponses à une demande ; VibeCoder : le relevé de l'agent affiché, ses
 *  opérations par leur nom, ses fichiers par leur id. Aucun canal ne transporte
 *  un chemin, sauf vibeDrop : ceux des File déposés, lus par
 *  webUtils.getPathForFile, jamais donnés par la page. Un panneau lit une source
 *  par son nom et n'écrit que son état : le principal vérifie les deux.
 *  Ne connaît pas : le principal (seulement ses canaux). Chargé par le panneau. */
import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { ConvApi } from 'shared/bridge';

const conv: ConvApi = {
  onThread: (fn) => { ipcRenderer.on('conv:thread', (_e, data) => fn(data)); },
  ready: () => ipcRenderer.send('conv:ready'),
  getConfig: () => ipcRenderer.invoke('config:get'),
  setDevice: (id, label) => ipcRenderer.send('config:setDevice', id, label),
  setRecording: (on) => ipcRenderer.send('dictation:recording', !!on),
  transcribe: (pcm) => ipcRenderer.invoke('dictation:transcribe', pcm),
  speak: (index) => ipcRenderer.invoke('conv:speak', index),   // la réponse de ce rang : le principal lit son résumé
  cancelSpeak: (id) => ipcRenderer.send('tts:cancel', id),
  onSpeakChunk: (fn) => { ipcRenderer.on('tts:chunk', (_e, id, pcm, rate, part) => fn(id, pcm, rate, part)); },
  onSpeakEnd: (fn) => { ipcRenderer.on('tts:end', (_e, id, error) => fn(id, error)); },
  history: () => ipcRenderer.invoke('conv:history'),
  // Détail du contexte et commandes de l'agent : { context, commands } ou { error }.
  probe: () => ipcRenderer.invoke('conv:probe'),
  open: (sessionId) => ipcRenderer.send('conv:open', sessionId),
  resume: () => ipcRenderer.send('conv:resume'),
  current: () => ipcRenderer.send('conv:current'),            // ancienne conversation → celle en cours
  // Message de l'appli, en tête de la fenêtre.
  onNotice: (fn) => { ipcRenderer.on('conv:notice', (_e, notice) => fn(notice)); },
  // Champ de saisie : un message à l'agent affiché, avec ses pièces jointes →
  // { ok, error }. Trombone : menu (fichiers, sélection), le choix revient par
  // onAttached. La dictée : la page envoie le son (transcribe) et reçoit ce
  // que whisper rend, qu'elle insère elle-même.
  send: (draft) => ipcRenderer.invoke('conv:send', draft),
  withdraw: (id) => ipcRenderer.invoke('conv:withdraw', id),       // un message pas encore lu, par son identifiant
  aside: (question) => ipcRenderer.invoke('conv:aside', question), // une question à part à l'agent affiché → sa réponse
  attach: () => ipcRenderer.send('conv:attach'),
  onAttached: (fn) => { ipcRenderer.on('conv:attached', (_e, what) => fn(what)); },
  onFocusInput: (fn) => { ipcRenderer.on('conv:focusInput', () => fn()); },
  pathFor: (file) => webUtils.getPathForFile(file),          // chemin d'un fichier déposé ('' : collé)
  // Demande d'autorisation affichée dans le fil : 'allow', 'always' ou 'deny',
  // pour la demande `key` (celle que l'utilisateur a sous les yeux).
  answer: (decision, key, answers) => ipcRenderer.send('conv:answer', decision, key, answers),
  openLink: (url) => ipcRenderer.send('conv:openLink', url),    // dans le navigateur
  showFile: (file) => ipcRenderer.send('conv:showFile', file),  // dans le gestionnaire de fichiers
  // VibeCoder : le relevé de l'agent affiché.
  onVibe: (fn) => { ipcRenderer.on('conv:vibe', (_e, view) => fn(view)); },
  vibeRun: (op, args) => ipcRenderer.invoke('conv:vibeRun', op, args),       // une opération par son nom : le principal vérifie ses arguments
  vibeSet: (patch) => ipcRenderer.send('conv:vibeSet', patch),               // modèle, effort, mode, disposition…
  vibeOpen: (id, line) => ipcRenderer.send('conv:vibeOpen', id, line),       // un fichier du relevé, par son id : jamais un chemin
  vibeProcess: (op, index) => ipcRenderer.send('conv:vibeProcess', op, index), // une commande du projet par son rang : jamais un texte
  // Le fichier suivi, par son id (null : plus aucun) ; son texte revient par onVibeCode.
  vibeFollow: (id) => ipcRenderer.send('conv:vibeFollow', id),
  onVibeCode: (fn) => { ipcRenderer.on('conv:vibeCode', (_e, code) => fn(code)); },
  vibeSave: (id, text) => ipcRenderer.invoke('conv:vibeSave', id, text),     // le texte du seul fichier suivi → { ok, error }
  // Dépôt sur les artefacts : les chemins lus des File (jamais donnés par la page), l'id du dossier s'il est une chaîne.
  vibeDrop: (files, folder) => ipcRenderer.invoke('conv:vibeDrop', Array.from(files, (f) => webUtils.getPathForFile(f)),
    typeof folder === 'string' ? folder : undefined),
  // Les panneaux : lire une source déclarée, garder leur état, dire une erreur de leur code.
  panelRead: (panel, source) => ipcRenderer.invoke('panel:read', panel, source),
  panelSave: (panel, text) => ipcRenderer.invoke('panel:save', panel, text),
  panelError: (panel, message) => ipcRenderer.send('panel:error', panel, message),
  // Les agents : l'affiché, les autres et ce qui vient de leur arriver (sélecteur, palette, notifications).
  onAgents: (fn) => { ipcRenderer.on('agents:state', (_e, st) => fn(st)); },
  showAgent: (id) => ipcRenderer.send('agent:show', id),       // un agent par son id : jamais un chemin
  agentMenu: (id) => ipcRenderer.send('agent:menu', id),       // le menu de cet agent, par son id
  addAgent: () => ipcRenderer.send('agent:add'),               // Nouvel agent… : le menu du principal
  onGuide: (fn) => { ipcRenderer.on('conv:guide', (_e, steps) => fn(steps)); }, // l'agent montre l'interface : des ids connus et un texte
  settings: (op) => ipcRenderer.invoke('settings', op),        // la page des réglages : lire (null), écrire, lancer → la page relue
};

contextBridge.exposeInMainWorld('conv', conv);
