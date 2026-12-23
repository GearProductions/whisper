/** config — les réglages (config.json) : défauts, lecture tolérante (une
 *  retouche à la main, d'anciens formats), l'agent affiché (`agentSelected`,
 *  retrouvé au lancement), commandes de l'agent, de l'éditeur et du
 *  terminal, dossiers favoris et leur couleur, confiance (I-23),
 *  lecture à voix haute, la langue de l'écran et celle des agents (`agentLang`,
 *  celle de l'écran à défaut), la limite d'affichage d'un artefact en texte,
 *  l'apparence : vibeTheme ('light' écrit tel quel, toute autre valeur 'dark')
 *  et vibeZoom (un palier de core/appearance, sinon 100).
 *  Une clé d'une ancienne version reste dans le fichier, sans effet.
 *  Ne connaît pas : le fichier (technicals/config-file), Electron, git (le
 *  parent d'un agent, l'enfant qu'on crée : core/family).
 *  Utilisé par : app. */
import type { VibeLang, VibeTheme } from 'shared/bridge';
import type { AgentConfig } from 'core/agents';
import { ZOOMS } from 'core/appearance';

export type Folder = { dir: string; color: string | null };
export type Config = {
  lang: string;
  vocabulary: string;
  sound: boolean;
  discordMute: boolean;
  // Agents Claude Code : un par dossier. `agentFolders` : les dossiers déjà
  // choisis ({ dir, color }), proposés par « Nouvel agent… » ; la couleur
  // appartient au DOSSIER, l'agent qu'on y crée la porte. `agentCommand` : la
  // commande qui lance Claude Code ('' : `claude` ; ex. « distrobox enter dev
  // -- mise exec -- claude ») ; `editorCommand` : celle qui ouvre un dossier
  // dans l'éditeur de code ('' : le premier trouvé parmi zed, code, cursor, codium) ;
  // `terminalCommand` : celle qui ouvre un terminal dans le dossier d'un agent,
  // `{dir}` pour le dossier ('' : le premier terminal trouvé du système).
  agentCommand: string;
  editorCommand: string;
  terminalCommand: string;
  agents: AgentConfig[];
  agentFolders: (Folder | string)[];
  agentSelected: string | null;
  muteOthers: boolean;    // couper le son des autres applications pendant la dictée
  speakVolume: unknown;
  speakLang: string;      // 'auto' : français ou anglais, détecté sur le texte entier
  speakVoices: Record<string, string>;
  deviceId: string;
  deviceLabel: string;
  vibeLang: VibeLang;     // VibeCoder : la langue de l'écran
  agentLang?: VibeLang;   // ce qu'écrivent les agents ; absente : vibeLang
  vibeTheme?: VibeTheme;  // l'apparence de la fenêtre (Apparence) ; absente : 'dark'
  vibeZoom?: number;      // le zoom de la fenêtre, en pour cent (Taille du texte, Ctrl + / Ctrl − / Ctrl 0) ; absent : 100
  // VibeCoder : ce qui précède les commandes du projet et git ('' : la box de
  // agentCommand, `distrobox enter <box> --`, sinon rien ; core/runner).
  vibeCommandPrefix: string;
  vibeSize?: { width: number; height: number };  // la taille de la fenêtre, retenue
  artifactTextMax: number; // octets : un artefact affiché en texte est coupé au-delà (« fichier tronqué »)
  [key: string]: unknown;
};

export const DEFAULTS: Config = {
  lang: 'fr', vocabulary: '', sound: true, discordMute: false,
  agentCommand: '', editorCommand: '', terminalCommand: '', agents: [], agentFolders: [], agentSelected: null,
  muteOthers: false,
  speakVolume: 1,
  speakLang: 'auto',
  speakVoices: { fr: 'estelle', en: 'jane' },
  deviceId: '', deviceLabel: '',
  vibeLang: 'fr', vibeCommandPrefix: '',
  artifactTextMax: 10 * 1024 * 1024,
};

// Langues de la dictée, dans l'ordre du menu.
export const DICTATION_LANGS: Record<string, string> = {
  fr: 'Français', en: 'English', auto: 'Détection auto', es: 'Español', de: 'Deutsch', it: 'Italiano', pt: 'Português', nl: 'Nederlands',
};

// Une limite retouchée à la main qui n'est pas un entier positif prend le défaut.
export function withDefaults(raw: Record<string, unknown>): Config {
  const cfg = { ...DEFAULTS, ...raw } as Config;
  if (!Number.isInteger(cfg.artifactTextMax) || cfg.artifactTextMax <= 0) cfg.artifactTextMax = DEFAULTS.artifactTextMax;
  return cfg;
}

/* ---- Agents et dossiers ------------------------------------------------- */

// Couleur d'un DOSSIER : tirée au sort quand on le choisit pour la première
// fois, modifiable au clic droit sur son agent. Elle aide à s'y retrouver :
// un dossier garde sa couleur, même si son agent est retiré puis recréé.
// [valeur, nom, pastille pour les menus].
export const AGENT_COLORS: [value: string, label: Record<VibeLang, string>, dot: string][] = [
  ['#8b5cf6', { fr: 'Violet', en: 'Purple' }, '🟣'], ['#3b82f6', { fr: 'Bleu', en: 'Blue' }, '🔵'], ['#06b6d4', { fr: 'Cyan', en: 'Cyan' }, '🩵'],
  ['#22c55e', { fr: 'Vert', en: 'Green' }, '🟢'], ['#eab308', { fr: 'Jaune', en: 'Yellow' }, '🟡'], ['#f97316', { fr: 'Orange', en: 'Orange' }, '🟠'],
  ['#ef4444', { fr: 'Rouge', en: 'Red' }, '🔴'], ['#ec4899', { fr: 'Rose', en: 'Pink' }, '🩷'],
];
export const isColor = (c: unknown) => AGENT_COLORS.some(([v]) => v === c);
export const colorDot = (c: string | null) => (AGENT_COLORS.find(([v]) => v === c) || AGENT_COLORS[0])[2];

// De préférence une couleur qu'aucun dossier ne porte.
export function randomColor(folders: Folder[], random = Math.random) {
  const used = new Set(folders.map((f) => f.color));
  const free = AGENT_COLORS.map(([c]) => c).filter((c) => !used.has(c));
  const pool = free.length ? free : AGENT_COLORS.map(([c]) => c);
  return pool[Math.floor(random() * pool.length)];
}

export const agentList = (cfg: Config): AgentConfig[] => (Array.isArray(cfg.agents) ? cfg.agents.filter((a) => a && a.id && a.dir) : []);

// Dossiers favoris [{ dir, color }] : ceux déjà choisis, qu'ils aient encore un
// agent ou non. Tolère les anciens formats (chemins seuls, couleur sur l'agent).
export function favoriteFolders(cfg: Config): Folder[] {
  const out: Folder[] = [];
  const add = (dir: unknown, color?: unknown) => {
    if (typeof dir !== 'string' || !dir || out.some((f) => f.dir === dir)) return;
    out.push({ dir, color: isColor(color) ? color as string : null });
  };
  for (const f of Array.isArray(cfg.agentFolders) ? cfg.agentFolders : []) {
    if (typeof f === 'string') add(f); else if (f) add(f.dir, f.color);
  }
  for (const a of agentList(cfg)) add(a.dir, (a as { color?: unknown }).color);
  return out;
}

// Une couleur pour chaque dossier qui n'en a pas : elle ne doit pas changer
// d'un lancement à l'autre (`changed` : à enregistrer).
export function folderColors(cfg: Config, random = Math.random) {
  const folders = favoriteFolders(cfg);
  if (folders.every((f) => f.color) && folders.length === (cfg.agentFolders || []).length) return { folders, changed: false };
  for (const f of folders) if (!f.color) f.color = randomColor(folders.filter((o) => o.color), random);
  return { folders, changed: true };
}

// Un agent porte la couleur de son dossier.
export const agentColor = (agent: AgentConfig, cfg: Config) => (
  (favoriteFolders(cfg).find((f) => f.dir === agent.dir) || { color: null }).color || AGENT_COLORS[0][0]);

// Lancé par l'appli, Claude Code ne pose pas sa question « Faire confiance à ce
// dossier ? » : elle est posée par l'appli, une fois, pour un dossier jamais
// choisi. Les réglages d'un projet (.claude/) peuvent lancer des commandes.
export const needsTrust = (cfg: Config, dir: string) => !favoriteFolders(cfg).some((f) => f.dir === dir);

/* ---- VibeCoder ------------------------------------------------------------ */

// config.json se retouche à la main : une valeur inconnue prend le défaut.
export const vibeLang = (cfg: Config): VibeLang => (cfg.vibeLang === 'en' ? 'en' : 'fr');

// Ce qu'écrivent les agents : absente ou inconnue, la langue de l'écran.
export const agentLang = (cfg: Config): VibeLang => (cfg.agentLang === 'en' || cfg.agentLang === 'fr' ? cfg.agentLang : vibeLang(cfg));

export const vibeTheme = (cfg: Config): VibeTheme => (cfg.vibeTheme === 'light' ? 'light' : 'dark');

export const vibeZoom = (cfg: Config): number => (ZOOMS.includes(cfg.vibeZoom as number) ? cfg.vibeZoom as number : 100);

/* ---- Lecture à voix haute ------------------------------------------------- */

// 0 à 1 : au-delà, la voix saturerait.
export function speakVolume(cfg: Config) {
  const v = Number(cfg.speakVolume);
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
}
