/** branches-view — la vue des branches (le bouton ⎇ de l'en-tête) : Actualiser
 *  (fetch) et Retirer le worktree (remove-worktree) ; la PR chargée
 *  (view.loaded : titre, auteur, base ← tête, description rendue, lien) et les
 *  choix de lieu du relevé — pr-here (changer de branche), pr-worktree (un
 *  nouveau worktree), stash (mettre de côté), unload-pr (revenir sur la
 *  branche principale) et, avec des modifications (stash et unload-pr
 *  montrés) et une PR suivie, « Rester sur la branche » (ne plus la suivre,
 *  set({ pr: null }), sans git) ; son worktree s'il existe (en création,
 *  ouvert → aller à son agent, ou le proposer à nouveau). Sans PR chargée, les
 *  mêmes choix de lieu (revenir sur la base, mettre de côté). Quatre onglets :
 *  Mes PR, À relire, Toutes les PR (view.prs, demandées à gh à l'ouverture :
 *  set({ prs: true }) ; false : gh en échec) — un clic suit la PR et la charge (set({ pr }),
 *  load-pr) — et Branches locales (view.branches, la branche active marquée ;
 *  un clic → switch-branch { branch }) ; un champ de recherche filtre l'onglet
 *  ouvert (core/vibecoder search) ; dans Toutes les PR, Me demander en
 *  relecture (request-review { pr }) sur une PR ni des miennes ni à relire,
 *  son dernier échec sous les onglets (icône ko) ; une PR avec une adresse : Ouvrir dans le
 *  navigateur (icône external, l'adresse en infobulle). Dans un worktree (view.child), Actualiser et Retirer le
 *  worktree seulement : il reste sur sa branche. Créer une branche : son nom, son
 *  départ (origin/<base>, par défaut : sans start, ou une branche locale), Créer ici
 *  (new-here) ou Nouveau worktree → nouvel agent (new-worktree, le bouton principal), { branch, start? }.
 *  Intitulés de la vue C : Basculer ici (pr-here), + Agent dans un worktree
 *  (pr-worktree), Aller à l'agent → (le worktree ouvert), Créer ici ; les
 *  actions, elles, ne changent pas.
 *  Toutes ces actions sont directes (F-114, { direct: true }), grisées avec
 *  leur raison, absentes si le relevé les masque ; le principal revérifie.
 *  Les cartes (note 0.16.0-interface-lecture) : chaque PR des trois listes en carte lisible — titre, numéro, auteur,
 *  branche (card.head), l'état en couleur (CI, revue, conflit, brouillon ; les couleurs des rôles de theme.css), et
 *  l'âge sous ses deux lectures (« ouverte il y a 3 j » d'après card.createdAt, « mise à jour il y a 2 h » d'après
 *  card.updatedAt : t.ago) ; sans card (une liste écrite à la main), titre, numéro et auteur comme avant. Les gestes
 *  ne changent pas.
 *  Ne connaît pas : le pont (rappels passés). Utilisé par : vibe-coder. */
import { useEffect, useState } from 'react';
import { prMatch, reviewAskable, searchMatch, webUrl, type Strings } from 'core/vibecoder';
import type { VibeArgs, VibeLang, VibePrCard, VibeView } from 'technicals/bridge';
import { Icon, IconButton } from './icons';
import { MarkdownView } from './markdown-view';
import { PrCard, Run } from './step-parts';
import type { VibeActs } from './step-views';
import { originBase } from './sync-buttons';
import './branches-view.css';

// Les choix de lieu, actions directes du relevé (main/core/vibecoder place), dans cet ordre.
const PLACES = ['pr-here', 'pr-worktree', 'stash', 'unload-pr'];
const TABS = ['mine', 'review', 'all', 'local'] as const;
type Tab = typeof TABS[number];

const fr = {
  tabs: { mine: 'Mes PR', review: 'À relire', all: 'Toutes les PR', local: 'Branches locales' } as Record<Tab, string>,
  noBody: 'Pas de description.',
  loading: 'Liste des PR en cours…',
  failed: 'gh n\'a pas répondu (connecté ? dépôt GitHub ?)',
  none: 'Aucune PR ouverte ici.',
  noBranch: 'Aucune branche locale.',
  pick: (n: number) => `Suivre et charger la PR #${n}`,
  goTo: (b: string) => `Aller sur la branche ${b}`,
  current: 'branche active',
  open: 'Ouvrir dans le navigateur',
  stay: 'Rester sur la branche',
  stayTitle: 'Ne plus suivre cette PR sans changer de branche : le dossier garde ses modifications',
  wtCreating: 'Création du worktree en cours…',
  wtOpen: 'Ouverte dans un worktree',
  goRobot: 'Aller à l\'agent →',
  placeLabels: { 'pr-here': 'Basculer ici', 'pr-worktree': '+ Agent dans un worktree' } as Record<string, string>,
  newHere: 'Créer ici',
  newWorktree: 'Nouveau worktree → nouvel agent',
  addRobot: (n: number) => `Ajouter le robot PR #${n}`,
  addRobotTitle: 'Le worktree est là sans son robot : le proposer à nouveau (question de confiance)',
  create: 'Créer une branche',
  name: 'Nom de la branche',
  start: 'Départ',
  nameFirst: 'Saisissez un nom',
  search: 'Rechercher',
  noMatch: 'Aucun résultat.',
  worktree: 'Un worktree reste sur sa branche : Pull et Rebase, à côté de la branche, pour la mettre à jour.',
};
const S: Record<VibeLang, typeof fr> = {
  fr,
  en: {
    tabs: { mine: 'My PRs', review: 'To review', all: 'All PRs', local: 'Local branches' },
    noBody: 'No description.',
    loading: 'Listing the PRs…',
    failed: 'No answer from gh (logged in? GitHub repository?)',
    none: 'No open PR here.',
    noBranch: 'No local branch.',
    pick: (n) => `Follow and load PR #${n}`,
    goTo: (b) => `Go to branch ${b}`,
    current: 'active branch',
    open: 'Open in the browser',
    stay: 'Stay on the branch',
    stayTitle: 'Stop following this PR without switching branch: the folder keeps its changes',
    wtCreating: 'Creating the worktree…',
    wtOpen: 'Open in a worktree',
    goRobot: 'Go to the agent →',
    placeLabels: { 'pr-here': 'Switch here', 'pr-worktree': '+ Agent in a worktree' },
    newHere: 'Create here',
    newWorktree: 'New worktree → new agent',
    addRobot: (n) => `Add the PR #${n} robot`,
    addRobotTitle: 'The worktree is there without its robot: offer it again (trust question)',
    create: 'Create a branch',
    name: 'Branch name',
    start: 'Start',
    nameFirst: 'Type a name',
    search: 'Search',
    noMatch: 'No match.',
    worktree: 'A worktree stays on its branch: Pull and Rebase, next to the branch, keep it up to date.',
  },
};

// La CI et la revue, dans les couleurs des rôles (comme Mes PR) ; undefined : la teinte neutre.
const CI_STATE = { ok: 'ok', ko: 'ko', pending: 'warn', none: undefined } as const;
const REVIEW_STATE = { approved: 'ok', changes: 'ko', commented: undefined, none: undefined } as const;
// Un âge d'après une date ISO ('' ou illisible : rien).
const age = (date: string, say: (ms: number) => string) => {
  const ms = Date.now() - Date.parse(date);
  return Number.isNaN(ms) ? null : say(Math.max(0, ms));
};

// Sous le titre d'une PR : sa branche, son état en couleur, ses deux âges.
function CardMeta({ c, t }: { c: VibePrCard; t: Strings }) {
  const opened = age(c.createdAt, t.prCard.opened);
  const updated = age(c.updatedAt, t.prCard.updated);
  return (
    <span className="vc-pr-card-meta">
      <span className="vc-mono vc-pr-card-head">{c.head}</span>
      {c.draft ? <span data-state="idle">{t.prCard.draft}</span> : null}
      {c.conflict ? <span data-state="ko">{t.myPrs.conflict}</span> : null}
      {c.ci !== 'none' ? <span data-state={CI_STATE[c.ci]}>{t.myPrs.ci[c.ci]}</span> : null}
      <span data-state={REVIEW_STATE[c.review]}>{t.myPrs.review[c.review]}</span>
      {opened || updated ? <span className="vc-pr-card-age">{[opened, updated].filter(Boolean).join(' · ')}</span> : null}
    </span>
  );
}

type Props = { view: VibeView; t: Strings; act: Pick<VibeActs, 'run' | 'set' | 'openLink'>; busy: boolean };

export function BranchesView({ view, t, act, busy }: Props) {
  const s = S[view.lang];
  const [tab, setTab] = useState<Tab>('mine');
  const origin = originBase(view);
  const [name, setName] = useState('');
  const [start, setStart] = useState('');   // '' : origin/<base>, le défaut du principal
  const [query, setQuery] = useState('');
  // Les trois listes de PR, demandées à gh (sans agent) à l'ouverture.
  useEffect(() => { act.set({ prs: true }); }, []);
  const action = (id: string) => view.actions.find((a) => a.id === id);
  const ready = (id: string) => { const a = action(id); return !!a && !a.hidden && !a.disabled && !busy; };
  const run = (id: string, x: VibeArgs = {}) => { void act.run(id, { direct: true, ...x }); };
  const load = (n: number) => { act.set({ pr: n }); run('load-pr', { pr: n }); };
  const pr = view.loaded ?? null;
  const wt = view.worktree;
  const places = PLACES.flatMap((id) => { const a = action(id); return a && !a.hidden ? [a] : []; });
  const shown = (id: string) => places.some((a) => a.id === id);
  const branches = view.branches ?? [];
  const items = tab === 'local' || !view.prs ? null : view.prs[tab];
  const foundItems = items?.filter((p) => prMatch(query, p)) ?? null;
  const foundBranches = branches.filter((b) => searchMatch(query, b));
  // Me demander en relecture : dans Toutes les PR ; son dernier échec affiché sous les onglets.
  const ask = action('request-review');
  const askable = (n: number) => tab === 'all' && !!view.prs && !!ask && !ask.hidden && reviewAskable(view.prs, n);
  const askFailed = ask?.direct?.last && !ask.direct.last.ok ? ask.direct.last.line : null;
  // Créer une branche : sans nom, ses deux choix grisés.
  const named = (id: string) => { const a = action(id); return a && !name.trim() ? { ...a, disabled: a.disabled ?? s.nameFirst } : a; };
  const create = (id: string) => { run(id, { branch: name.trim(), ...(start ? { start } : {}) }); setName(''); };
  const tools = (
    <div className="vc-br-tools">
      <Run a={action('fetch')} busy={busy} onRun={() => run('fetch')} />
      <Run a={action('remove-worktree')} busy={busy} tone="ghost" onRun={() => run('remove-worktree')} />
    </div>
  );
  // Un worktree (enfant ou robot) reste sur sa branche : Actualiser et Retirer le worktree, rien d'autre.
  if (view.child) return <>{tools}<div className="vc-pr-hint">{s.worktree}</div></>;
  return (
    <>
      {tools}
      {pr ? (
        <PrCard pr={pr} lang={view.lang} onOpenLink={act.openLink}>
          {pr.body.trim() ? <MarkdownView md={pr.body} t={t} onOpenLink={act.openLink} /> : <span className="vc-pr-nobody">{s.noBody}</span>}
        </PrCard>
      ) : null}
      {!wt?.temp && (places.length || (pr && wt)) ? (
        <div className="vc-pr-worktree">
          {places.map((a) => <Run key={a.id} a={a} label={s.placeLabels[a.id]} busy={busy} onRun={() => run(a.id)} />)}
          {pr && shown('unload-pr') && shown('stash') ? <button type="button" className="vc-mini" title={s.stayTitle} onClick={() => act.set({ pr: null })}>{s.stay}</button> : null}
          {!pr || !wt ? null : wt.state === 'creating' ? <span className="vc-pr-hint">{s.wtCreating}</span> : (
            <>
              <span className="vc-pr-hint" title={wt.dir}>{s.wtOpen}</span>
              <button type="button" className="vc-mini" title={wt.state === 'robot' ? wt.dir : s.addRobotTitle}
                onClick={() => act.set({ worktree: true })}>{wt.state === 'robot' ? s.goRobot : s.addRobot(pr.number)}</button>
            </>
          )}
        </div>
      ) : null}
      <div className="vc-pr-list-head">
        <div className="vc-seg" role="group">
          {TABS.map((k) => {
            const n = k === 'local' ? view.branches?.length : view.prs && view.prs[k].length;
            return (
              <button key={k} type="button" aria-pressed={k === tab} onClick={() => setTab(k)}>
                {s.tabs[k]}{n ? <span className="vc-count">{n}</span> : null}
              </button>
            );
          })}
        </div>
        <input className="vc-br-search" type="search" value={query} placeholder={s.search} aria-label={s.search}
          spellCheck={false} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {askFailed ? <div className="vc-pr-hint" data-state="ko"><Icon name="ko" /> {askFailed}</div> : null}
      {tab === 'local' ? (
        !branches.length ? <div className="vc-pr-hint">{s.noBranch}</div>
        : !foundBranches.length ? <div className="vc-pr-hint">{s.noMatch}</div> : (
          <ul className="vc-pr-list">
            {foundBranches.map((b) => {
              const here = b === view.repo?.branch;
              const why = action('switch-branch')?.disabled;
              return (
                <li key={b} aria-current={here || undefined}>
                  <button type="button" className="vc-pr-item" disabled={here || !ready('switch-branch')}
                    title={here ? s.current : why ? `${s.goTo(b)}\n— ${why}` : s.goTo(b)} onClick={() => run('switch-branch', { branch: b })}>
                    <span className="vc-pr-item-title vc-mono">{b}</span>
                    {here ? <span className="vc-pr-item-author">{s.current}</span> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )
      ) : view.prs === false ? <div className="vc-pr-hint">{s.failed}</div>
        : !items ? <div className="vc-pr-hint">{s.loading}</div>
        : !items.length ? <div className="vc-pr-hint">{s.none}</div>
        : !foundItems?.length ? <div className="vc-pr-hint">{s.noMatch}</div> : (
          <ul className="vc-pr-list vc-pr-cards">
            {foundItems.map((p) => {
              const url = webUrl(p.url);
              return (
                <li key={p.number} aria-current={p.number === pr?.number || undefined}>
                  <button type="button" className="vc-pr-item" disabled={!ready('load-pr')} title={s.pick(p.number)} onClick={() => load(p.number)}>
                    <span className="vc-pr-item-number vc-mono">{`#${p.number}`}</span>
                    <span className="vc-pr-item-title">{p.title}</span>
                    {p.author ? <span className="vc-pr-item-author">{p.author}</span> : null}
                    {p.card ? <CardMeta c={p.card} t={t} /> : null}
                  </button>
                  {askable(p.number) ? (
                    <button type="button" className="vc-mini" disabled={!ready('request-review')}
                      title={ask!.disabled ? `${ask!.hint}\n— ${ask!.disabled}` : ask!.hint} onClick={() => run('request-review', { pr: p.number })}>{ask!.label}</button>
                  ) : null}
                  {url ? <IconButton icon="external" label={`${s.open}\n${url}`} onClick={() => act.openLink(url)} /> : null}
                </li>
              );
            })}
          </ul>
        )}
      <div className="vc-pr-list-head"><span>{s.create}</span></div>
      <div className="vc-br-new">
        <input className="vc-mono" value={name} placeholder={s.name} aria-label={s.name} title={s.name} spellCheck={false}
          onChange={(e) => setName(e.target.value)} />
        <select value={start} aria-label={s.start} title={s.start} onChange={(e) => setStart(e.target.value)}>
          <option value="">{origin || '—'}</option>
          {branches.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
        <Run a={named('new-here')} label={s.newHere} busy={busy} onRun={() => create('new-here')} />
        <Run a={named('new-worktree')} label={s.newWorktree} busy={busy} tone="accent" onRun={() => create('new-worktree')} />
      </div>
    </>
  );
}
