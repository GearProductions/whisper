/** panel-app — l'écran de l'appli : VibeCoder, pour l'agent affiché (son relevé,
 *  `conv:vibe`, sur sa conversation en cours), ou l'accueil (NoAgent) quand il
 *  n'y a aucun agent. La conversation de l'agent (`conv:thread`, envoyée par le
 *  principal à l'ouverture, à chaque changement et au fil d'un tour) est la
 *  colonne de droite de VibeCoder (affichée ou masquée, sa largeur : retenues
 *  ici, pour tous les agents) ; le volet des tâches de fond est son onglet
 *  Tâches. Tant que le relevé de l'agent affiché n'est pas là, rien n'est
 *  montré. Une action prend le texte que l'écran lui donne (une remarque) ;
 *  un message de la conversation (Demander sans modifier, Où j'en suis ?,
 *  Proposer les commandes) prend celui du champ de la conversation (vidé une
 *  fois parti), ou y prépare un message ; une action qui exige une demande
 *  (takesConversation : Rédiger la note, Nouvelle demande) prend ce champ et
 *  ses pièces jointes (vidés une fois partie ; vide : « Dictez ou écrivez
 *  d'abord… », le champ prend le clavier) ; Poser la forme, Écrire les
 *  invariants partent sans texte. La dictée
 *  (le micro du champ, maintenu ; createDictation) rend le texte de whisper à
 *  la zone de texte qui a le clavier (commentaire, réponse
 *  libre ; pas un éditeur de code ni un champ d'une ligne), sous sa longueur,
 *  sinon au champ de la conversation ; sa phase (erreur, aucune parole) va à
 *  la ligne d'état du champ ; le micro de chaque champ d'agent de VibeCoder (contexte Mic ; une image jointe s'agrandit par le contexte Zoom,
 *  prompt-tools) est celui-là, et il donne le clavier à son champ. Écouter lit une réponse par son rang
 *  (createSpeechPlayer), le bip suit le réglage du son.
 *  La colle : seul fichier du panneau qui connaît le pont (window.conv) ; il
 *  tient le brouillon de chaque conversation et la saisie de VibeCoder de
 *  chaque agent (createKept). Voir le code : le fichier de module suivi
 *  (`conv:vibeCode`), suivre et enregistrer reliés au pont ; un autre fichier
 *  suivi, ou aucun, efface le texte du précédent (vibe-coder cesse de suivre
 *  quand l'agent ou l'étape change). Un dépôt de fichiers sur la page rejoint la
 *  conversation, sauf sous une zone qui le prend elle-même (`[data-own-drop]` :
 *  l'arborescence des artefacts entière, via vibeAct.drop(files, dossier), qui passe les File
 *  au pont et l'id du dossier d'arrivée, jamais un chemin) ; un glisser interne de
 *  l'arborescence (aucun File), lâché où que ce soit, ne joint rien.
 *  Le « @ » du champ : le Composer reçoit les artefacts du seul agent affiché
 *  (vibeShown : même clé que le relevé).
 *  Changement d'agent : l'écran garde la dernière paire fil + relevé cohérente
 *  jusqu'à l'arrivée des deux du nouvel agent (held) : jamais de page vide.
 *  Les agents (`agents:state`, onAgents) : l'agent affiché au sélecteur de VibeCoder, les raccourcis de
 *  core/switcher (Ctrl+K la palette, Ctrl+Tab l'agent d'avant, Ctrl+N un nouvel agent, Ctrl+Maj+B les
 *  branches, Ctrl+J l'agent suivant qui attend : nextWaiting, montré par conv.showAgent ; dans la fenêtre seulement),
 *  la palette et ses mouvements (afficher, lancer une action par son id, branches, ajouter),
 *  les robots des agents dans l'en-tête de VibeCoder (agent-notices : clic, l'afficher ; l'affiché, la
 *  palette ; clic droit, son menu) et le bip de la réponse (660 Hz, réglage Bip) quand le principal le demande
 *  (AgentsState.beep : un agent vient de passer en attente, avec sa notification ; note 0.16.0-un-agent-t-attend),
 *  Mes PR (note 0.16.0-mes-pr) : la vue ouverte ou fermée ici (l'icône d'agent-notices, un second clic ou Échap la
 *  referme ; AgentsState.showPrs, le clic d'une notification, l'ouvre), ses PR (AgentsState.prs) passées à my-prs-view
 *  dans vibe-coder ; un clic sur une PR (prPick de core/switcher) : conv.showAgent, sinon conv.openLink de son adresse,
 *  aucun canal de plus,
 *  À faire (note 0.16.0-a-faire) : la vue ouverte ou fermée ici (l'icône d'agent-notices, un second clic ou Échap la
 *  referme ; ouvrir l'une de Mes PR ou d'À faire ferme l'autre), la liste du relevé (VibeView.todo) passée à todo-view
 *  dans vibe-coder ; un clic sur un élément (todoPick de core/vibecoder) : l'agent sur la base montré au besoin
 *  (conv.showAgent), puis son champ rempli du texte de l'élément et le rang retenu ; la demande qui part de ce champ
 *  (new-request, Rédiger la note sur la base comprise) porte args.todo, une fois ; le champ vidé, le rang oublié ;
 *  ouvrir le fichier : conv.vibeOpen('todo') ; aucun canal de plus ;
 *  aucun agent du projet sur la base (note 0.16.0-a-faire-worktree-dependances : todoPick rend branch) : la racine
 *  montrée au besoin, rien ne lui est envoyé, sa carte Créer tenue ici (le nom proposé, le rang ; skills-bar held),
 *  oubliée quand l'agent affiché change ; Nouveau worktree réussi avec ce rang : le nom envoyé et le texte de
 *  l'élément (pris dans le relevé au clic) retenus, et le premier agent montré sur cette branche (son relevé) a son
 *  champ rempli, une fois ; aucun canal ni champ de relevé de plus ; note 0.16.0-a-faire-groupes-etat : le rang
 *  retenu garde aussi le texte pris au clic, et n'est envoyé (args.todo) que si l'élément de ce rang a encore ce texte
 *  au relevé (todoHeld : un groupe, ses sous-tâches libres comprises) ; sinon la demande part sans lien (et la carte Créer tenue est retirée),
 *  l'historique à la place du fil dans la colonne de VibeCoder (🕘), ⚙ Réglages : la page des réglages
 *  (SettingsPage, par-dessus l'écran) ouverte par conv.settings(null), les micros énumérés ici (listInputs) ;
 *  un réglage ou une commande (onSet, onRun) passe par conv.settings(op), qui rend la page relue, montrée à
 *  la place de l'affichée ; un micro choisi (onMic) par conv.setDevice.
 *  Les pièces jointes des champs de VibeCoder : leurs File passent par la même lecture que celle de la
 *  conversation (piecesOf) ; le trombone d'un champ (vibeAct.attach) retient ce champ, le choix du
 *  dialogue (onAttached) va à lui seul, sinon (le trombone de la conversation) au champ de la conversation.
 *  Ne connaît pas : le principal autrement que par le pont. Utilisé par : main.tsx. */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import {
  appendDictation, createDrafts, createPermissionGuard, EMPTY, followsEnd, IMAGE_TYPES, isBusy, piecesArg, revoke, titleOf, toDraft,
  withAttached, withPieces, type Draft, type Piece,
} from 'core/conversation';
import { createDictation, type Phase } from 'core/dictation';
import { lastShown, nextWaiting, prPick, recent, shortcut, type PaletteMove, type Scope } from 'core/switcher';
import { createSpeechPlayer } from 'core/speech';
import { createKept, t as vibeStrings, takesConversation, todoHeld, todoPick, withPrefill } from 'core/vibecoder';
import type { AgentsState, AgentView, MyPr, Attached, Command, ConvApi, MicDevice, Notice, ProbeResult, SendResult, SettingsOp, SettingsView, Session, Thread, VibeArgs, VibeCode, VibeView } from 'technicals/bridge';
import { beep, listInputs, openMic, record } from 'technicals/audio';
import { dictationField, dictationText, imagePng } from 'technicals/dom';
import {
  ArchivedBar, Composer, ContextDetail, HistoryList, Lightbox, NoticeBar, showsWorking, TasksPane, ThreadContent,
  type ThreadActions,
} from './components';
import { AgentNotices, Mic, NoAgent, Zoom, Palette, SettingsPage, SkillsBar, VibeCoder, MyPrsView, TodoView, type Side, type VibeActs } from './vibecoder';

const REPLY_FREQ = 660; // le bip d'un agent qui passe en attente (F-55), celui de l'ancienne icône
const STATUS_MS = 10000; // un message de l'appli (téléchargement…) s'efface seul
const AT_END_PX = 40;

type Overlay = 'none' | 'context';

export function PanelApp({ conv }: { conv: ConvApi }) {
  const [data, setData] = useState<Thread | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [overlay, setOverlayState] = useState<Overlay>('none');
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [zoom, setZoomState] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [status, setStatus] = useState('');
  const [sending, setSending] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [tasksOpen, setTasksOpen] = useState(false);
  const [vibe, setVibe] = useState<VibeView | null>(null);
  const [vibeSide, setVibeSide] = useState<Side>({ open: true, width: 400 });
  const [vibeCode, setVibeCode] = useState<VibeCode | null>(null);
  const [agents, setAgents] = useState<AgentsState | null>(null);  // null jusqu'au premier conv:agents
  const [palette, setPalette] = useState<Scope | null>(null);        // ouverte : sa portée
  const [branchesAsk, setBranchesAsk] = useState(0);                // +1 : VibeCoder ouvre ses branches
  const [center, setCenter] = useState<'prs' | 'todo' | null>(null);  // la vue Mes PR ou À faire, au centre de VibeCoder (une seule)
  const [historyOpen, setHistoryOpen] = useState(false);            // l'historique dans la colonne de VibeCoder
  const [settings, setSettings] = useState<{ view: SettingsView; mics: MicDevice[] } | null>(null); // la page des réglages, ouverte
  const attachTo = useRef<((what: Attached) => void) | null>(null);  // le champ qui a ouvert le trombone ; null : la conversation

  const [drafts] = useState(createDrafts);
  const [kept] = useState(createKept); // la saisie de VibeCoder, par agent
  const [guard] = useState(() => createPermissionGuard());
  const commands = useRef(new Map<string, Command[]>()).current;
  const current = useRef<Thread | null>(null);  // la conversation affichée, pour les écoutes
  const overlayRef = useRef<Overlay>('none');
  const [todoHold, setTodoHold] = useState<{ agent: string; branch: string; rank: number; text: string } | null>(null);  // la carte Créer tenue ici : un élément d'À faire, aucun agent sur la base
  const todoOnBranch = useRef<{ branch: string; text: string; root: string; time: number } | null>(null);  // Nouveau worktree parti : le champ du premier agent de cette famille (root) montré sur cette branche
  const todoRank = useRef<{ agent: string; rank: number; text: string } | null>(null);  // l'élément d'À faire dont le champ de cet agent est rempli, son texte pris au clic
  const todoFill = useRef<{ agent: string; text: string } | null>(null); // le champ à remplir quand l'agent de la base arrive
  const recents = useRef<string[]>([]);         // les agents affichés, du dernier au plus ancien (Ctrl+Tab)
  const shownRef = useRef<string | null>(null);
  const barRef = useRef<AgentView[]>([]);       // les agents dans l'ordre de la barre (Ctrl+J)
  const toEnd = useRef(false);                  // descendre le fil après ce rendu
  const focusEnd = useRef(false);               // dictée reçue : focus, curseur à la fin
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const el = { thread: useRef<HTMLElement>(null), input: useRef<HTMLTextAreaElement>(null) };

  // La lecture à voix haute (Écouter) : seule une erreur se dit, dans la ligne d'état.
  const [player] = useState(() => createSpeechPlayer({
    api: conv, newContext: () => new AudioContext(), onChange: (p, message) => { if (p === 'error') setStatus(message || 'La lecture a échoué.'); },
  }));
  // La dictée (micro du champ, maintenu) : le texte de whisper, ajouté au champ pour être relu.
  const [micPhase, setMicPhase] = useState<Phase>('idle');
  const [dictation] = useState(() => createDictation({
    api: conv,
    openMic: (cfg) => openMic(cfg, (id, label) => conv.setDevice(id, label)),
    record,
    beep: (cfg, freq) => { if (cfg.sound !== false) beep(freq); },
    stopSpeaking: player.stop,
    setPhase: (p, message) => { setMicPhase(p); if (message || p === 'starting') setStatus(message ?? ''); },
    onText: (text) => {
      // Une autre zone de texte a le clavier (commentaire, réponse libre) : la dictée
      // s'y insère à la place de la sélection, sous sa longueur (son onChange suit) ; plus de place : rien.
      const f = dictationField(document.activeElement, el.input.current);
      const s = f && dictationText(f, text);
      if (f && (!s || document.execCommand('insertText', false, s))) return;
      focusEnd.current = true;
      setDraft((d) => ({ ...d, text: appendDictation(d.text, text) }));
    },
  }));

  const zoomRef = useRef<string | null>(null);
  const setOverlay = (o: Overlay) => { overlayRef.current = o; setOverlayState(o); };
  const setZoom = (src: string | null) => { zoomRef.current = src; setZoomState(src); };
  const live = !!data && data.live;
  // VibeCoder : le relevé de l'agent affiché, que le fil montre sa conversation en cours ou une ancienne
  // (clé `<agent>:<session>`, ouverte par l'historique : l'écran reste) ; sinon, la vue habituelle.
  const vibeShown = vibe && data && (data.key === vibe.agentId || data.key.startsWith(`${vibe.agentId}:`)) ? vibe : null;
  // En changeant d'agent, le fil et le relevé du nouveau n'arrivent pas ensemble : d'ici là, l'écran
  // garde la dernière paire cohérente (pas de page vide entre les deux : en-tête et agents restent).
  const held = useRef<{ view: VibeView; thread: Thread } | null>(null);
  if (vibeShown && data) held.current = { view: vibeShown, thread: data };
  const screen = held.current;
  // Le premier agent montré sur la branche du worktree d'un élément (son relevé, son fil déjà là) : son champ rempli, une fois ; rien ne part (I-2).
  useEffect(() => {
    const f = todoOnBranch.current;
    if (!f) return;
    // Le worktree a échoué (le relevé de la racine montre un échec postérieur au départ) : l'attente est oubliée.
    const last = vibe?.agentId === f.root ? vibe.actions.find((a) => a.id === 'new-worktree')?.direct?.last : null;
    if (last && !last.ok && last.time >= f.time) { todoOnBranch.current = null; return; }
    if (!vibeShown || vibeShown.todo?.root !== f.root || vibeShown.repo?.branch !== f.branch || shownRef.current !== vibeShown.agentId) return;
    todoOnBranch.current = null;
    focusEnd.current = true;
    setDraft((d) => ({ ...d, text: f.text }));
  });
  // La carte tenue ne vaut que tant que l'élément de son rang a le même texte au relevé (la liste a pu bouger) : sinon oubliée.
  const hold = todoHold && todoHeld(screen?.view.todo, todoHold) ? todoHold : null;
  useEffect(() => { if (todoHold && !hold) setTodoHold(null); });
  const archived = <ArchivedBar data={data} onCurrent={() => conv.current()} onResume={() => conv.resume()} />;

  // Des File en pièces jointes (pour la conversation comme pour chaque champ de VibeCoder) : une image
  // collée n'a pas de chemin et part en image ; un autre fichier sans chemin ne peut pas être joint.
  async function piecesOf(files: File[]): Promise<Piece[]> {
    setStatus('');
    const added: Piece[] = [];
    for (const file of files) {
      if (IMAGE_TYPES.includes(file.type)) {
        const { type, data } = await imagePng(file);   // redessinée par le navigateur : le principal la lira
        added.push({ kind: 'image', name: file.name || 'image collée', type, data, url: URL.createObjectURL(file) });
        continue;
      }
      const path = conv.pathFor(file);
      if (!path) setStatus(`${file.name || 'Fichier'} : impossible à joindre ici, déposez-le depuis le gestionnaire de fichiers.`);
      else added.push({ kind: 'file', name: file.name, path });
    }
    return added;
  }

  async function addFiles(files: File[]) {
    if (!current.current?.live) return; // ancienne conversation : rien à envoyer
    const added = await piecesOf(files);
    setDraft((d) => ({ ...d, pieces: withPieces(d.pieces, added) }));
  }

  // Les écoutes du pont : posées pendant le premier rendu (synchrone, cf.
  // main.tsx), avant de dire au principal que la page est prête.
  useLayoutEffect(() => {
    conv.onThread((d) => {
      const thread = el.thread.current;   // null tant que le relevé de l'agent n'est pas là
      const before = current.current;
      const atEnd = !!thread && thread.scrollHeight - thread.scrollTop - thread.clientHeight < AT_END_PX;
      const switched = d.key !== (before && before.key);
      if (switched) {
        const from = before && before.key;
        const fill = todoFill.current?.agent === d.key ? todoFill.current : null;
        todoFill.current = null;
        setDraft((cur) => { const next = drafts.switchTo(from, cur, d.key); return fill ? { ...next, text: fill.text } : next; });
        if (fill) focusEnd.current = true;
        setStatus('');
        setOverlay('none');
        setHistoryOpen(false);
      }
      guard.show(d.permission ? d.permission.key : null);
      toEnd.current = followsEnd(before, d, { atEnd, working: showsWorking(d) });
      current.current = d;
      setData(d);
    });
    conv.onNotice((n) => {
      clearTimeout(noticeTimer.current);
      setNotice(n);
      if (n && n.kind === 'status') noticeTimer.current = setTimeout(() => setNotice(null), STATUS_MS);
    });
    conv.onFocusInput(() => el.input.current?.focus());
    conv.onVibe(setVibe);
    conv.onVibeCode(setVibeCode);
    conv.onAgents((s) => {
      if (s.shown !== shownRef.current) setTodoHold((h) => (h && h.agent === s.shown ? h : null));   // l'affiché change : la carte oubliée
      shownRef.current = s.shown;
      if (s.shown) recents.current = recent(recents.current, s.shown);
      recents.current = recents.current.filter((id) => s.agents.some((a) => a.id === id));
      setAgents(s);
      if (s.showPrs) setCenter('prs');
      barRef.current = s.agents;
      // Un agent vient de passer en attente, avec sa notification : le principal demande le bip (réglage Bip).
      if (s.beep) conv.getConfig().then((cfg) => { if (cfg.sound !== false) beep(REPLY_FREQ); });
    });
    conv.onAttached((what) => {
      const into = attachTo.current;
      attachTo.current = null;
      if (into) return into(what);
      setDraft((d) => ({ ...d, pieces: withAttached(d.pieces, what) }));
      el.input.current?.focus();
    });

    // Tout le panneau accepte le dépôt (le champ s'allume). Sans preventDefault,
    // un fichier lâché remplacerait la page ; du texte lâché dans le champ s'y insère.
    let depth = 0;
    const drag = (on: boolean) => setDragging(on && !!current.current?.live);
    document.addEventListener('dragenter', () => { depth += 1; drag(true); });
    document.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) drag(false); });
    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('drop', (e) => {
      depth = 0;
      drag(false);
      const files = [...(e.dataTransfer?.files || [])];
      if (files.length || e.target !== el.input.current) e.preventDefault();
      // L'arborescence des artefacts prend son dépôt elle-même (act.drop) : ne pas le joindre aussi à la conversation.
      // Un glisser interne n'a aucun File : rien à joindre.
      const own = e.target instanceof Element && !!e.target.closest('[data-own-drop]');
      if (files.length && !own) addFiles(files);
    });
    document.addEventListener('keydown', (e) => {
      const short = shortcut({ key: e.key, ctrl: e.ctrlKey, shift: e.shiftKey });
      if (short) {
        e.preventDefault();
        if (short === 'palette') setPalette('all');
        else if (short === 'last') { const id = lastShown(recents.current, shownRef.current); if (id) conv.showAgent(id); }
        else if (short === 'new-agent') conv.addAgent();
        else if (short === 'next-waiting') { const id = nextWaiting(barRef.current, shownRef.current); if (id) conv.showAgent(id); }
        else setBranchesAsk((n) => n + 1);
        return;
      }
      if (e.key !== 'Escape') return;
      if (zoomRef.current) setZoom(null);
      else if (overlayRef.current !== 'none') setOverlay('none');
      else if (!e.defaultPrevented) setCenter(null);   // un menu du champ qui a pris Échap l'a empêché
    });
    conv.ready();
  }, []);

  useLayoutEffect(() => {
    if (!data) return;
    document.title = `${titleOf(data)} — ${data.name}`;
    if (toEnd.current && el.thread.current) { el.thread.current.scrollTop = el.thread.current.scrollHeight; toEnd.current = false; }
  }, [data]);

  useLayoutEffect(() => {
    if (!focusEnd.current) return;
    focusEnd.current = false;
    const input = el.input.current;
    if (!input) return;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }, [draft]);

  // VibeCoder monté : le fil, monté avec lui, repart du bas.
  const vibeOn = !!vibeShown;
  useLayoutEffect(() => { if (el.thread.current) el.thread.current.scrollTop = el.thread.current.scrollHeight; }, [vibeOn]);

  // 🕘 dans la colonne de VibeCoder : la liste des conversations du dossier à la place du fil.
  async function toggleHistory() {
    if (historyOpen) { setHistoryOpen(false); return; }
    setHistoryOpen(true);
    setSessions(null);
    setSessions(await conv.history());
  }

  // Un mouvement de la palette (elle est fermée ici) : jamais de texte libre, des ids d'action et leurs arguments.
  function paletteMove(m: PaletteMove) {
    setPalette(null);
    if ('show' in m) conv.showAgent(m.show);
    else if ('run' in m) vibeRun(m.run, m.args);
    else if ('open' in m) setBranchesAsk((n) => n + 1);
    else conv.addAgent();
  }

  async function showContext() {
    setOverlay('context');
    setProbe(null);
    const res = await conv.probe();
    if (overlayRef.current !== 'context') return;
    if (res.commands && current.current?.dir) commands.set(current.current.dir, res.commands);
    setProbe(res);
  }

  async function send() {
    const d = current.current;
    const text = draft.text.trim();
    if ((!text && !draft.pieces.length) || sending || !d || isBusy(d.status)) return;
    setSending(true);
    let res = null;
    try { res = await conv.send(toDraft(text, draft.pieces)); } catch { res = null; }
    setSending(false);
    if (res && res.ok) {
      revoke(draft.pieces);
      setDraft(EMPTY);
      forgetTodo();
      drafts.drop(current.current && current.current.key);
      setStatus('');
      if (el.thread.current) el.thread.current.scrollTop = el.thread.current.scrollHeight;
    } else {
      setStatus((res && res.error) || 'L\'envoi a échoué.');
    }
  }

  // VibeCoder : une action du relevé. 'prefill' : préparée dans le champ ;
  // 'send' : envoyée, avec le texte que la vue donne (args.text : une remarque). Sans lui, un message de
  // la conversation dont le gabarit prend un texte (Demander sans modifier, Où j'en suis ?, Proposer les
  // commandes) emporte celui du champ de la conversation ; une action qui exige une demande (takesConversation :
  // Rédiger la note, Nouvelle demande) y prend aussi les pièces jointes (exigé et vide : on le demande ;
  // envoyé : le champ et ses pièces sont vidés). Poser la forme, Écrire les invariants (une étape) : sans texte.
  // true : partie.
  async function vibeRun(id: string, args: VibeArgs = {}): Promise<boolean> {
    const a = vibe?.actions.find((x) => x.id === id);
    if (!vibe || !a || sending) return false;
    if (a.kind === 'prefill') { vibePrefill(id, ''); return false; }
    const request = args.text === undefined && takesConversation(a);
    const field = args.text === undefined && (request || (a.usesText && !a.step)) ? draft.text.trim() : '';
    if (a.needs === 'text' && !field && !args.text?.trim()) {
      setStatus(vibeStrings(vibe.lang).needText);
      if (args.text === undefined) el.input.current?.focus();
      return false;
    }
    const pieces = request ? piecesArg(draft.pieces) : undefined;
    setStatus('');
    setSending(true);
    let res: SendResult | null = null;
    // Le rang d'À faire dont ce champ est rempli part avec la demande, une fois (le principal le vérifie, Rédiger la note hors base comprise).
    // Sans lien si le texte de cet élément a changé au relevé depuis le clic (todoHeld : une sous-tâche libérée, ajoutée ou retirée).
    const kept = todoRank.current;
    const todo = field && (id === 'new-request' || id === 'note') && kept?.agent === shownRef.current && todoHeld(screen?.view.todo, kept) ? kept.rank : undefined;
    try { res = await conv.vibeRun(id, field ? { ...args, text: field, ...(pieces ? { pieces } : {}), ...(todo !== undefined ? { todo } : {}) } : args); } catch { res = null; }
    setSending(false);
    if (res && res.ok) {
      // Nouveau worktree d'un élément parti : son nom et son texte (pris au clic, dans le relevé) attendent l'agent de cette branche.
      if (id === 'new-worktree' && todoHold && args.todo === todoHold.rank && args.branch) todoOnBranch.current = { branch: args.branch, text: todoHold.text, root: todoHold.agent, time: Date.now() };
      if (field) { setDraft((d) => ({ ...d, text: '', ...(request ? { pieces: [] } : {}) })); forgetTodo(); }
      if (request) revoke(draft.pieces);
      if (el.thread.current) el.thread.current.scrollTop = el.thread.current.scrollHeight;
      return true;
    }
    setStatus((res && res.error) || vibeStrings(vibe.lang).sendFailed);
    return false;
  }

  // Une action 'prefill' : son texte, ce qu'on cite à la place de {{quote}},
  // ajouté au champ (withPrefill ; block : un bloc de code, en entier), à compléter puis envoyer.
  function vibePrefill(id: string, quote: string, block = false) {
    const a = vibe?.actions.find((x) => x.id === id && x.kind === 'prefill');
    if (!a) return;
    focusEnd.current = true;
    setStatus('');
    setDraft((d) => ({ ...d, text: withPrefill(d.text, a.text || '', quote, block) }));
  }

  // Voir le code : enregistrer le fichier suivi ; refusé, le motif comme une action qui n'est pas partie.
  async function vibeSave(id: string, text: string) {
    let res: SendResult | null = null;
    try { res = await conv.vibeSave(id, text); } catch { res = null; }
    if (!res?.ok) setStatus((res && res.error) || vibeStrings(vibe?.lang ?? 'fr').sendFailed);
    return !!res?.ok;
  }

  // Artefacts : des fichiers déposés dans l'arborescence, copiés dans le dossier visé (son id, sinon la racine) ;
  // refusé, le motif comme vibeSave.
  async function vibeDrop(files: File[], folder?: string) {
    let res: SendResult | null = null;
    try { res = await conv.vibeDrop(files, folder); } catch { res = null; }
    if (!res?.ok) setStatus((res && res.error) || vibeStrings(vibe?.lang ?? 'fr').sendFailed);
  }

  const vibeAct: VibeActs = {
    run: vibeRun, prefill: vibePrefill, set: conv.vibeSet, mark: conv.vibeMark, draft: conv.vibeDraft, open: conv.vibeOpen,
    follow: (id) => { setVibeCode(null); conv.vibeFollow(id); }, save: vibeSave, drop: vibeDrop,
    openLink: conv.openLink, refresh: conv.vibeRefresh, pieces: piecesOf,
    attach: (into) => { attachTo.current = into; conv.attach(); }, process: conv.vibeProcess, runOp: conv.vibeRunOp,
  };

  const act: ThreadActions = {
    openLink: conv.openLink,
    showFile: conv.showFile,
    listen: player.play,
    zoom: setZoom,
    answer: (decision, key) => guard.answer(key, decision, conv.answer),
  };

  // ⚙ Réglages : la page, relue ; un réglage ou une commande la remplace par la page rendue.
  const openSettings = async () => setSettings({ view: await conv.settings(null), mics: await listInputs() });
  const changeSettings = async (op: SettingsOp | null) => { const view = await conv.settings(op); setSettings((s) => s && { ...s, view }); };

  const toggleContext = () => { if (overlay === 'context') setOverlay('none'); else showContext(); };
  const toggleTasks = () => setTasksOpen((o) => !o);
  // Le champ de l'agent affiché est vidé ou envoyé : le rang d'À faire qu'il portait est oublié.
  function forgetTodo() { if (todoRank.current?.agent === shownRef.current) todoRank.current = null; }
  // Un clic sur un élément d'À faire : l'agent sur la base, montré au besoin ; son champ rempli (à relire, rien ne part),
  // le rang retenu pour la demande qui en partira. La vue se ferme, comme Mes PR.
  const pickTodo = (rank: number) => {
    const go = todoPick(screen?.view.todo, rank, shownRef.current);
    const agent = go && (go.show ?? shownRef.current);
    if (!go || !agent) return;
    setCenter(null);
    if (go.branch) {   // aucun agent du projet sur la base : la racine montrée, sa carte Créer tenue ici, rien d'envoyé
      setTodoHold({ agent, branch: go.branch, rank, text: go.text });
      if (go.show) conv.showAgent(go.show);
      return;
    }
    setTodoHold(null);
    todoRank.current = { agent, rank, text: go.text };
    if (go.show) { todoFill.current = { agent, text: go.text }; conv.showAgent(go.show); return; }
    focusEnd.current = true;
    setDraft((d) => ({ ...d, text: go.text }));
  };
  // Un clic sur une PR : l'agent sur sa branche, montré (la vue se ferme, l'écran change) ; sinon sa page sur GitHub (la vue reste).
  const pickPr = (pr: MyPr) => {
    const go = prPick(pr);
    if (!go) return;
    if ('show' in go) { setCenter(null); conv.showAgent(go.show); } else conv.openLink(go.open);
  };

  // Le message de l'appli, le fil (et ses volets), le champ : la colonne de la conversation de VibeCoder.
  const noticeBar = <NoticeBar notice={notice} onClose={() => setNotice(null)} />;
  const body = (
    <div id="body">
      <main id="thread" className="scroll" ref={el.thread}>
        {data ? <ThreadContent key={data.key} data={data} act={act} /> : null}
      </main>
      <ContextDetail open={overlay === 'context'} probe={probe}
        canCompact={live && !isBusy(data!.status)}
        onCompact={async () => {
          const sent = await conv.send({ text: '/compact', images: [], files: [], selection: '' });
          if (sent && sent.ok) setOverlay('none');
          return sent;
        }} />
    </div>
  );
  const composer = (
    <Composer draft={draft} live={live} name={data?.name || ''} busy={!!data && isBusy(data.status)} sending={sending}
      setText={(text) => { if (!text.trim()) forgetTodo(); setDraft((d) => ({ ...d, text })); }}
      removePiece={(p) => { revoke([p]); setDraft((d) => ({ ...d, pieces: d.pieces.filter((x) => x !== p) })); }}
      artifacts={vibeShown?.artifacts} artifactsDir={vibeShown?.artifactsDir}
      status={status} setStatus={setStatus} dir={data?.dir || ''} commands={commands} probe={conv.probe}
      onSend={send} onAttach={() => { attachTo.current = null; conv.attach(); }} onFiles={addFiles} input={el.input} />
  );

  const noAgent = !!agents && !agents.agents.length;
  const tr = vibeStrings(vibe?.lang ?? 'fr');
  return (
    <div id="app"
      className={dragging ? 'dragging' : undefined} style={data ? { '--accent': data.color } as CSSProperties : undefined}>
      {noAgent ? <>{noticeBar}<NoAgent t={tr} onAdd={conv.addAgent} /></> : null}
      <div style={{ display: noAgent ? 'none' : 'contents' }}>
      {screen ? (
        <Mic.Provider value={{ phase: micPhase, down: dictation.start, up: dictation.stop }}>
        <Zoom.Provider value={setZoom}>
        <VibeCoder key={screen.view.agentId} view={screen.view} thread={screen.thread} act={vibeAct} tasksOpen={tasksOpen} code={vibeCode}
          tasks={<TasksPane tasks={screen.thread.tasks ?? []} onOpenLink={conv.openLink} onShowFile={conv.showFile} />}
          contextOpen={overlay === 'context'} onGauge={toggleContext} onTasks={toggleTasks}
          onSearch={() => setPalette('all')}
          onSettings={openSettings} branchesAsk={branchesAsk} onCenterClose={() => setCenter(null)}
          prs={center === 'prs' ? <MyPrsView prs={agents?.prs ?? []} t={tr} onPick={pickPr} /> : undefined}
          todo={center === 'todo' && screen.view.todo ? <TodoView todo={screen.view.todo} t={tr} onPick={pickTodo} onOpen={() => conv.vibeOpen('todo')} /> : undefined}
          others={agents ? <AgentNotices agents={agents.agents} shown={agents.shown} t={tr}
            onShow={conv.showAgent} onOpen={() => setPalette('agents')} onMenu={conv.agentMenu} onAdd={conv.addAgent}
            prs={agents.prs} prsOpen={center === 'prs'} onPrs={() => setCenter((c) => c === 'prs' ? null : 'prs')}
            todo={screen.view.todo?.items.length} todoOpen={center === 'todo'}
            onTodo={screen.view.todo ? () => setCenter((c) => c === 'todo' ? null : 'todo') : undefined} /> : undefined}
          historyOpen={historyOpen} onHistory={toggleHistory}
          history={<HistoryList open inline sessions={sessions} onOpen={(id) => { setHistoryOpen(false); conv.open(id); }} />}
          side={vibeSide} onSide={setVibeSide} kept={kept}>
          {noticeBar}
          {archived}
          {body}
          <SkillsBar view={screen.view} busy={isBusy(screen.thread.status)} held={hold?.agent === screen.view.agentId ? hold : null} onRun={vibeRun} onCancel={() => setTodoHold(null)} />
          {composer}
        </VibeCoder>
        </Zoom.Provider>
        </Mic.Provider>
      ) : noticeBar /* avant le relevé : le message de l'appli seul */}
      </div>
      {settings ? <SettingsPage view={settings.view} mics={settings.mics} t={tr} onClose={() => setSettings(null)}
        onSet={(set, value) => changeSettings({ set, value })} onRun={(run) => changeSettings({ run })}
        onMic={async (id, label) => { conv.setDevice(id, label); await changeSettings(null); }} /> : null}
      {palette ? <Palette agents={agents?.agents ?? []} view={vibe} scope={palette} t={tr} onPick={paletteMove} onClose={() => setPalette(null)} /> : null}
      <Lightbox src={zoom} onClose={() => setZoom(null)} />
    </div>
  );
}
