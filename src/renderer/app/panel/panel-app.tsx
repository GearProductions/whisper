/** panel-app — la page : les espaces à gauche, l'écran VibeCoder de l'agent affiché (son relevé et sa
 *  conversation, montrés ensemble : la dernière paire cohérente reste à l'écran
 *  pendant un changement d'agent), ou l'accueil sans agent ; par-dessus, la
 *  palette, les réglages, une image en grand.
 *  Seul fichier qui connaît le pont (window.conv) : il pose ses écoutes, relie
 *  les gestes, et tient ce qui doit survivre à l'écran : le brouillon de chaque
 *  conversation, la saisie de chaque agent (createKept), l'artefact suivi.
 *  Écrire dans le champ (commande d'un skill, citation, proposition d'un
 *  panneau) n'envoie jamais rien : le texte s'y ajoute, le champ s'affiche et
 *  prend le clavier (compose). La dictée va à la zone de texte qui a le clavier,
 *  sinon au champ. Un fichier déposé rejoint le champ, sauf sous une zone qui le
 *  prend elle-même (`[data-own-drop]`) ; un glisser interne ne joint rien.
 *  Ne connaît pas : le principal autrement que par le pont. Utilisé par : main.tsx. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  appendDictation, asideOf, createDrafts, createPermissionGuard, EMPTY, followsEnd, IMAGE_TYPES, isBusy, keepMessages, revoke, titleOf, toDraft,
  withAttached, withFile, withPieces, type Draft, type Piece,
} from 'core/conversation';
import { createDictation, type Phase } from 'core/dictation';
import { withProposal } from 'core/panels';
import { createSpeechPlayer } from 'core/speech';
import { lastShown, nextWaiting, recent, shortcut, type PaletteMove, type Scope } from 'core/switcher';
import { createKept, t as strings, withQuote, withSkill, type Skill } from 'core/vibecoder';
import { placeOf, type GuideStep } from 'shared/guide';
import type {
  AgentsState, Command, ConvApi, Message, MicDevice, Notice, ProbeResult, SendResult, Session, SettingsOp, SettingsView, Thread, VibeCode, VibeView,
} from 'technicals/bridge';
import { beep, listInputs, openMic, record } from 'technicals/audio';
import { dictationField, dictationText, imagePng } from 'technicals/dom';
import {
  ArchivedBar, AsideCards, ColdBar, Composer, ContextDetail, HistoryList, Lightbox, NoticeBar, TasksPane, ThreadContent, type Aside, type Speaking, type ThreadActions,
} from './components';
import { FullText, Guide, Mic, NoAgent, Palette, Passages, SettingsPage, SkillChips, Spaces, VibeCoder, Zoom, type Reveal, type Shown, type VibeActs } from './vibecoder';

const REPLY_FREQ = 660;   // le bip d'un agent qui passe en attente
const STATUS_MS = 10000;  // un message de l'appli (téléchargement…) s'efface seul
const AT_END_PX = 40;
// Les questions à part d'une conversation : une autre session du même agent n'est plus la même.
const asidesKey = (d: Thread | null) => d && `${d.key}|${d.session ?? ''}`;

export function PanelApp({ conv }: { conv: ConvApi }) {
  const [data, setData] = useState<Thread | null>(null);
  const [vibe, setVibe] = useState<VibeView | null>(null);
  const [agents, setAgents] = useState<AgentsState | null>(null);   // null jusqu'au premier relevé
  const [code, setCode] = useState<VibeCode | null>(null);          // le texte de l'artefact suivi
  const [notice, setNotice] = useState<Notice | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [status, setStatus] = useState('');
  const [sending, setSending] = useState(false);
  const [asides, setAsides] = useState<Record<string, Aside[]>>({});   // les questions à part, par conversation : la page seule les garde
  const [dragging, setDragging] = useState(false);
  const [convOpen, setConvOpen] = useState(true);
  const [spacesOpen, setSpacesOpen] = useState(() => (localStorage.getItem('spaces') ?? (window.innerWidth < 900 ? 'folded' : 'open')) === 'open');
  useEffect(() => { localStorage.setItem('spaces', spacesOpen ? 'open' : 'folded'); }, [spacesOpen]);
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  const [palette, setPalette] = useState<Scope | null>(null);       // ouverte : sa portée
  const [guide, setGuide] = useState<{ id: number; steps: GuideStep[] } | null>(null);   // ce que l'agent montre du doigt
  const [passage, setPassage] = useState<Shown | null>(null);       // le passage montré dans la note
  const [settings, setSettings] = useState<{ view: SettingsView; mics: MicDevice[] } | null>(null);

  const [drafts] = useState(createDrafts);
  const [kept] = useState(createKept);
  const [guard] = useState(() => createPermissionGuard());
  const [commands] = useState(() => new Map<string, Command[]>());
  const reveal = useRef<Reveal | null>(null);   // montrer un bloc : donné par l'écran affiché
  const followed = useRef<string | null>(null);
  const shown = useRef<{ thread: Thread | null; agents: AgentsState | null; recents: string[] }>({ thread: null, agents: null, recents: [] });   // pour les écoutes
  const toEnd = useRef<ReturnType<typeof followsEnd>>(null);   // descendre le fil après ce rendu
  const focusEnd = useRef(false);               // après ce rendu, le clavier au champ, curseur à la fin
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const thread = useRef<HTMLElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const lang = vibe?.lang ?? agents?.lang ?? 'fr';
  const t = strings(lang);
  const words = useRef(t);   // pour ce qui est créé une fois (dictée, lecture)
  words.current = t;

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  // La lecture à voix haute (Écouter) : le message lu et sa phrase, dans leur conversation (key) ; une erreur, dans la ligne d'état.
  const [speaking, setSpeaking] = useState<(Speaking & { key: string }) | null>(null);
  const [player] = useState(() => createSpeechPlayer({
    api: conv, newContext: () => new AudioContext(),
    onChange: (p, message) => {
      if (p === 'idle' || p === 'error') setSpeaking(null);
      if (p === 'error') setStatus(message || words.current.thread.listenFailed);
    },
    onPart: (part) => setSpeaking((s) => s && { ...s, part }),
  }));
  const [micPhase, setMicPhase] = useState<Phase>('idle');
  const [dictation] = useState(() => createDictation({
    api: conv,
    openMic: (cfg) => openMic(cfg, (id, label) => conv.setDevice(id, label)),
    record,
    beep: (cfg, freq) => { if (cfg.sound !== false) beep(freq); },
    stopSpeaking: player.stop,
    setPhase: (p, trouble) => {
      setMicPhase(p);
      if (trouble) setStatus(typeof trouble === 'string' ? words.current.dictation[trouble] : trouble.error);
      else if (p === 'starting') setStatus('');
    },
    onText: (text) => {
      // Une autre zone de texte a le clavier : la dictée s'y insère, sous sa longueur (son onChange suit) ; plus de place : rien.
      const f = dictationField(document.activeElement, input.current);
      const s = f && dictationText(f, text);
      if (f && (!s || document.execCommand('insertText', false, s))) return;
      focusEnd.current = true;
      setDraft((d) => ({ ...d, text: appendDictation(d.text, text) }));
    },
  }));

  // Le fil et le relevé d'un agent n'arrivent pas ensemble : d'ici là, la dernière paire cohérente. Une ancienne
  // conversation a la clé `<agent>:<session>`.
  const held = useRef<{ view: VibeView; thread: Thread } | null>(null);
  const paired = !!vibe && !!data && (data.key === vibe.agentId || data.key.startsWith(`${vibe.agentId}:`));
  if (paired) held.current = { view: vibe, thread: data };
  const screen = held.current;

  // La note et les questions en cours se répondent : un passage montré, jusqu'à la demande ou l'agent d'après.
  const asked = screen?.thread.permission;
  useEffect(() => { if (!guide) setPassage(null); }, [asked?.key, screen?.view.agentId]);
  const noteText = screen?.view.note?.text ?? null;
  const passages = useMemo(() => ({
    note: noteText, shown: passage, questions: asked?.questions?.map((q) => q.question) ?? [],
    show: (quote: string) => { setGuide(null); setPassage({ quote }); reveal.current?.('note'); },
    toQuestion: (n: number) => {
      setHistoryOpen(false);
      reveal.current?.('conversation');
      setTimeout(() => document.querySelectorAll('.vc-q')[n - 1]?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 50);   // l'onglet, le temps de s'ouvrir
    },
  }), [noteText, passage, asked?.key, screen?.view.agentId]);

  // Des File en pièces jointes : une image part redessinée ; un autre fichier sans chemin (collé) ne peut pas être joint.
  async function addFiles(files: File[]) {
    if (!shown.current.thread?.live) return;
    setStatus('');
    const added: Piece[] = [];
    for (const file of files) {
      if (IMAGE_TYPES.includes(file.type)) {
        added.push({ kind: 'image', name: file.name || words.current.field.pastedImage, ...await imagePng(file), url: URL.createObjectURL(file) });
        continue;
      }
      const path = conv.pathFor(file);
      if (path) added.push({ kind: 'file', name: file.name, path });
      else setStatus(words.current.field.noPath(file.name || words.current.field.file));
    }
    setDraft((d) => ({ ...d, pieces: withPieces(d.pieces, added) }));
  }

  // Le bas du fil est à l'écran.
  const atEnd = () => { const box = thread.current; return !!box && box.scrollHeight - box.scrollTop - box.clientHeight < AT_END_PX; };

  // Le bas du fil ; des questions ou un plan qui arrivent ('open') se lisent depuis leur début.
  function scrollToEnd(how: 'open' | 'stay' = 'open') {
    const box = thread.current;
    if (!box) return;
    box.scrollTop = box.scrollHeight;
    const card = how === 'open' ? box.querySelector('.vc-questions') : null;
    if (card) box.scrollTop += card.getBoundingClientRect().top - box.getBoundingClientRect().top - 8;
  }

  // Le fil monté (écran neuf, onglet rouvert) part du bas, et y reste quand sa hauteur change.
  const mountThread = useCallback((box: HTMLElement) => {
    thread.current = box;
    scrollToEnd();
    void document.fonts?.ready.then(() => scrollToEnd());   // la police arrivée, les lignes changent de hauteur
    let height = box.clientHeight;
    const sizes = new ResizeObserver(() => {
      if (box.scrollHeight - box.scrollTop - height < AT_END_PX) scrollToEnd('stay');
      height = box.clientHeight;
    });
    sizes.observe(box);
    return () => { sizes.disconnect(); thread.current = null; };
  }, []);

  // Les écoutes du pont : posées pendant le premier rendu (synchrone, cf. main.tsx), avant de dire que la page est prête.
  useLayoutEffect(() => {
    conv.onThread((sent) => {
      const before = shown.current.thread;
      const d = before?.key === sent.key ? { ...sent, messages: keepMessages(before.messages, sent.messages) } : sent;
      if (d.key !== before?.key) {
        setDraft((cur) => drafts.switchTo(before?.key ?? null, cur, d.key));
        setStatus('');
        setContextOpen(false);
        setHistoryOpen(false);
      }
      guard.show(d.permission ? d.permission.key : null);
      toEnd.current = followsEnd(before, d, atEnd());
      shown.current.thread = d;
      setData(d);
    });
    conv.onNotice((n) => {
      clearTimeout(noticeTimer.current);
      setNotice(n);
      if (n && n.kind === 'status') noticeTimer.current = setTimeout(() => setNotice(null), STATUS_MS);
    });
    conv.onFocusInput(() => input.current?.focus());
    conv.onVibe(setVibe);
    conv.onVibeCode((c) => { if (c && c.id === followed.current) setCode(c); });
    conv.onAgents((s) => {
      const known = shown.current.recents.filter((id) => s.agents.some((a) => a.id === id));
      if (s.shown !== shown.current.agents?.shown) setGuide(null);
      shown.current.recents = s.shown ? recent(known, s.shown) : known;
      shown.current.agents = s;
      setAgents(s);
      if (s.beep) conv.getConfig().then((cfg) => { if (cfg.sound !== false) beep(REPLY_FREQ); });
    });
    conv.onGuide((steps) => setGuide({ id: performance.now(), steps }));
    conv.onAttached((what) => {
      focusEnd.current = true;
      setDraft((d) => ({ ...d, pieces: withAttached(d.pieces, what) }));
    });

    // Toute la page accepte le dépôt (le champ s'allume). Sans preventDefault, un fichier lâché remplacerait la page ;
    // du texte lâché dans le champ s'y insère.
    let depth = 0;
    const drag = (on: boolean) => setDragging(on && !!shown.current.thread?.live);
    document.addEventListener('dragenter', () => { depth += 1; drag(true); });
    document.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) drag(false); });
    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('drop', (e) => {
      depth = 0;
      drag(false);
      const files = [...(e.dataTransfer?.files || [])];
      if (files.length || e.target !== input.current) e.preventDefault();
      const own = e.target instanceof Element && !!e.target.closest('[data-own-drop]');
      if (files.length && !own) addFiles(files);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { setZoom(null); setContextOpen(false); return; }
      const short = shortcut({ key: e.key, ctrl: e.ctrlKey, shift: e.shiftKey });
      if (!short) return;
      e.preventDefault();
      const { agents: now, recents } = shown.current;
      const show = (id: string | null) => { if (id) conv.showAgent(id); };
      if (short === 'palette') setPalette('all');
      else if (short === 'last') show(lastShown(recents, now?.shown ?? null));
      else if (short === 'next-waiting') show(nextWaiting(now?.agents ?? [], now?.shown ?? null));
      else if (short === 'new-agent') conv.addAgent();
      else if (short === 'spaces') setSpacesOpen((open) => !open);
      else reveal.current?.('branches');
    });
    conv.ready();
  }, []);

  useLayoutEffect(() => {
    if (!data) return;
    document.title = `${titleOf(data, t)} — ${data.name}`;
    if (toEnd.current) scrollToEnd(toEnd.current);
    toEnd.current = null;
  }, [data, asides, t]);

  useLayoutEffect(() => {
    if (!focusEnd.current) return;
    focusEnd.current = false;
    input.current?.focus();
    input.current?.setSelectionRange(input.current.value.length, input.current.value.length);
  }, [draft]);

  // Écrire dans le champ, sans rien envoyer : la conversation s'affiche, le champ prend le clavier.
  function compose(next: (text: string) => string) {
    reveal.current?.('conversation');
    setHistoryOpen(false);
    setStatus('');
    focusEnd.current = true;
    setDraft((d) => ({ ...d, text: next(d.text) }));
  }
  const skill = (id: Skill) => compose((text) => withSkill(text, id));

  // Une demande au principal : refusée ou en échec, son motif sous le champ. true : faite.
  async function ask(request: Promise<SendResult>): Promise<boolean> {
    const res = await request.catch(() => null);
    if (!res?.ok) setStatus(res?.error || t.sendFailed);
    return !!res?.ok;
  }

  // Une commande de Claude Code, sans passer par le champ.
  const command = (text: string) => conv.send({ text, images: [], files: [], selection: '' });

  async function send() {
    const d = shown.current.thread;
    const text = draft.text.trim();
    if (asideOf(text) !== null) { void askAside(text); return; }
    if ((!text && !draft.pieces.length) || sending || !d) return;
    setSending(true);
    const sent = await ask(conv.send(toDraft(text, draft.pieces)));
    setSending(false);
    if (!sent) return;
    revoke(draft.pieces);
    setDraft(EMPTY);
    drafts.drop(d.key);
    setStatus('');
    scrollToEnd();
  }

  // Une question à part : le texte quitte le champ, la réponse arrive au bas du fil ; les pièces jointes restent.
  async function askAside(text: string) {
    const question = asideOf(text) ?? text;
    const key = asidesKey(shown.current.thread);
    if (!question || !key) return;
    const id = performance.now();
    setAsides((all) => ({ ...all, [key]: [...(all[key] ?? []), { id, question }] }));
    toEnd.current = 'open';
    setDraft((d) => ({ ...d, text: '' }));
    const res = await conv.aside(question).catch(() => null);
    if (asidesKey(shown.current.thread) === key && atEnd()) toEnd.current = 'stay';   // qui relit plus haut, ou un autre agent, n'est pas dérangé
    setAsides((all) => ({ ...all, [key]: (all[key] ?? []).map((a) => (a.id !== id ? a
      : res?.ok ? { id, question, answer: res.answer } : { id, question, error: res?.error ?? t.sendFailed })) }));
  }

  // Un message pas encore lu, remis dans le champ ; ses images ne reviennent pas (la page n'en a que l'aperçu).
  async function takeBack(m: Message) {
    const key = shown.current.thread?.key;
    if (!key || !m.id || !(await ask(conv.withdraw(m.id)))) return;
    const back = (d: Draft): Draft => ({ text: [m.text, d.text].filter(Boolean).join('\n'), pieces: (m.files ?? []).reduce((all, f) => withFile(all, f), d.pieces) });
    if (shown.current.thread?.key !== key) { drafts.change(key, back); return; }   // on a changé d'agent entre-temps
    compose((text) => text);
    setDraft(back);
    if (m.images?.length) setStatus(t.takeBackImages);
  }

  const follow = (id: string | null) => { followed.current = id; setCode(null); conv.vibeFollow(id); };
  const act: VibeActs = {
    // Un échec se lit sous le bouton de l'opération, au relevé ; sous le champ, seulement ce qui n'a pas pu partir.
    run: async (op, args = {}) => {
      const res = await conv.vibeRun(op, args).catch(() => null);
      if (!res || res.error) setStatus(res?.error || t.sendFailed);
      return !!res?.ok;
    },
    set: conv.vibeSet, open: conv.vibeOpen, openLink: conv.openLink, process: conv.vibeProcess,
    follow,
    // Le principal n'enregistre que le fichier suivi : la note, le temps de l'écrire, puis de nouveau l'artefact.
    saveNote: async (text) => {
      conv.vibeFollow('n');
      const saved = await ask(conv.vibeSave('n', text));
      conv.vibeFollow(followed.current);
      return saved;
    },
    drop: (files, folder) => { ask(conv.vibeDrop(files, folder)); },
    skill,
    quote: (text) => compose((field) => withQuote(field, text, t.aboutQuote)),
    propose: (text) => compose((field) => withProposal(field, text)),
    panelRead: conv.panelRead, panelSave: conv.panelSave, panelError: conv.panelError,
  };
  const heard = speaking?.key === data?.key ? speaking : null;
  function listen(index: number) {
    if (heard?.index === index) { player.stop(); return; }
    player.play(index);
    setSpeaking({ key: data!.key, index, part: -1 });
  }
  // Gardé d'un rendu à l'autre (le fil ne se redessine pas à chaque frappe) : seul listen lit l'état du moment.
  const listenNow = useRef(listen);
  listenNow.current = listen;
  const takeBackNow = useRef(takeBack);
  takeBackNow.current = takeBack;
  const [threadAct] = useState<ThreadActions>(() => ({
    openLink: conv.openLink, showFile: conv.showFile, listen: (index) => listenNow.current(index), zoom: setZoom,
    takeBack: (m) => { void takeBackNow.current(m); },
    answer: (decision, key, answers) => guard.answer(key, decision, (d, k) => (answers ? conv.answer(d, k, answers) : conv.answer(d, k))),
  }));

  async function toggleHistory() {
    setHistoryOpen(!historyOpen);
    if (historyOpen) return;
    setSessions(null);
    setSessions(await conv.history());
  }

  async function toggleContext() {
    setContextOpen(!contextOpen);
    if (contextOpen) return;
    reveal.current?.('conversation');
    setHistoryOpen(false);
    setProbe(null);
    const res = await conv.probe();
    if (res.commands && data?.dir) commands.set(data.dir, res.commands);
    setProbe(res);
  }

  function paletteMove(m: PaletteMove) {
    setPalette(null);
    if ('show' in m) conv.showAgent(m.show);
    else if ('block' in m) reveal.current?.(m.block);
    else if ('run' in m) { reveal.current?.('branches'); void act.run(m.run); }
    else if ('skill' in m) skill(m.skill);
    else conv.addAgent();
  }

  const openSettings = async () => setSettings({ view: await conv.settings(null), mics: await listInputs() });
  // Ouvrir ce qui cache le contrôle que l'agent montre.
  function unveil({ target, quote }: GuideStep) {
    const place = placeOf(target);
    setPassage(quote ? { quote } : null);
    if (place !== 'settings') setSettings(null);
    setPalette(null);
    if (place === 'settings') void openSettings();
    else if (place === 'spaces') setSpacesOpen(true);
    else if (place) reveal.current?.(place);
  }

  // Un réglage ou une commande : la page des réglages, relue, remplace l'affichée.
  const changeSettings = async (op: SettingsOp | null) => { const view = await conv.settings(op); setSettings((s) => s && { ...s, view }); };

  const noticeBar = <NoticeBar notice={notice} t={t} onClose={() => setNotice(null)} />;
  const live = !!data?.live;
  const conversation = (view: VibeView, d: Thread) => (historyOpen ? (
    <HistoryList sessions={sessions} t={t} onBack={toggleHistory} onOpen={(id) => { setHistoryOpen(false); conv.open(id); }} />
  ) : (
    <>
      {noticeBar}
      <ArchivedBar data={d} t={t} onCurrent={() => conv.current()} onResume={() => conv.resume()} />
      <div id="body">
        <main id="thread" className="scroll" ref={mountThread}>
          <ThreadContent key={d.key} data={d} t={t} act={threadAct} speaking={heard} />
          <AsideCards asides={asides[asidesKey(d)!] ?? []} t={t} onOpenLink={conv.openLink}
            onClose={(id) => setAsides((all) => ({ ...all, [asidesKey(d)!]: all[asidesKey(d)!].filter((a) => a.id !== id) }))} />
        </main>
        <ContextDetail t={t} open={contextOpen} probe={probe} canCompact={live && !isBusy(d.status)}
          onCompact={async () => {
            const sent = await command('/compact');
            if (sent?.ok) setContextOpen(false);
            return sent;
          }} />
      </div>
      <ColdBar data={d} t={t} note={!!view.note} onCompact={() => { ask(command('/compact')); }}
        onFresh={async () => { if (await ask(command('/clear')) && view.note) compose((text) => text || t.fromNote(view.note!.path)); }} />
      {live ? <SkillChips t={t} onPick={skill} /> : null}
      <Composer t={t} draft={draft} live={live} name={d.name} agent={d.status} sending={sending}
        setText={(text) => setDraft((cur) => ({ ...cur, text }))}
        removePiece={(p) => { revoke([p]); setDraft((cur) => ({ ...cur, pieces: cur.pieces.filter((x) => x !== p) })); }}
        artifacts={view.artifacts} artifactsDir={view.artifactsDir}
        status={status} setStatus={setStatus} dir={d.dir || ''} commands={commands} probe={conv.probe}
        onSend={send} onAside={() => { void askAside(draft.text.trim()); }} onAttach={conv.attach} onFiles={addFiles} input={input} />
    </>
  ));

  const noAgent = !!agents && !agents.agents.length;
  return (
    <div id="app" className={dragging ? 'dragging' : undefined} style={data ? { '--accent': data.color } as CSSProperties : undefined}>
      {noAgent ? <>{noticeBar}<NoAgent t={t} onAdd={conv.addAgent} /></>
        : !screen ? noticeBar : (
          <Mic.Provider value={{ phase: micPhase, down: dictation.start, up: dictation.stop }}>
            <Zoom.Provider value={setZoom}><Passages.Provider value={passages}>
              <div className="vc-window">
                {agents ? <Spaces agents={agents.agents} shown={agents.shown} open={spacesOpen} t={t}
                  onShow={conv.showAgent} onMenu={conv.agentMenu} onAdd={conv.addAgent} onOpen={setSpacesOpen} /> : null}
                <VibeCoder key={screen.view.agentId} view={screen.view} thread={screen.thread} act={act} code={code} kept={kept} reveal={reveal}
                  tasks={<TasksPane tasks={screen.thread.tasks ?? []} t={t} onOpenLink={conv.openLink} onShowFile={conv.showFile} />}
                  convOpen={convOpen} onConvOpen={setConvOpen} historyOpen={historyOpen} onHistory={toggleHistory}
                  contextOpen={contextOpen} onGauge={toggleContext} onSearch={() => setPalette('all')}
                  onSettings={openSettings}>
                  {conversation(screen.view, screen.thread)}
                </VibeCoder>
              </div>
            </Passages.Provider></Zoom.Provider>
          </Mic.Provider>
        )}
      {settings ? <SettingsPage view={settings.view} mics={settings.mics} t={t} onClose={() => setSettings(null)}
        onSet={(set, value) => changeSettings({ set, value })} onRun={(run) => changeSettings({ run })}
        onMic={async (id, label) => { conv.setDevice(id, label); await changeSettings(null); }} /> : null}
      {palette ? <Palette agents={agents?.agents ?? []} view={vibe} scope={palette} t={t} onPick={paletteMove} onClose={() => setPalette(null)} /> : null}
      {guide ? <Guide key={guide.id} steps={guide.steps} t={t} onReveal={unveil} onClose={() => { setGuide(null); setPassage(null); }} /> : null}
      <FullText />
      <Lightbox src={zoom} onClose={() => setZoom(null)} />
    </div>
  );
}
