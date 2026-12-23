/** settings — l'orchestration de la page des réglages (canal `settings`) : lit
 *  les faits que la page montre (whisper, Pocket TTS, éditeur, Claude Code,
 *  version), écrit ce que core/settings accepte (settingsPatch), lance une
 *  commande (installer Pocket TTS, rétablir le son, ouvrir un dossier ou un
 *  fichier, quitter), et rend toujours la page relue. L'apparence et la taille
 *  du texte s'appliquent aussitôt à la fenêtre. Une commande que la page ne
 *  montre pas (ou grisée : rétablir le son pendant une dictée) ne fait rien.
 *  Ne connaît pas : les pages (leurs arguments sont vérifiés par core/settings),
 *  l'écoute (app/ipc).
 *  Utilisé par : app/ipc. */
import fs from 'node:fs';
import path from 'node:path';
import { app, shell } from 'electron';
import { vibeLang } from 'core/config';
import { settingsPatch, settingsView, isSettingsCommand, type SettingsFacts } from 'core/settings';
import type { SettingsCommand, SettingsView } from 'shared/bridge';
import { say } from 'helpers';
import { findEditor } from 'technicals/editor';
import * as tts from 'technicals/pocket-tts';
import { locateWhisper } from 'technicals/whisper-cli';
import {
  agentInstructions, configFile, instructionsFile, journalFile, loadConfig, ownWhisperDir, saveConfig, whisperDirs,
} from 'app/settings';
import { state } from 'app/state';
import { applyAppearance } from 'app/windows';
import { agents, pushAgents } from './agents';
import { forceRestoreSound } from './dictation';
import { installPocket } from './speech';
import { refreshVibe } from './survey';

const RELEASES_URL = 'https://github.com/GearProductions/whisper/releases';
const GENDER = { fr: { f: 'femme', m: 'homme' }, en: { f: 'female', m: 'male' } };

// Ce que la page montre et qui ne se lit pas dans la configuration.
function facts(): SettingsFacts {
  const cfg = loadConfig(), lang = vibeLang(cfg);
  const { cli, model } = locateWhisper(whisperDirs());
  const voices = (l: 'fr' | 'en') => tts.LANGS[l].voices.map((v) => ({ id: v.id, label: `${v.label} · ${GENDER[lang][v.gender]}` }));
  return {
    whisperModel: cli && model ? path.basename(model) : null,
    download: state.modelDownload ? state.modelDownload.percent : null,
    soundCuts: process.platform === 'linux' || process.platform === 'win32',
    recording: state.recording,
    tts: tts.isInstalled() ? 'installed' : tts.canInstall() ? 'installable' : 'missing',
    voices: { fr: voices('fr'), en: voices('en') },
    agentFound: agents.isAvailable(cfg.agentCommand),
    editor: findEditor(cfg.editorCommand)?.name ?? null,
    version: `${app.getVersion()}${app.isPackaged ? '' : ` (${say({ fr: 'développement', en: 'development' })})`}`,
  };
}

const open = (file: string) => { shell.openPath(file); };
const COMMANDS: Record<SettingsCommand, () => unknown> = {
  installTts: installPocket,
  restoreSound: forceRestoreSound,
  whisperDir: () => { fs.mkdirSync(ownWhisperDir(), { recursive: true }); open(ownWhisperDir()); },
  configFile: () => { saveConfig({}); open(configFile()); },   // saveConfig({}) crée le fichier s'il manque
  instructions: () => { agentInstructions(); open(instructionsFile()); },
  journal: () => { if (!fs.existsSync(journalFile())) fs.writeFileSync(journalFile(), ''); open(journalFile()); },
  releases: () => shell.openExternal(`${RELEASES_URL}/tag/v${app.getVersion()}`),
  quit: () => app.quit(),
};

// null → la page ; { set, value } → écrit si la page peut l'écrire ; { run } → la commande si la page la montre
// et ne la grise pas ; le reste ne fait rien. Rend toujours la page relue.
export async function settingsOp(op: unknown): Promise<SettingsView> {
  const o = (op && typeof op === 'object' ? op : {}) as { set?: unknown; value?: unknown; run?: unknown };
  if ('set' in o) {
    const patch = settingsPatch(o.set, o.value, loadConfig(), facts());
    if (patch) {
      saveConfig(patch);
      if ('vibeTheme' in patch || 'vibeZoom' in patch) applyAppearance();
      if ('vibeLang' in patch) pushAgents();   // la page, même sans agent, et ce qui attend
      void refreshVibe({ now: true });
    }
  } else if (isSettingsCommand(o.run)) {
    const run = o.run;
    const active = settingsView(loadConfig(), facts()).categories.some((c) => c.items.some((i) => i.kind === 'run' && i.key === run && !i.disabled));
    if (active) try { await COMMANDS[run](); } catch { /* la page est relue, rien d'autre à faire */ }
  }
  return settingsView(loadConfig(), facts());
}
