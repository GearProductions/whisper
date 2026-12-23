/** speech — la lecture à voix haute côté appli : l'installation de Pocket TTS
 *  au premier usage, la lecture du résumé retenu pour la réponse d'agent de ce
 *  rang (au panneau) : le texte ne vient jamais de la page (I-3). L'audio suit
 *  par morceaux (`tts:chunk`, avec le rang de la phrase dite), puis `tts:end`.
 *  Ne connaît pas : les agents (seulement le résumé retenu).
 *  Utilisé par : app/ipc, app/controllers (settings). */
import { sentences } from 'core/agents';
import { speakVolume, type Config } from 'core/config';
import { say } from 'helpers';
import * as tts from 'technicals/pocket-tts';
import { loadConfig } from 'app/settings';
import { state } from 'app/state';
import { conversationNotice } from 'app/windows';

const speakOptions = (cfg: Config) => ({ lang: cfg.speakLang, voices: cfg.speakVoices });

// Installe Pocket TTS (premier usage) en le signalant (en tête du panneau).
export async function installPocket() {
  conversationNotice(say({
    fr: 'Installation de la lecture à voix haute (~400 Mo à télécharger, une seule fois)… La lecture suivra.',
    en: 'Installing the reading aloud (~400 MB to download, only once)… The reading will follow.',
  }), 'status');
  const ok = await tts.install();
  conversationNotice(say(ok ? { fr: 'Lecture à voix haute installée.', en: 'Reading aloud installed.' } : {
    fr: 'Installation de la lecture à voix haute impossible (réseau ?) : elle sera retentée au prochain clic.',
    en: 'Could not install the reading aloud (network?): it will be tried again at the next click.',
  }), 'status');
  return ok;
}

const MESSAGES = {
  fr: {
    notInstalled: 'Pocket TTS introuvable et impossible à installer (uv absent) : voir le README.',
    empty: 'Rien à lire.',
    failed: 'La synthèse vocale a échoué.',
  },
  en: {
    notInstalled: 'Pocket TTS not found, and it cannot be installed (uv is missing): see the README.',
    empty: 'Nothing to read.',
    failed: 'The speech synthesis failed.',
  },
};
// Pourquoi la lecture a échoué ; `code` inconnu : 'failed'.
function problem(code: string) {
  const texts: Record<string, string> = say(MESSAGES);
  return Object.hasOwn(texts, code) ? texts[code] : texts.failed;
}

// Écouter la réponse de ce rang dans le fil affiché : le résumé audio retenu
// ici, jamais un texte de la page (I-3). Pocket TTS est installé au besoin ;
// l'audio part par morceaux vers le panneau (`tts:chunk`), puis `tts:end`.
export async function speakReply(index: unknown) {
  const entry = Number.isInteger(index) ? state.convThread[index as number] : undefined;
  const audio = entry && 'audio' in entry ? entry.audio : '';
  if (!audio || !state.panel) return { ok: false, error: problem('empty') };
  const cfg = loadConfig();
  const volume = speakVolume(cfg);
  // Le lecteur du panneau joue à plein gain : le volume réglé s'applique ici, au PCM 16 bits.
  const scaled = (pcm: Buffer) => {
    if (volume === 1) return pcm;
    const out = Buffer.from(pcm);
    for (let i = 0; i + 1 < out.length; i += 2) out.writeInt16LE(Math.round(out.readInt16LE(i) * volume), i);
    return out;
  };
  if (!tts.isInstalled() && tts.canInstall() && !(await installPocket())) {
    return { ok: false, error: problem('failed') };
  }
  try {
    const id: number = tts.speak(sentences(audio), speakOptions(cfg),
      (pcm, rate, part) => state.panel?.webContents.send('tts:chunk', id, scaled(pcm), rate, part),
      (code) => state.panel?.webContents.send('tts:end', id, code ? problem(code) : null));
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: problem(err instanceof Error ? err.message : '') };
  }
}

export const cancelSpeak = (id: unknown) => tts.cancel(id);
