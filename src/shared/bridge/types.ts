/** bridge — le contrat entre les pages et le principal : ce que chaque pont
 *  (src/preload : panel) expose, et la forme des données échangées.
 *  Aucun code.
 *  Ne connaît pas : React, Electron. Utilisé par : les pages (src/renderer), les
 *  ponts (src/preload), le principal (src/main). Un canal ajouté ici l'est
 *  aussi dans le pont, dans la table de gestionnaires de sa fenêtre et dans
 *  tests/invariants/bridges.test.ts. */
import type { GuideStep } from 'shared/guide';
import type { Layout } from 'shared/layout';

/* ---- Le micro (dictée et transcription) ------------------------------------ */

export type DictationConfig = {
  lang: string;
  vocabulary: string;
  sound: boolean;
  deviceId: string;
  deviceLabel: string;
};

export type TranscribeResult = {
  ok: boolean;
  text?: string;
  error?: string;
  code?: string;
};

export type MicDevice = { deviceId: string; label: string };

export type SpeakStart = { ok: true; id: number } | { ok: false; error?: string };

export type AgentStatus = 'idle' | 'working' | 'asking' | 'error';

/* ---- Panneau (window.conv) ---------------------------------------------------- */

// Une question de l'agent (l'outil AskUserQuestion de Claude Code) : ses réponses proposées, avec un aperçu Markdown au besoin.
export type Question = {
  question: string; header: string; multiSelect: boolean;
  options: { label: string; description: string; preview?: string }[];
};
// Une demande de l'agent, qui attend sa réponse : une autorisation, des questions (questions : le formulaire), ou un plan à
// approuver (plan : son Markdown).
export type Permission = { key: number; title: string; text: string; reason?: string; always: string[]; questions?: Question[]; plan?: string };

export type Message = {
  role: 'user' | 'assistant' | 'system';
  kind?: 'compact' | 'output' | 'error' | 'stopped' | null;   // error : pourquoi le dernier tour a échoué ; stopped : arrêté par l'utilisateur
  text: string;
  context?: string;     // texte sélectionné joint
  files?: string[];
  images?: string[];    // data URL
  time?: number | null;
  tools?: string[];
  audio?: string[];     // le résumé oral de l'agent, par phrases (Écouter)
  waiting?: 'next' | 'lost';   // envoyé pendant un tour : sera lu à la prochaine étape ; ou jamais lu (Claude Code s'est arrêté)
  id?: string;          // avec waiting : l'identifiant pour le retirer
};

export type ContextUse = { used: number | null; max: number };

// Une tâche de fond de l'agent, telle que le volet « Tâches » la montre.
export type TaskStatus = 'running' | 'completed' | 'failed' | 'stopped';
export type TaskView = {
  id: string;
  kind: string;                 // « Commande », « Surveillance », « Sous-agent »…
  description: string;          // ce que l'agent en dit, en langage humain
  command: string | null;       // la commande, chemins raccourcis (null : pas une commande)
  status: TaskStatus;
  started: number;
  ended: number | null;
  progress: string | null;      // une ligne d'avancement (sous-agent, surveillance)
  summary: string | null;       // le résumé de fin, tel que Claude Code le notifie
  outputFile: string | null;    // le fichier où Claude Code écrit sa sortie (montré, jamais ouvert)
  output: string | null;        // ses dernières lignes
};

export type Thread = {
  key: string;          // la conversation : un brouillon par clé
  session?: string | null;   // sa session de Claude Code ; une neuve : null, puis la sienne
  live: boolean;        // session en cours (false : une ancienne)
  name: string;
  color: string;
  dir?: string;
  title: string;
  status: AgentStatus;
  since?: number | null;
  context?: ContextUse;
  permission?: Permission | null;
  tasks?: TaskView[];   // conversation en cours : ses tâches de fond, les plus récentes en tête
  messages: Message[];
};

// Un message de l'appli en tête du panneau : 'notice' (le temps d'un enregistrement) ou 'status'.
export type NoticeKind = 'notice' | 'status';
export type Notice = { kind: NoticeKind; text: string };

export type Session = { sessionId: string; title?: string; lastModified: number; current: boolean };

export type Command = { name: string; description: string; argumentHint?: string };

export type ContextDetail = {
  total: number;
  max: number;
  percentage: number;
  model: string;
  categories: { name: string; tokens: number; kind: string; color?: string }[];
  memoryFiles: { path: string; tokens: number }[];
};

export type ProbeResult = { context?: ContextDetail | null; commands?: Command[]; error?: string };

export type DraftImage = { name: string; type: string; data: ArrayBuffer };
export type OutgoingDraft = { text: string; images: DraftImage[]; files: string[]; selection: string };
export type SendResult = { ok: boolean; error?: string };
export type AsideResult = { ok: true; answer: string } | { ok: false; error: string };

export type Attached = { files?: string[] };

export type Decision = 'allow' | 'always' | 'deny';
// Les réponses au formulaire : le texte de chaque question → sa réponse (un libellé, plusieurs joints par « , », ou un texte libre).
export type Answers = Record<string, string>;

// Un agent tel que le sélecteur, la palette et les notifications le montrent. activity : il travaille, il t'attend
// (detail dit pourquoi), sinon au repos.
export type AgentActivity = 'working' | 'waiting' | 'idle';
export type AgentWait = 'question' | 'permission' | 'answer' | 'error';
export type AgentView = {
  id: string;
  name: string;
  color: string;
  repo: string;                          // le nom de la famille (le dépôt)
  title: 'main' | 'worktree';            // dossier principal, worktree
  branch: string | null;                 // la branche de son dossier
  activity: AgentActivity;
  wait: AgentWait | null;                // waiting : ce qu'il attend ; sinon null
  detail: string | null;                 // waiting : la même chose, en une phrase ; sinon null
  parent: string | null;                 // l'id de l'agent du dossier principal (worktree) ; null : lui-même
  tasks?: number;                        // ses tâches de fond ; absent = 0
};
// Un agent vient de passer en attente : une notification du système (principal seul).
export type AgentEvent = { agentId: string; detail: string | null };
// beep : un agent vient de passer en attente (jamais au premier envoi) : la page bipe.
export type AgentsState = { agents: AgentView[]; shown: string | null; lang: VibeLang; beep?: true };

export interface ConvApi {
  onThread(fn: (data: Thread) => void): void;
  ready(): void;
  getConfig(): Promise<DictationConfig>;
  setDevice(id: string, label: string): void;
  setRecording(on: boolean): void;
  /** `text` : ce que whisper vient de rendre, inséré par la page dans la zone qui a le clavier. */
  transcribe(pcm: ArrayBuffer): Promise<TranscribeResult>;
  /** Lire à voix haute la réponse de rang `index` : le résumé retenu par le principal. */
  speak(index: number): Promise<SpeakStart>;
  cancelSpeak(id: number): void;
  /** part : le rang de la phrase que ce morceau dit (Message.audio). */
  onSpeakChunk(fn: (id: number, pcm: Uint8Array, rate: number, part: number) => void): void;
  onSpeakEnd(fn: (id: number, error: string | null) => void): void;
  history(): Promise<Session[]>;
  probe(): Promise<ProbeResult>;
  open(sessionId: string): void;
  resume(): void;
  current(): void;
  onNotice(fn: (notice: Notice | null) => void): void;
  /** Au travail, l'agent lit le message à sa prochaine étape. */
  send(draft: OutgoingDraft): Promise<SendResult>;
  /** Retirer un message pas encore lu (Message.id). */
  withdraw(id: string): Promise<SendResult>;
  /** Une question à part, sans interrompre l'agent ni entrer dans sa conversation : sa réponse, en Markdown. */
  aside(question: string): Promise<AsideResult>;
  attach(): void;
  onAttached(fn: (what: Attached) => void): void;
  onFocusInput(fn: () => void): void;
  pathFor(file: File): string;
  /** Répondre à la demande `key` ; answers : les réponses au formulaire (decision 'allow'). */
  answer(decision: Decision, key: number, answers?: Answers): void;
  openLink(url: string): void;
  showFile(file: string): void;
  /** VibeCoder : le relevé de l'agent affiché, ou null. */
  onVibe(fn: (view: VibeView | null) => void): void;
  /** Une opération de l'appli, sans agent (git, worktree, artefacts), par son nom. */
  vibeRun(op: VibeOpId, args: VibeOpArgs): Promise<SendResult>;
  vibeSet(patch: VibePatch): void;
  /** Un élément du relevé dans l'éditeur, par son id : la note ('n'), un artefact ('a<i>', 'dir:a<i>' : son dossier), un
   *  panneau ('panel:<nom>'), la disposition ('layout') — jamais un chemin. */
  vibeOpen(id: string, line?: number): void;
  /** Processus : une commande du fichier du projet par son rang dans VibeView.processes, ou le fichier du projet
   *  ('edit', 'setup') — jamais un texte ni un chemin. */
  vibeProcess(op: VibeProcessOp, index?: number): void;
  /** Suivre un fichier du relevé (la note 'n', un artefact 'a<i>') ; null : ne plus suivre ; son texte arrive par
   *  onVibeCode, à chaque changement sur le disque. */
  vibeFollow(id: string | null): void;
  onVibeCode(fn: (code: VibeCode | null) => void): void;
  /** Enregistrer le fichier suivi : le principal refuse un autre id. */
  vibeSave(id: string, text: string): Promise<SendResult>;
  /** Fichiers déposés sur l'arborescence Artefacts : le pont lit leurs chemins du File, la page n'en donne aucun ;
   *  folder : l'id d'un dossier du relevé (d<i>) ; absent ou inconnu : la racine. */
  vibeDrop(files: File[], folder?: string): Promise<SendResult>;
  /** Un panneau lit une source que son panel.json déclare ; toute autre est refusée. */
  panelRead(panel: string, source: string): Promise<PanelText>;
  /** L'état d'un panneau (<panneau>/state.json) : tout ce qu'un panneau peut écrire. */
  panelSave(panel: string, text: string): Promise<SendResult>;
  /** Une erreur du code d'un panneau : l'agent la lit par son outil `screen`. */
  panelError(panel: string, message: string): void;
  /** Les agents (sélecteur, palette, notifications), l'affiché et ce qui vient d'arriver aux autres. */
  /** L'agent montre l'interface : des étapes déjà vérifiées (shared/guide). */
  onGuide(fn: (steps: GuideStep[]) => void): void;
  onAgents(fn: (state: AgentsState) => void): void;
  /** Montrer cet agent (son id, vérifié dans la config par le principal) : jamais un chemin. */
  showAgent(id: string): void;
  /** Le menu de cet agent (clic droit sur son sélecteur), par son id. */
  agentMenu(id: string): void;
  /** Nouvel agent… : le menu du principal (dossier, worktree). */
  addAgent(): void;
  /** La page des réglages : lire (null), écrire un réglage ou lancer une de ses commandes ;
   *  rend toujours la page relue. Le principal vérifie l'expéditeur et chaque valeur. */
  settings(op: SettingsOp | null): Promise<SettingsView>;
}

/* ---- La page des réglages ------------------------------------------------------ */

export type SettingsCategory = 'dictation' | 'speech' | 'interface' | 'agents' | 'general';
export type SettingKey = 'lang' | 'vocabulary' | 'sound' | 'muteOthers' | 'discordMute' | 'speakLang'
  | 'speakVoice:fr' | 'speakVoice:en' | 'speakVolume' | 'vibeLang' | 'agentLang' | 'vibeTheme' | 'vibeZoom' | 'artifactTextMax'
  | 'agentCommand' | 'editorCommand' | 'terminalCommand' | 'vibeCommandPrefix';
export type SettingsInfo = 'whisperModel' | 'agentFound' | 'editor' | 'version';
export type SettingsCommand = 'installTts' | 'restoreSound' | 'whisperDir' | 'configFile' | 'instructions'
  | 'journal' | 'releases' | 'quit';
export type SettingItem =
  | { kind: 'choice'; key: SettingKey; value: string; choices: [string, string][] }
  | { kind: 'toggle'; key: SettingKey; value: boolean }
  | { kind: 'text' | 'command'; key: SettingKey; value: string; max: number }
  | { kind: 'number'; key: SettingKey; value: number }
  | { kind: 'mic'; value: string }
  | { kind: 'info'; key: SettingsInfo; value: string }
  | { kind: 'run'; key: SettingsCommand; disabled: boolean };
export type SettingsView = { categories: { id: SettingsCategory; items: SettingItem[] }[] };
export type SettingsOp = { set: SettingKey; value: unknown } | { run: SettingsCommand };

/* ---- VibeCoder (dans le panneau) ------------------------------------------------ */

export type VibeLang = 'fr' | 'en';
// L'apparence de la fenêtre (réglage Apparence, note 0.16.0-interface-lecture) : jamais celle du système.
export type VibeTheme = 'dark' | 'light';
// L'état git d'un fichier de la branche, comme VS Code : nouveau ou modifié hors de tout commit ; absent : commité.
export type VibeGit = 'new' | 'modified';

// La note du ticket de la branche (docs/tickets/…).
export type VibeNote = {
  path: string;
  text: string;
  before: string | null;       // la note au début du dernier tour, si elle a changé depuis (surlignage)
  git?: VibeGit;
};

// Le texte du fichier suivi, poussé par le principal ; null : trop gros, illisible, supprimé.
export type VibeCode = {
  id: string;
  text: string | null;
  time: number;
  truncated?: boolean;        // un artefact en texte, coupé à la limite configurée (artifactTextMax) ; absent : entier
};

// Un artefact du projet : la page ne le désigne que par son id. url : page, media (vibe-artifact://<agent>/a<i>?t=<time>) ;
// null : du texte.
export type VibeArtifact = {
  id: string;                  // a<i>, dans l'ordre des noms
  name: string;                // son chemin sous le dossier du projet, avec ses sous-dossiers
  kind: 'markdown' | 'text' | 'page' | 'media';   // page : HTML, SVG, en bac à sable ; media : image, PDF, son, vidéo
  size: number;
  time: number;
  url: string | null;
  truncated: boolean;          // du texte au-delà de la limite configurée
};
export type VibeArtifactDir = { id: string; name: string };   // d<i>, dans l'ordre des noms

// Une commande du projet (onglet Processus) : son état, la fin de son journal.
export type VibeProcess = {
  name: string;
  run: string;
  status: 'running' | 'stopped' | 'failed';
  since: number | null;        // lancée à (en cours), finie à ; null : jamais lancée
  exit: number | null;         // le code de sa dernière fin (null : tuée par un signal, ou pas finie)
  log: string;                 // la fin de son journal, sans couleurs
};
export type VibeProcessOp = 'start' | 'stop' | 'restart' | 'log' | 'edit' | 'setup';
// La recette du fichier du projet (setup, créer ou retirer un worktree) : la dernière de la famille.
export type VibeRecipe = { op: 'setup' | 'create' | 'remove'; running: boolean; last: { ok: boolean; line: string; time: number } | null };

// Ce que l'appli fait elle-même, sans agent.
export type VibeOpId = 'fetch' | 'pull' | 'push' | 'rebase' | 'switch-branch' | 'new-here' | 'new-worktree' | 'remove-worktree'
  | 'copy-artifact' | 'rename-artifact' | 'new-artifact-file' | 'new-artifact-folder' | 'trash-artifacts' | 'move-artifacts'
  | 'copy-artifacts' | 'duplicate-artifacts';
// Une opération en cours, et son dernier résultat.
export type VibeOp = { running: boolean; last: { ok: boolean; line: string; detail: string; time: number } | null };
export type VibeOpArgs = {
  branch?: string;             // switch-branch : une branche du relevé ; new-here, new-worktree : le nom saisi
  start?: string;              // le départ d'une branche créée (une branche du relevé) ; absent : la base du dépôt
  onto?: string;               // rebase : sur quoi (une branche du relevé) ; absent : la base du dépôt
  artifacts?: string[];        // des ids a<i> ou d<i> du dernier relevé, jamais un chemin
  folder?: string;             // le dossier visé : un id d<i> ; absent : la racine
  name?: string;               // rename-artifact, new-artifact-* : le nom tapé, revérifié par le principal
  names?: string[];            // trash-artifacts : les noms confirmés, comparés au relevé
};

// Un panneau du projet (panels/<nom>/) ou livré avec l'appli. url : vibe-panel://<nom>.<agent>/index.html?t=<time> ;
// error : son panel.json est fautif, ou la dernière erreur de son code.
export type VibePanel = { name: string; title: string; url: string; shipped?: true; error?: string };
export type PanelText = { ok: true; text: string } | { ok: false; error: string };

export type VibeView = {
  agentId: string;
  lang: VibeLang;
  agent: { model: string; effort: string; mode: string };
  repo: { branch: string; base: string; changed: number } | null;
  error: string | null;                  // pourquoi git ne répond pas (pas un dépôt, git introuvable…)
  child: boolean;                        // l'agent est un worktree : il reste sur sa branche
  note: VibeNote | null;
  branches: string[] | null;             // les branches locales ; null : pas encore lues
  // behind : commits de @{u} absents de HEAD (null : pas de branche distante suivie) ; ahead : l'inverse ;
  // baseAhead : commits de origin/<base> absents de HEAD.
  sync: { behind: number | null; ahead: number | null; baseAhead: number | null } | null;
  ops: Partial<Record<VibeOpId, VibeOp>>;
  processes: VibeProcess[];
  projectFile: boolean;                  // le fichier du projet existe
  setup: boolean;                        // … et il a un setup (*Préparer le projet*)
  recipe: VibeRecipe | null;
  artifacts: VibeArtifact[];
  artifactsDir: string;                  // le dossier du projet qui les contient (pour le `@`)
  artifactDirs: VibeArtifactDir[];
  panels: VibePanel[];
  layout: Layout;                        // la disposition de la fenêtre (panels/layout.json) : la dernière bonne
  layoutError: string | null;            // pourquoi le fichier d'aujourd'hui n'est pas suivi
  dev: 'install' | 'reload' | 'restart' | null;   // depuis les sources : une dépendance en retard (npm install), les pages reconstruites (recharger), le principal (redémarrer)
};

export type VibePatch = {
  seen?: true;                 // « Vu » : la note de référence devient l'actuelle
  model?: string;
  effort?: string;
  mode?: string;
  interrupt?: true;            // arrêter le tour en cours de l'agent
  layout?: Layout | null;      // la disposition, écrite dans panels/layout.json ; null : celle d'origine
  reloadUi?: true;             // en dev, les pages reconstruites : recharger la fenêtre, le principal continue
  restartApp?: true;           // en dev, le principal reconstruit : relancer l'appli (confirmé si des agents travaillent)
};
