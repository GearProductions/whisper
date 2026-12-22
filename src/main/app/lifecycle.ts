/** lifecycle — démarrage et sortie de l'appli. Une seule instance ; au
 *  lancement, l'agent affiché la dernière fois l'est de nouveau (sinon le
 *  premier ; aucun : l'accueil) ; le micro, seule permission accordée, et à nos
 *  pages seulement (I-9) ; les familles d'agents relues par git ; les schémas
 *  des artefacts et des panneaux, déclarés avant ready, servis à ready ; le
 *  relevé de VibeCoder et celui des métriques, sans bloquer le démarrage.
 *  Lancée depuis les sources, ce qui est reconstruit dans out/ est suivi
 *  (app/dev). ensureModel part après le chargement de la fenêtre (son message
 *  s'affiche en tête).
 *  Quittée en pleine dictée ou pendant un tour d'agent : on rend d'abord le son
 *  et le micro Discord, on interrompt les agents et on attend la fin de leurs
 *  tours (I-11) ; les processus du projet sont arrêtés.
 *  CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS=1 entre dans l'environnement de
 *  l'appli : chaque Claude Code en hérite et dit son état (core/agents, runtime).
 *  Ne connaît pas : le détail des fenêtres et des contrôleurs.
 *  Utilisé par : src/main/index.ts. */
import { app, session } from 'electron';
import { ARTIFACT_SCHEME, PANEL_SCHEME } from 'core/vibecoder';
import { agentList } from 'core/config';
import { allowPermission, allowPermissionCheck } from 'core/guards';
import { registerSchemes, serveFiles } from 'technicals/file-scheme';
import { binDir } from 'technicals/paths';
import * as tts from 'technicals/pocket-tts';
import * as windows from 'technicals/windows-helper';
import {
  agents, ensureFolderColors, ensureModel, muter, processesRunning, refreshVibe, resolveArtifact, resolvePanel, scanMetrics,
  startHealing, startSurvey, stopProcesses, syncFamilies,
} from 'app/controllers';
import { startDev } from 'app/dev';
import { registerIpc } from 'app/ipc';
import { ensurePlugin, loadConfig } from 'app/settings';
import { state } from 'app/state';
import { applyAppearance, createWindow, openConversation } from 'app/windows';

// Seule permission accordée : le micro, pour nos propres pages.
function setupPermissions(ses: Electron.Session) {
  ses.setPermissionRequestHandler((_wc, permission, callback, details) => {
    const d = details as { requestingUrl?: string; mediaTypes?: string[] };
    callback(allowPermission(permission, d.requestingUrl, d.mediaTypes || []));
  });
  ses.setPermissionCheckHandler((_wc, permission, origin, details) => (
    allowPermissionCheck(permission, origin, details && (details as { mediaType?: string }).mediaType)));
}

export function start() {
  process.env.CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS = '1'; // avant tout agent : tous en héritent
  if (!app.requestSingleInstanceLock()) app.quit();
  registerIpc();
  registerSchemes([ARTIFACT_SCHEME, PANEL_SCHEME]);

  app.whenReady().then(() => {
    setupPermissions(session.defaultSession);
    serveFiles(ARTIFACT_SCHEME, resolveArtifact);
    serveFiles(PANEL_SCHEME, resolvePanel);
    ensurePlugin();   // avant tout agent : ses skills
    createWindow();
    applyAppearance();   // le thème natif avant que la page ne se charge ; la fenêtre naît déjà aux couleurs du thème
    ensureFolderColors();
    // L'agent affiché la dernière fois, sinon le premier ; aucun agent : l'accueil.
    const cfg = loadConfig();
    const list = agentList(cfg);
    const first = list.find((a) => a.id === cfg.agentSelected) ?? list[0];
    if (first) openConversation(first.id);
    // Les familles d'agents (un dépôt, ses worktrees), relues par git.
    syncFamilies();
    startSurvey();
    void scanMetrics();
    // Depuis les sources : recharger ou redémarrer, d'après ce qui est reconstruit (rien en version empaquetée).
    startDev(() => { void refreshVibe({ now: true }); });
    // Une application restée muette après une dictée passée : rétablie dès qu'elle rejoue.
    startHealing();
    tts.setDirs({ data: app.getPath('userData'), bin: binDir() });
    // Après le chargement de la fenêtre, qui affiche la progression en tête.
    state.panel!.webContents.once('did-finish-load', ensureModel);
  });
  app.on('window-all-closed', () => app.quit());

  // Quittée en pleine dictée : on rend d'abord le son et le micro Discord. Un
  // processus d'agent vivant : on ferme son entrée (au travail, on lui demande
  // d'abord d'arrêter son tour) et on attend qu'il soit sorti (quelques
  // secondes au plus) — tué net, il pourrait survivre dans son conteneur et
  // continuer seul. Ce que l'onglet Processus a lancé : arrêté (SIGKILL après
  // 5 s), rien ne survit à l'appli.
  let quitting = false;
  app.on('before-quit', (e) => {
    if (quitting || (!state.recording && !agents.active() && !processesRunning())) return;
    e.preventDefault();
    quitting = true;
    Promise.all([muter.restore('others'), muter.restore('discord'), agents.stop(), stopProcesses()]).finally(() => app.quit());
  });
  app.on('will-quit', () => { windows.stop(); tts.stop(); agents.stop(); stopProcesses(); });
}
