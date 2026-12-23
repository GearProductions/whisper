/** panel-handlers — ce que la page du panneau peut demander : un gestionnaire
 *  par canal de PANEL_CHANNELS (vérifié par le typage), dont ceux du micro
 *  (transcription, enregistrement, réglages) et de la lecture d'une réponse par
 *  son rang, et du choix de l'agent (un agent par son id, vérifié dans la
 *  config), son menu, Nouvel agent…, et la page des réglages (`settings` : la
 *  lire, écrire un réglage, lancer une commande ; toujours la page relue).
 *  Aucun ne reçoit un texte à coller, copier ou lire (I-2, I-3) ; un panneau
 *  n'écrit que son propre état.
 *  L'expéditeur de chaque message est vérifié en amont, par listenFrom (I-20).
 *  Ne connaît pas : l'écoute elle-même (technicals/ipc). Utilisé par : app/ipc. */
import { PANEL_CHANNELS, type HandlerTable } from 'shared/bridge';
import {
  answerPermission, askAside, cancelSpeak, currentSession, dropOnArtifacts, followCode, history, openLink, openSession, openVibeItem, panelError,
  panelReady, probeAgent, pushAgents, readPanel, resumeSession, runVibe, saveCode, savePanel, sendDraft, setRecording,
  settingsOp, setVibe, showAgent, showFile, speakReply, transcribe, vibeProcess, withdrawDraft,
} from 'app/controllers';
import { openAddAgentMenu, openAgentMenu, openAttachMenu } from 'app/menus';
import { loadConfig, saveConfig } from 'app/settings';

export const panelHandlers: HandlerTable<typeof PANEL_CHANNELS> = {
  on: {
    'conv:ready': () => { panelReady(); pushAgents(); },   // la liste des agents, envoyée avant que la page l'écoute
    'conv:open': (sessionId) => { openSession(sessionId); },
    'conv:resume': resumeSession,
    'conv:current': currentSession,
    'conv:attach': () => { openAttachMenu(); },
    'conv:answer': answerPermission,
    'conv:openLink': openLink,
    'conv:showFile': showFile,
    'conv:vibeSet': setVibe,
    'conv:vibeOpen': openVibeItem,
    'conv:vibeProcess': (op, index) => { vibeProcess(op, index); },
    'conv:vibeFollow': followCode,
    'panel:error': panelError,
    'dictation:recording': setRecording,
    // Le micro, retrouvé par son nom quand son identifiant a changé.
    'config:setDevice': (deviceId, deviceLabel) => { saveConfig({ deviceId: String(deviceId || ''), deviceLabel: String(deviceLabel || '') }); },
    'tts:cancel': cancelSpeak,
    'agent:show': showAgent,
    'agent:menu': (id) => { openAgentMenu(id); },
    'agent:add': openAddAgentMenu,
  },
  handle: {
    'conv:history': history,
    'conv:probe': probeAgent,
    'conv:send': sendDraft,
    'conv:withdraw': withdrawDraft,
    'conv:aside': askAside,
    'conv:vibeRun': runVibe,
    'conv:vibeSave': saveCode,
    'conv:vibeDrop': dropOnArtifacts,
    'panel:read': readPanel,
    'panel:save': savePanel,
    'config:get': () => {
      const { lang, vocabulary, sound, deviceId, deviceLabel } = loadConfig();
      return { lang, vocabulary, sound, deviceId, deviceLabel };
    },
    'dictation:transcribe': transcribe,
    'conv:speak': speakReply,
    settings: settingsOp,
  },
};
