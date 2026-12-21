/** bridge — le contrat entre les pages et le principal : ce que chaque pont
 *  (src/preload : panel) expose, et la forme des données échangées.
 *  Aucun code.
 *  Ne connaît pas : React, Electron. Utilisé par : les pages (src/renderer), les
 *  ponts (src/preload), le principal (src/main). Un canal ajouté ici l'est
 *  aussi dans le pont, dans la table de gestionnaires de sa fenêtre et dans
 *  tests/invariants/bridges.test.ts. */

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
// Ce qu'une course de l'agent signale sur son robot : une question tant qu'elle attend sa réponse,
// une fin tant que l'utilisateur ne l'a pas vue ; working : une course travaille.
export type RunSignal = 'asking' | 'done' | 'failed' | 'working';

/* ---- Panneau (window.conv) ---------------------------------------------------- */

export type Permission = { key: number; title: string; text: string; always: string[] };

export type Message = {
  role: 'user' | 'assistant' | 'system';
  kind?: 'compact' | 'output' | null;
  text: string;
  context?: string;     // texte sélectionné joint
  files?: string[];
  images?: string[];    // data URL
  time?: number | null;
  tools?: string[];
  audio?: boolean;
  notices?: ThreadNotice[];   // un message de VibeCoder (avis de fin, réveil du moteur) : une ligne repliée par avis
};

// Une ligne de VibeCoder dans le fil (readNotices, main/core/vibecoder) : fermée, elle dit l'action et son issue
// (« Vérifier la conception · terminée ») ; ouverte, l'avis entier tel qu'il est parti. alert : la pastille d'une
// issue qui compte (« en échec », « Appels refusés »), dans la langue de l'avis ; null : aucune.
export type ThreadNotice = { summary: string; text: string; alert: string | null };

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

export type Attached = { files?: string[] };

export type Decision = 'allow' | 'always' | 'deny';

// Un agent tel que le sélecteur, la palette et les notifications le montrent (vue C).
// activity : deux états seulement (note 0.16.0-un-agent-t-attend) : il travaille (son tour), il t'attend (waiting :
// le repère, detail dit pourquoi), sinon au repos.
export type AgentActivity = 'working' | 'waiting' | 'idle';
export type AgentView = {
  id: string;
  name: string;
  color: string;
  repo: string;                          // le nom de la famille (le dépôt)
  title: 'main' | 'worktree' | 'pr';     // dossier principal, worktree, PR #n
  pr?: number;                           // title 'pr' : son numéro
  branch: string | null;                 // la branche de son dossier
  step: VibeStepId | null;               // l'étape courante de son parcours (null : inconnue)
  activity: AgentActivity;
  detail: string | null;                 // waiting : pourquoi il t'attend (la phrase de sa ligne d'état, sa question…) ; sinon null
  parent: string | null;                 // l'id de l'agent du dossier principal (worktree, PR) ; null : lui-même
  tasks?: number;                        // ses tâches de fond (conversation et courses) ; absent = 0
};
// Un agent vient de passer en attente (un autre que l'affiché, ou l'affiché fenêtre sans le focus) : une notification du
// système (principal seul), detail : la phrase de son attente.
export type AgentEvent = { agentId: string; detail: string | null };
// Mes PR (note 0.16.0-mes-pr) : une PR ouverte dont l'utilisateur est l'auteur, dans un projet ouvert dans VibeCoder.
// review : la revue reçue ; ready : prête à fusionner (CI verte, revue approuvée ou non requise, aucun conflit, pas en
// brouillon) ; waiting : prête ou CI rouge, sans agent sur sa branche (le repère --vc-wait) ; agentId : l'agent sur sa
// branche (un clic le montre) ; url : sa page sur GitHub d'après l'origine du dépôt (I-32), null : aucune.
export type MyPrReview = 'approved' | 'changes' | 'commented' | 'none';
export type MyPr = {
  key: string;                           // `<projet>#<numéro>` : unique dans la liste
  repo: string;                          // le projet (le nom de la famille, comme AgentView.repo)
  number: number;
  title: string;
  ci: VibeCi['state'] | 'none';         // 'none' : aucun check sur la PR (rien à afficher, jamais prête)
  conflict: boolean;                     // GitHub voit un conflit avec la base (mergeable CONFLICTING)
  color: string;                         // la couleur du projet, celle de ses robots ('' : aucun agent du projet)
  review: MyPrReview;
  ready: boolean;
  waiting: boolean;
  agentId: string | null;
  url: string | null;
};
// beep : un agent vient de passer en attente, avec sa notification (jamais au relevé du lancement) : la page bipe.
// prs : Mes PR, de tous les projets (absent : aucune) ; showPrs : la page ouvre la vue Mes PR (le clic d'une notification).
export type AgentsState = { agents: AgentView[]; shown: string | null; beep?: true; prs?: MyPr[]; showPrs?: true };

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
  onSpeakChunk(fn: (id: number, pcm: Uint8Array, rate: number) => void): void;
  onSpeakEnd(fn: (id: number, error: string | null) => void): void;
  history(): Promise<Session[]>;
  probe(): Promise<ProbeResult>;
  open(sessionId: string): void;
  resume(): void;
  current(): void;
  onNotice(fn: (notice: Notice | null) => void): void;
  send(draft: OutgoingDraft): Promise<SendResult>;
  attach(): void;
  onAttached(fn: (what: Attached) => void): void;
  onFocusInput(fn: () => void): void;
  pathFor(file: File): string;
  answer(decision: Decision, key: number): void;
  openLink(url: string): void;
  showFile(file: string): void;
  /** VibeCoder : le relevé de l'agent affiché, ou null s'il est en conversation. */
  onVibe(fn: (view: VibeView | null) => void): void;
  /** Une action (son id dans VibeView.actions) → un message à l'agent affiché. */
  vibeRun(action: string, args: VibeArgs): Promise<SendResult>;
  vibeSet(patch: VibePatch): void;
  /** Valider ('ok'), refuser ('ko') ou oublier (null) : 'note', 'forme', 'case:<chemin du fichier>:<clé du cas>', 'check:<rang>' (une case du plan à l'écran). */
  vibeMark(target: string, verdict: 'ok' | 'ko' | null): void;
  /** Relecteur : ajouter au brouillon de revue de la PR (le texte du champ), ou en retirer une remarque. */
  vibeDraft(op: { add?: { target: string; text: string }; edit?: { id: number; text: string }; remove?: number }): void;
  /** Un fichier du relevé (son id), dans l'éditeur : jamais un chemin. */
  vibeOpen(id: string, line?: number): void;
  vibeRefresh(): void;
  /** Processus : une commande du fichier du projet par son rang dans VibeView.processes (lancer,
   *  arrêter, relancer, ouvrir son journal) ; ou ouvrir le fichier du projet ('edit') — jamais un texte ni un chemin. */
  vibeProcess(op: VibeProcessOp, index?: number): void;
  /** Une course (l'id de son action dans VibeView.runs) : l'arrêter, la garder ou l'annuler (arrêtée),
   *  répondre à sa demande d'autorisation — jamais un chemin ni un texte. */
  vibeRunOp(id: string, op: VibeRunOp): void;
  /** Voir le code : suivre un fichier du relevé — module (`m<rang>/<i>`), note (`n`), test d'invariant (`t<i>`),
   *  fichier d'un commit (`c<rang>/<i>`) — par son id, en créateur seulement pour la note et les tests, en relecteur
   *  seulement pour un fichier d'un commit ; null : ne plus suivre ; son texte arrive par onVibeCode, à chaque
   *  changement sur le disque (un fichier d'un commit : lu par git, une fois). */
  vibeFollow(id: string | null): void;
  onVibeCode(fn: (code: VibeCode | null) => void): void;
  /** Enregistrer le fichier suivi (son id : module, note, test) : le principal refuse un autre id, un fichier sorti du relevé ou grisé. */
  vibeSave(id: string, text: string): Promise<SendResult>;
  /** Fichiers déposés sur l'arborescence Artefacts : le pont lit leurs chemins du File, la page n'en donne aucun ;
   *  folder : l'id d'un dossier du relevé (d<i>), jamais un chemin ; absent ou inconnu : la racine. */
  vibeDrop(files: File[], folder?: string): Promise<SendResult>;
  /** Les agents (sélecteur, palette, notifications), l'affiché et ce qui vient d'arriver aux autres. */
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

export type SettingsCategory = 'dictation' | 'speech' | 'interface' | 'actions' | 'agents' | 'general';
// Un réglage de la page ; `effort:<id>` et `model:<id>` : ceux d'une action (son id).
export type SettingKey = 'lang' | 'vocabulary' | 'sound' | 'muteOthers' | 'discordMute' | 'speakLang'
  | 'speakVoice:fr' | 'speakVoice:en' | 'speakVolume' | 'vibeLang' | 'agentLang' | 'vibeTheme' | 'vibeZoom' | 'artifactTextMax'
  | 'agentCommand' | 'editorCommand' | 'terminalCommand' | 'vibeCommandPrefix' | 'outsideAgents'
  | `model:${string}` | `effort:${string}`;
export type SettingsInfo = 'whisperModel' | 'agentFound' | 'editor' | 'version';
export type SettingsCommand = 'installTts' | 'restoreSound' | 'whisperDir' | 'configFile' | 'instructions'
  | 'journal' | 'vibeDir' | 'releases' | 'quit';
export type SettingItem =
  | { kind: 'choice'; key: SettingKey; value: string; choices: [string, string][]; label?: string }  // label : une action, son libellé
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
// Le rôle, décidé par l'appli d'après la PR (jamais choisi) : créateur, relecteur.
export type VibeFlow = 'create' | 'review';
// Un seul parcours, les deux rôles : note → forme → invariants → modules → revue → pr.
export type VibeStepId = 'note' | 'forme' | 'invariants' | 'modules' | 'revue' | 'pr';
// facts : tous les faits de l'étape (l'infobulle du fil d'Ariane) ; head : ceux que l'étape ne montre nulle part
// en dessous (son en-tête) ; absent ou vide : aucun.
// check : la validation de l'étape (note, Forme, Invariants, Modules ; absent pour les autres et le relecteur).
export type VibeStep = {
  id: VibeStepId; status: 'done' | 'current' | 'todo'; facts: string; head?: string;
  check?: VibeStepCheck;
};

// La validation d'une étape (note 0.15.0-ecran-statuts) : state 'ok', cochée ; 'changed', ce qu'elle a validé a changé ;
// 'cascade', une étape d'avant décochée ou revalidée depuis (cause : la première étape décochée) ; null : jamais validée.
// now : l'empreinte de ce que Valider retiendrait aujourd'hui ; null : rien à valider, ou pas encore offert.
// by : 'system', validée par le système quand ses contrôles sont passés (note 0.16.0-controle-en-trois-points : la Forme,
// les invariants, les modules ; jamais la note) ; absent : validée à la main.
// withdrawn : l'utilisateur a retiré ce ✓ à la main et ce retrait tient pour le contenu d'aujourd'hui de l'étape (la Forme,
// les invariants, les modules ; chaque étape concernée, pas seulement celle que nomme la pause) ; absent : non
// (note 0.16.0-ecran-essentiel : le badge de l'étape dit « ✓ retiré » et le rend au clic).
export type VibeStepCheck = { state: 'ok' | 'changed' | 'cascade' | null; cause?: VibeStepId; now: string | null; by?: 'system'; withdrawn?: true };

// La pause où se tient le parcours du créateur (note 0.16.0-controle-en-trois-points) : 'note', la note validée a perdu
// son ✓ (tenue dans les trois rythmes) ; 'invariants', le premier commit fait, aucun module commencé ; 'modules', l'étape
// Modules faite, la Revue pas commencée (ces deux-là : le rythme par défaut seul) ; 'withdrawn:<étape>', l'utilisateur a
// retiré à la main le ✓ de cette étape (la Forme, les invariants, les modules) et ce retrait tient pour son contenu
// d'aujourd'hui (tenue dans les trois rythmes, comme 'note' ; le contenu changé ou l'étape revalidée à la main : plus de pause).
export type VibePause = 'note' | 'invariants' | 'modules' | 'withdrawn:forme' | 'withdrawn:invariants' | 'withdrawn:modules';

// preuve.md (note 0.16.0-controle-en-trois-points) : une ligne « → invariant » de la note — line, son texte ; proved,
// un mutant a fait échouer son test ; detail, le mutant qui l'a prouvée, ou pourquoi elle remonte à l'utilisateur ;
// found, preuve.md a une rubrique pour elle (false : aucune, la ligne est « écrite » ; absent : tenue pour trouvée).
export type VibeProofLine = { line: string; proved: boolean; detail: string; found?: boolean };
// La preuve des invariants par mutation : 'none', rien à prouver (aucune ligne « → invariant ») ; 'missing', pas de
// preuve, ou une ligne de la note n'y est pas ; 'blocked', une ligne pour l'utilisateur ([toi]) ; 'ok', toutes prouvées.
export type VibeProof = { state: 'none' | 'missing' | 'blocked' | 'ok'; lines: VibeProofLine[] };

// Les étapes qui ont une vue IDE et un menu de diff.
export type VibeDiffStep = 'forme' | 'invariants' | 'modules';
// Un fichier qui diffère d'une référence : added, absent de la référence (tout en ajouts) ; deleted, absent du disque
// (tout en retraits), id r<i> pour le suivre s'il n'est dans aucune autre liste du relevé.
export type VibeDiffFile = { path: string; id?: string; added?: true; deleted?: true };
// Les fichiers des vues IDE qui diffèrent du dernier commit (head) et de la validation de chaque étape (validated :
// absente si l'étape n'a pas de validation).
export type VibeDiffs = { head: VibeDiffFile[]; validated: Partial<Record<VibeDiffStep, VibeDiffFile[]>> };

// Une validation : validé, refusé, validé mais changé depuis, rien.
export type VibeMarkState = 'ok' | 'ko' | 'changed' | null;
export type MustNotMark = 'invariant' | 'variant' | 'review' | 'structure' | null;

// Un fichier du relevé, désigné par son id ; le chemin (relatif au dossier) ne sert qu'à l'affichage.
export type VibeFile = { id: string; path: string };
// L'état git d'un fichier de la branche, comme VS Code : nouveau ou modifié hors de tout commit ; absent : commité.
export type VibeGit = 'new' | 'modified';

// La dernière vérification de conception de la note du créateur (note 0.16.0-controle-en-trois-points : Vérifier, puis
// Valider la note, deux gestes) : 'clean', elle n'a rien trouvé (« rien de bloquant ») et la conception n'a pas changé
// depuis ; 'edited', elle n'a rien trouvé, la conception a changé depuis (Valider la note reste, l'écran le dit).
// null : jamais vérifiée, ou la dernière vérification a trouvé quelque chose (pas de Valider la note).
export type VibeNoteCheck = 'clean' | 'edited';

export type VibeNote = VibeFile & {
  text: string;
  before: string | null;       // la note au début du dernier tour, si elle a changé depuis (surlignage)
  filled: boolean;             // « Ce que ça fait » est rédigée
  mustNot: { text: string; mark: MustNotMark }[];
  mark: VibeMarkState;         // la note
  formeMark: VibeMarkState;    // sa rubrique « Forme »
  verified?: VibeNoteCheck | null; // créateur : ce qu'a rendu sa dernière vérification (Valider la note n'est montré qu'avec) ; absent = null
  nothingMark?: VibeMarkState; // ✓ Rien à écrire (Invariants, créateur) ; absent = null
  locked?: string | null;      // pourquoi elle ne s'édite pas (codeLock) ; absent = null : éditable
  git?: VibeGit;               // pas commitée : 'new' jamais commitée, 'modified' commitée puis changée ; absent : commitée
};

export type VibeModule = {
  path: string;                // tel que dans la Forme (« a + b » : une entrée à plusieurs chemins)
  paths: string[];             // ses chemins, un par « + » de l'entrée (journey, d'après NoteFacts) : un seul sans « + »
  contract: string;            // expose · ne connaît pas · utilisé par
  file: VibeFile | null;       // son fichier ou dossier, s'il existe
  touched: boolean;            // la branche le touche (un squelette compris)
  started?: boolean;           // un fichier a changé depuis son squelette : un commit sans la note le touche, ou, la note commitée, un fichier pas commité ; ou complet dès la Forme (T-47 : resté squelette, dans le premier commit) et chacun des autres modules commencé ; absent = comme touched
  commits: string[];           // hash des commits qui le touchent
  files?: (VibeFile & { deleted?: boolean; git?: VibeGit; skeleton?: true })[];  // touché : ses fichiers que la branche change (ids m<rang>/<i>) ; deleted : supprimé par la branche (absent = false) ; git : pas commité (absent : commité) ; skeleton : encore le squelette de la Forme (à générer) ; absent = []
  locked?: string | null;      // pourquoi Voir le code est grisé (codeLock) ; absent = null : éditable
  uncommitted?: boolean;       // des fichiers changés pas encore commités, ou commités puis retouchés (git status) ; absent = false
  skeleton?: boolean;          // tous ses fichiers sont encore le squelette de la Forme : à générer ; absent = false
};

// Le texte d'un fichier de module ou d'un commit, poussé par le principal (Voir le code) ; null : trop gros,
// illisible, supprimé (ou, d'un commit, absent à la tête de la PR).
// at : son texte à la base de la branche et au dernier commit (null : absent là) ; d'un commit : at.base à la
// base de la PR, at.head à sa tête (= text), at.commit ; absent : ni l'un ni l'autre (la note, un test).
export type VibeCode = {
  id: string;
  text: string | null;
  time: number;
  // commit : un fichier d'un commit, son texte au parent du commit et au commit (null : absent là)
  // validations : le texte du fichier à la validation de chaque étape qui le retient (null : absent de cette validation)
  at?: {
    base: string | null; head: string | null; commit?: { before: string | null; after: string | null };
    validations?: Partial<Record<VibeDiffStep, string | null>>;
  };
  truncated?: boolean;        // un artefact en texte, coupé à la limite configurée (artifactTextMax) ; absent : entier
};

// Un artefact de l'agent (le dossier du projet, VibeView.artifactsDir), tel que le relevé le donne : la page
// ne le désigne que par son id (I-37). url : page, media (vibe-artifact://<agent>/a<i>?t=<time>) ; null : du texte.
export type VibeArtifact = {
  id: string;                  // a<i>, dans l'ordre des noms
  name: string;                // son chemin sous le dossier du projet, avec ses sous-dossiers
  kind: 'markdown' | 'text' | 'page' | 'media';   // page : HTML, SVG, en bac à sable ; media : image, PDF, son, vidéo
  size: number;
  time: number;
  url: string | null;
  truncated: boolean;          // du texte au-delà de la limite configurée
};

// Un élément de la liste À faire du projet (a-faire.md, à la racine du dossier des artefacts, note 0.16.0-a-faire),
// tel que le relevé le donne, dans l'ordre du fichier : la page ne le désigne que par son rang (I-3), jamais par
// son texte ni par un chemin.
export type VibeTodo = {
  title: string;               // le titre ## de l'élément
  context: string;             // sa phrase de contexte (vide : aucune)
  branch: string | null;       // la ligne Branche : lancé (son clic ne remplit pas le champ) ; null : pas lancé
  // Note 0.16.0-a-faire-worktree-dependances : la première de ses lignes `Dépend de : <titre>` dont le titre est
  // encore dans la liste (lancé ou non) : grisé, « attend : <titre> » ; absent : il n'attend rien (toujours dit par le relevé).
  waits?: string;
  // Note 0.16.0-a-faire-groupes-etat : kind 'group', un `##` suivi de `###` (ses sous-tâches le suivent dans la
  // liste, kind 'sub') ; absent : une tâche simple. Un groupe n'a ni branche ni état propres ; une sous-tâche hérite
  // du waits de son groupe. state : où en est un élément lancé (branch), relu à chaque relevé ; absent : pas lancé.
  kind?: 'group' | 'sub';
  state?: VibeTodoState;
  // Note 0.16.0-a-faire-issues-github : le numéro de l'issue d'un projet tenu dans les issues GitHub (title : son titre,
  // context : son texte sans ses lignes Dépend de ni « - [ ] #n ») ; absent : un élément du fichier a-faire.md.
  issue?: number;
  // un groupe d'issues dont une sous-issue ouverte est montrée sous un autre groupe : la PR ne ferme pas son issue.
  partial?: true;
  // Note 0.16.0-liste-a-faire : sa ligne `Source : demande | défaut | revue`, en pastille dans la vue ; absent : pas de
  // ligne Source, une autre valeur, ou une issue GitHub.
  origin?: VibeTodoOrigin;
};
// demande : l'utilisateur l'a demandé ; défaut : relevé en route par l'agent ; revue : une remarque mise de côté.
export type VibeTodoOrigin = 'request' | 'defect' | 'review';
// lancé (sa branche n'existe pas en local) ; en cours (elle existe) ; à tester (sa PR ouverte, Mes PR) ; fait (sa PR
// fusionnée, d'après le relevé de l'agent sur cette branche) : le plus avancé que disent les sources.
export type VibeTodoState = 'launched' | 'doing' | 'testing' | 'done';

// Un dossier sous le dossier du projet (ni caché ni lien), tel que le relevé le donne : la page ne le désigne
// que par son id (I-37), comme un artefact.
export type VibeArtifactDir = {
  id: string;                  // d<i>, dans l'ordre des noms
  name: string;                // son chemin sous le dossier du projet
};

// Un cas d'un test d'invariant, lu en pseudo-code.
export type ReadingCase = {
  title: string;               // tel que dans le test
  pseudo: string;              // proche de Vitest : it, expect, étant donné / quand / alors
  edges: string[];             // ses cas limites
  guarantees: string;          // ce qu'il garantit (ligne de la note, I-…)
  warning: string | null;      // il n'observe pas vraiment la propriété (mock, boucle, valeur…)
};

export type VibeTestFile = VibeFile & {
  blob: string;                          // son empreinte git (nomme sa lecture : <sorties>/invariants/<blob>.md)
  cases: string[];                       // titres des cas trouvés dans le fichier
  lines: number[];                       // la ligne (1…) de chaque cas, dans l'ordre de cases : Ouvrir à la ligne
  source: string;                        // le texte du fichier, pour le montrer à côté de sa lecture ; '' au-delà de 200 Ko
  base?: string | null;                  // son texte à la base de la branche ; null : absent à la base, ajouté par la branche ; absent : inconnu (pas de base, ou au-delà de 200 Ko)
  reading: ReadingCase[] | null;         // null : pas encore lu
  stale?: boolean;                       // la lecture d'un cas au moins est périmée (staleCases) ; absent = false
  staleCases?: string[];                 // les clés des cas dont le bloc a changé depuis la lecture ; absent = aucun
  marks: Record<string, VibeMarkState>;  // par clé de cas (caseKeys de shared/test-cases : le titre, « <titre> n° 2 »…)
  commonChanged?: string[];              // les clés des cas « changed » parce que le code commun du fichier a changé ; absent = aucun
  changedFromBase?: string[];            // relecteur : les clés des cas d'avant la branche dont la PR a changé le bloc (un test protégé modifié) ; absent = aucun
  hashes?: { blocks: string[]; common: string };   // l'empreinte du bloc de chaque cas (ordre de cases) et du code commun ; absent : aucun cas ne se valide
  locked?: string | null;                // pourquoi il ne s'édite pas (codeLock) ; absent = null : éditable
};

// level : son importance, lue en tête du titre (`[important]`, `[secondaire]`) et retirée de text ; absent : sans niveau.
// recommended (note 0.16.0-express-plus) : le rang de la seule réponse proposée marquée « (recommandé…) » ; absent :
// aucune, ou plus d'une (dans le doute, aucune) ; la réponse garde son texte, marque comprise.
// text : le titre et le contexte fondus, comme avant (la clé des réponses en cours) ; title (note
// 0.16.0-interface-lecture) : la ligne `##` seule, sans numéro ni niveau ; context : les lignes entre le titre et
// les réponses, jointes ; absent : aucun contexte (pas de bouton Contexte). Absents tous deux : une question écrite
// à la main (les tests), text sert de titre.
export type VibeQuestion = {
  n: number; text: string; options: string[]; level?: 'important' | 'secondary'; recommended?: number;
  title?: string; context?: string;
};
// done null : à vérifier à la main ; manual : une case du § A.3 que l'on coche à la main (`a3:<rang>`, F-102).
export type VibeCheck = { text: string; done: boolean | null; manual?: boolean };
// mark : le verdict du relecteur sur ce commit (« commit:<hash> », T-23) ; absent = null.
export type VibeCommit = { hash: string; subject: string; fixup: boolean; files: string[]; mark?: VibeMarkState };
// Ce qu'un skill a écrit pour l'écran (Markdown), et quand.
export type VibeOutput = { text: string; time: number };

export type VibeAction = {
  id: string;
  step: VibeStepId | null;     // null : partout (barre de la conversation)
  label: string;
  hint: string;
  who: string;                 // qui travaille : 'haiku', 'sonnet', 'opus · élevé', 'agent'
  models: string[];            // un skill qui fixe son modèle : les modèles qu'on peut lui choisir ('haiku', 'sonnet', 'opus') ; [] : modèle de l'agent
  model: string | null;        // le modèle conseillé (celui du skill) ; null : modèle de l'agent
  kind: 'send' | 'prefill';    // envoyé aussitôt, ou préparé dans le champ
  needs: 'none' | 'text';      // 'text' : il exige le texte du champ
  usesText: boolean;           // son gabarit prend le texte du champ ({{text}}), s'il y en a
  text?: string;               // 'prefill' : le texte à mettre dans le champ ({{quote}} : ce qu'on cite)
  primary: boolean;            // ce que le guide fait faire ensuite (mis en avant dans l'en-tête de l'étape en cours)
  disabled: string | null;     // pourquoi c'est grisé (le principal la refuse), même masquée
  hidden: boolean;             // pas de sens maintenant : pas affichée (l'état de la PR ne fait que masquer)
  // Faite aussi par l'appli, sans agent (F-114 : commit, publish, load-pr, base…) : en cours, et son dernier
  // résultat (✓/✗, une ligne, le détail) ; only : seulement par l'appli (pas de « via ») ; absent : seulement
  // par l'agent. new-worktree : le résultat de ce que l'appli fait après l'agent (le worktree, l'enfant).
  // elsewhere : elle travaille dans un autre dossier que celui de l'agent (place.ts : ELSEWHERE) : le bouton
  // direct n'est pas grisé par une conversation qui travaille ; « via » l'est toujours.
  direct?: { running: boolean; last: { ok: boolean; line: string; detail: string; time: number } | null; only?: true; elsewhere?: true };
  efforts?: string[];          // un skill dont on choisit l'effort : les niveaux proposés ; absent = [] : celui du skill
};

// L'avancement d'une course : la vague en cours, les tâches finies sur le total, les corrections faites, et
// si Opus a été appelé ; stage (note 0.16.0-express-visible) : l'étape que son fil principal dit en cours (la tâche
// in_progress de son dernier TodoWrite : « Test », « Code », « Vérifications », « PR » pour le correctif express) ; absent : aucune.
export type VibeRunProgress = { wave: number; done: number; total: number; fixes: number; opus: boolean; stage?: string };

// Une course : une action d'étape qui court à part de la conversation (onglet Actions). stopped : arrêtée,
// à garder (kept) ou annuler (undone) ; running, asking et stopped retiennent les autres.
export type VibeRun = {
  id: string;                  // l'id de son action
  label: string;
  who: string;                 // qui travaille, comme VibeAction.who
  state: 'running' | 'asking' | 'stopped' | 'done' | 'failed' | 'kept' | 'undone';
  since: number;               // lancée à
  end: number | null;          // finie ou arrêtée à
  reply: string;               // sa réponse (Markdown), '' tant qu'elle n'a rien dit
  permission: { tool: string; target: string } | null;   // toujours null : une course ne demande plus rien (0.15.0) ; gardé pour run list (CLI) et les invariants qui le citent
  progress?: VibeRunProgress;  // son avancement, quand le fil de l'agent le donne ; absent : inconnu
  branch?: string | null;      // la branche où elle est née (Run.branch) ; absente ou null : inconnue
};
export type VibeRunOp = 'stop' | 'keep' | 'undo' | 'allow' | 'always' | 'deny';

// L'état des checks du commit de tête d'une PR, lu par gh (note 0.16.0-ligne-apres-pr) : 'ok' tous passent ; 'ko' un au
// moins en échec (failed : leurs noms, dans l'ordre) ; 'pending' un au moins en cours, ou aucun check encore.
export type VibeCi = { state: 'ok' | 'ko' | 'pending'; failed: string[] };
// La revue reçue par la PR du créateur, lue par gh (demandé le 27 novembre 2026) : la décision de GitHub (null : aucune, ou
// inconnue) et, du plus ancien au plus récent, ses revues (APPROVED, CHANGES_REQUESTED, COMMENTED, DISMISSED) et ses
// commentaires (COMMENT) : l'auteur (son login, '' hors forme), le texte (Markdown, borné), la date ISO. Les commentaires
// dans le code n'y sont pas (une autre lecture de GitHub, hors de la liste en lecture seule).
export type VibeReview = { author: string; state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' | 'DISMISSED' | 'COMMENT'; body: string; at: string };
export type VibeReviews = { decision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null; items: VibeReview[] };
export type VibePr = {
  number: number; title: string; url: string; author: string; base: string; head: string; body: string;
  state: 'OPEN' | 'CLOSED' | 'MERGED' | null;   // null : inconnu (fiche d'avant la 0.8.0-rc.2)
  ci?: VibeCi | null;   // créateur : les checks de sa tête, d'après gh seul (jamais ci.md ni une fiche) ; absent ou null : inconnu
  headOid?: string;     // créateur : le commit de tête que gh juge (headRefOid), d'après gh seul ; absent : inconnu
  reviews?: VibeReviews | null;   // créateur : la revue reçue, d'après gh seul ; absent ou null : inconnue
};
// La carte d'une PR de la vue des branches (note 0.16.0-interface-lecture), d'après gh, pour les trois listes : sa
// branche (head), ses checks ('none' : aucun), la revue reçue, un conflit avec la base, le brouillon, et ses deux
// dates ISO (ouverte, dernière activité ; '' : inconnue). Absente : une liste écrite à la main (les tests).
export type VibePrCard = {
  head: string; ci: VibeCi['state'] | 'none'; review: MyPrReview; conflict: boolean; draft: boolean;
  createdAt: string; updatedAt: string;
};
export type VibePrItem = { number: number; title: string; author: string; url: string; card?: VibePrCard };
export type VibeComment = { id: number; target: string; text: string };
// Une commande du projet (onglet Processus) : telle que dans le fichier du projet, son état, la fin de son journal.
export type VibeProcess = {
  name: string;
  run: string;
  status: 'running' | 'stopped' | 'failed';
  since: number | null;        // lancée à (en cours), finie à ; null : jamais lancée
  exit: number | null;         // le code de sa dernière fin (null : tuée par un signal, ou pas finie)
  log: string;                 // la fin de son journal, sans couleurs
};
export type VibeProcessOp = 'start' | 'stop' | 'restart' | 'log' | 'edit' | 'setup';
// La recette du fichier du projet (setup, créer ou retirer un worktree), lancée
// par l'appli : la dernière de la famille, en cours ou finie (sa dernière ligne utile).
export type VibeRecipe = { op: 'setup' | 'create' | 'remove'; running: boolean; last: { ok: boolean; line: string; time: number } | null };
export type VibeWorktree = { state: 'creating' | 'open' | 'robot'; temp: boolean; dir: string };

export type VibeView = {
  agentId: string;
  lang: VibeLang;
  agentLang?: VibeLang;                  // la langue qu'écrivent les agents (celle de la marque d'Express+ dans la note) ; absente : lang
  flow: VibeFlow;
  autonomy?: 'guide' | 'vibe';            // d'avant la 0.12.0, ignorée
  vibe?: boolean;                        // le mode Vibe en cours (F-103) ; absent : non
  express?: boolean;                     // le rythme : express (aucune pause), sinon par défaut (deux pauses) ; absent : par défaut
  expressPlus?: boolean;                 // Express+ (express vrai aussi) : l'appli répond seule aux questions de la note qui ont une réponse recommandée ; absent : non
  pause?: VibePause | null;              // créateur : la pause où se tient le parcours ; absent ou null : aucune
  proof?: VibeProof;                     // créateur : la preuve des invariants par mutation (preuve.md) ; absent : pas lue
  prepare?: string[];                    // relecteur : les lectures que « Préparer la revue » lancerait (ids d'actions, dans l'ordre) ; vide : rien à lancer ; absent : créateur
  agent: { model: string; effort: string; mode: string };
  repo: { branch: string; base: string; changed: number } | null;
  error: string | null;                  // pourquoi le parcours manque (pas un dépôt, git introuvable…)
  steps: VibeStep[];
  note: VibeNote | null;
  questions: VibeQuestion[];             // les questions ouvertes de l'agent
  modules: VibeModule[];
  invariants: VibeTestFile[];
  variants: (VibeFile & { cases: number })[];
  commits: VibeCommit[];
  outputs: Record<string, VibeOutput>;   // par nom connu (main/core/vibecoder : OUTPUTS)
  checklist: VibeCheck[];                // créateur : la liste du § A.3 ; relecteur : vide
  actions: VibeAction[];
  skills: string[];                      // skills du projet et de l'utilisateur
  pr: VibePr | null;                     // la PR du rôle (créateur : la PR ouverte de la branche ; relecteur : la PR suivie)
  // Les PR ouvertes du dépôt (les deux parcours) : les miennes, celles à relire, toutes ; null : pas encore
  // de réponse de gh ; false : gh en échec.
  prs: { mine: VibePrItem[]; review: VibePrItem[]; all: VibePrItem[] } | false | null;
  // Toujours remplis par le relevé (optionnels pour les vues écrites à la main, comme les tests) :
  screen?: VibeCheck[];                  // le plan à l'écran (ecran.md), les deux rôles ; vide : pas de plan
  loaded?: VibePr | null;                // la PR suivie et sa fiche pr-<n>.json (les deux parcours : la vue des branches)
  child?: boolean;                       // l'agent est un worktree (enfant ou robot) : il reste sur sa branche
  dev?: 'reload' | 'restart' | null;     // depuis les sources : les pages reconstruites (recharger) ou le principal (redémarrer)
  branches?: string[] | null;            // les branches locales
  // behind : commits de @{u} absents de HEAD (null : pas de branche distante suivie) ;
  // baseAhead : commits de origin/<base> absents de HEAD.
  sync?: { behind: number | null; baseAhead: number | null } | null;
  draft: VibeComment[];                  // relecteur : le brouillon de revue de la PR
  // relecteur : la PR suivie dans un worktree (F-110) — sur l'agent du dépôt, en
  // création, ouvert sans robot, ou son robot temporaire là ; temp : ce robot-ci.
  worktree?: VibeWorktree | null;
  // Processus : les commandes du fichier du projet (toujours remplis par le relevé) ; projectFile : il existe.
  processes?: VibeProcess[];
  projectFile?: boolean;
  setup?: boolean;                       // le fichier du projet a un setup (*Préparer le projet*)
  recipe?: VibeRecipe | null;            // la recette de la famille, en cours ou la dernière
  runs?: VibeRun[];                      // les courses, la plus récente d'abord (toujours rempli par le relevé)
  queued?: string[];                     // les actions en file d'attente, par id, dans l'ordre (toujours rempli par le relevé)
  request?: { branch: string } | null;   // créateur : la branche nommée pour la nouvelle demande retenue, qui attend son choix
  artifacts?: VibeArtifact[];            // les artefacts de l'agent (toujours rempli par le relevé)
  artifactsDir?: string;                 // le dossier du projet qui les contient (pour le `@`)
  artifactDirs?: VibeArtifactDir[];      // ses dossiers, même vides (toujours rempli par le relevé)
  // La liste À faire du projet (toujours remplie par le relevé) ; onBase : l'id de l'agent du projet qui est sur
  // la base (l'affiché s'il y est), à qui va la demande d'un élément ; null : aucun. root (note
  // 0.16.0-a-faire-worktree-dependances, toujours rempli par le relevé) : l'agent racine de la famille, sur la copie
  // principale, d'où part le worktree d'un élément quand onBase est null ; null : aucun (la racine retirée), les
  // éléments grisés.
  // source (note 0.16.0-a-faire-issues-github) : 'github', la liste lue dans les issues ouvertes du dépôt (le lien de
  // la vue ouvre leur page) ; absent : le fichier a-faire.md.
  todo?: { items: VibeTodo[]; onBase: string | null; root: string | null; source?: 'github'; unavailable?: true };   // unavailable : gh issue list en échec, aucune liste gardée
  // Les fichiers que change la branche (ids b<i>, triés ; toujours rempli par le relevé) ; deleted : supprimé
  // par la branche (absent = false) ; git : pas commité, nouveau ou modifié (absent : commité) ; locked : pourquoi
  // il ne s'édite pas (codeLock), null : éditable.
  files?: (VibeFile & { deleted?: boolean; git?: VibeGit; locked: string | null })[];
  modulesView?: 'ide' | 'list';          // d'avant la 0.16.0-ecran-essentiel (Vue IDE · Vue liste) : le créateur ne le lit plus, le relecteur si
  diffs?: VibeDiffs;                     // les fichiers qui diffèrent du dernier commit et des validations (créateur, toujours rempli par lui)
  time: number;                       // heure du relevé
};

export type VibeArgs = {
  text?: string;               // le texte du champ (ou celui que la vue donne : la remarque d'Appliquer)
  module?: number;             // rang dans VibeView.modules
  commit?: string;             // hash d'un commit de VibeView.commits
  file?: string;               // {{files}} : l'id d'un test de VibeView.invariants (relu même s'il est lu), ou '*' : tous
  check?: number;              // {{check}} : le rang d'un élément de checks.json ; absent : toutes
  pr?: number;
  answers?: string[];          // réponses aux questions, dans leur ordre
  verdict?: 'approve' | 'comment' | 'request-changes';
  model?: string;              // posé par le principal d'après la configuration : ce que la page envoie est ignoré
  direct?: boolean;            // VibeAction.direct : l'appli la fait elle-même, sans agent (F-114)
  branch?: string;             // switch-branch : une branche de VibeView.branches ; new-here, new-worktree : le nom saisi
  start?: string;              // le départ d'une branche créée
  onto?: string;               // rebase : sur quoi rebaser
  artifacts?: string[];        // les actions sur les artefacts : des ids a<i> ou d<i> du dernier relevé, jamais un chemin
  folder?: string;             // le dossier visé : un id d<i> du dernier relevé ; absent : la racine
  name?: string;               // rename-artifact, new-artifact-* : le nom tapé, un nom seul, revérifié par le principal
  names?: string[];            // trash-artifacts : les noms confirmés, comparés au relevé, jamais lus comme des chemins
  effort?: string;             // posé par le principal d'après la configuration : ce que la page envoie est ignoré
  pieces?: Omit<OutgoingDraft, 'text'>;  // les pièces jointes du champ de l'action (images, fichiers, sélection)
  todo?: number;               // new-request, new-worktree : le rang d'un élément de VibeView.todo.items (son clic), revu par le principal
};

export type VibePatch = {
  vibe?: false;                // Arrêter, le bouton du moteur : arrêter le mode Vibe (la course en cours finit)
  express?: boolean | 'plus';  // le rythme : passer en express (true), en Express+ ('plus'), revenir au rythme par défaut (false)
  pr?: number | null;          // la PR suivie
  seen?: boolean;              // « Vu » : la note de référence devient l'actuelle
  modulesView?: 'ide' | 'list'; // d'avant la 0.16.0-ecran-essentiel : le créateur ne l'envoie plus, le relecteur si
  model?: string;              // le modèle de l'agent, comme son menu
  effort?: string;
  mode?: string;
  interrupt?: boolean;         // arrêter le tour en cours de l'agent (comme Interrompre de son menu)
  worktree?: true;             // le robot de la PR suivie dans son worktree : l'afficher, ou le proposer (question de confiance)
  prs?: true;                  // les trois listes de VibeView.prs (gh, sans agent), les deux parcours
  runsSeen?: boolean;          // true : l'onglet Actions de l'agent affiché est ouvert, ses courses vues ; false : fermé
  reloadUi?: true;             // en dev, les pages reconstruites : recharger les fenêtres, le principal continue
  restartApp?: true;           // en dev, le principal reconstruit : relancer l'appli (confirmé si des agents travaillent)
};
