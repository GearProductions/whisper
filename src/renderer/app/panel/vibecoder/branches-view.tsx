/** branches-view — le bloc Branches : la branche du dossier et où elle en est de
 *  sa branche distante et de la base ; Pull et Pousser (mis en avant quand il y a
 *  de quoi), Actualiser, Rebase (sur quoi), Retirer le worktree (dans un worktree) ; les branches locales, à chercher, un clic pour
 *  en changer ; créer une branche (son nom, son départ), ici ou dans un nouveau
 *  worktree avec son agent. Un worktree reste sur sa branche : ni changer, ni
 *  créer. Chaque opération est un OpButton : son résultat dessous.
 *  Ne connaît pas : le pont (rappel passé), git. Utilisé par : vibe-coder. */
import { useState } from 'react';
import { searchMatch, type Strings } from 'core/vibecoder';
import type { VibeLang, VibeView } from 'technicals/bridge';
import type { VibeActs } from './acts';
import { Icon } from './icons';
import { useKept } from './kept-scope';
import { OpButton, OpResult, opRunning } from './op-button';
import { onBase, originBase, RebaseOnto } from './rebase-onto';
import './branches-view.css';

const commits = (n: number) => `${n} commit${n > 1 ? 's' : ''}`;
const fr = {
  upToDate: 'à jour',
  alone: 'jamais poussée',
  base: (n: number, base: string) => `${base} a ${commits(n)} de plus`,
  local: 'Branches locales',
  search: 'Rechercher',
  noMatch: 'Aucun résultat.',
  current: 'ici',
  goTo: (b: string) => `Aller sur la branche ${b}`,
  create: 'Créer une branche',
  name: 'Nom de la branche',
  start: 'Départ',
  worktree: 'Un worktree reste sur sa branche : Pull et Rebase la mettent à jour.',
  noRepo: 'Ce dossier n\'est pas un dépôt git.',
};
const S: Record<VibeLang, typeof fr> = {
  fr,
  en: {
    upToDate: 'up to date',
    alone: 'never pushed',
    base: (n, base) => `${base} has ${commits(n)} more`,
    local: 'Local branches',
    search: 'Search',
    noMatch: 'No match.',
    current: 'here',
    goTo: (b) => `Go to branch ${b}`,
    create: 'Create a branch',
    name: 'Branch name',
    start: 'Start',
    worktree: 'A worktree stays on its branch: Pull and Rebase keep it up to date.',
    noRepo: 'This folder is not a git repository.',
  },
};

export function BranchesView({ view, t, act }: { view: VibeView; t: Strings; act: Pick<VibeActs, 'run'> }) {
  const s = S[view.lang];
  const [query, setQuery] = useState('');
  const [onto, setOnto] = useState('');
  const [name, setName] = useKept('name', '');
  const [from, setStart] = useKept('start', '');   // '' : la base, le défaut du principal
  if (!view.repo) return <div className="vc-empty">{s.noRepo}</div>;
  const { sync } = view;
  const state = !sync ? [] : [
    sync.behind ? t.toPull(sync.behind) : null,
    sync.ahead ? t.toPush(sync.ahead) : null,
    sync.ahead === null ? s.alone : !sync.behind && !sync.ahead ? s.upToDate : null,
    sync.baseAhead && !onBase(view) ? s.base(sync.baseAhead, originBase(view)) : null,
  ].filter(Boolean);
  const branches = view.branches ?? [];
  const start = branches.includes(from) ? from : '';
  const found = branches.filter((b) => searchMatch(query, b));
  const create = async (op: 'new-here' | 'new-worktree') => {
    setName('');
    if (!await act.run(op, { branch: name.trim(), ...(start ? { start } : {}) })) setName(name);   // refusée : le nom reste à portée
  };
  return (
    <>
      <div className="vc-br-here">
        <Icon name="branch" /><b className="vc-mono">{view.repo.branch}</b>
        <span>{state.join(' · ')}</span>
      </div>
      <div className="vc-br-tools">
        <OpButton id="pull" view={view} t={t} tone={sync?.behind ? 'accent' : 'plain'} disabled={!!sync && !sync.behind} onRun={() => act.run('pull')} />
        <OpButton id="push" view={view} t={t} tone={sync?.ahead ? 'accent' : 'plain'} disabled={sync?.ahead === 0} onRun={() => act.run('push')} />
        <OpButton id="fetch" view={view} t={t} onRun={() => act.run('fetch')} />
        {onBase(view) ? null : (
          <>
            <OpButton id="rebase" view={view} t={t} onRun={() => act.run('rebase', onto ? { onto } : {})} />
            <RebaseOnto view={view} t={t} value={onto} onChange={setOnto} />
          </>
        )}
        {view.child ? <OpButton id="remove-worktree" view={view} t={t} tone="ghost" onRun={() => act.run('remove-worktree')} /> : null}
      </div>
      {view.child ? <p className="vc-br-hint">{s.worktree}</p> : (
        <>
          <div className="vc-br-title">
            <span>{s.create}</span>
          </div>
          <div className="vc-br-new">
            <input className="vc-mono" value={name} placeholder={s.name} aria-label={s.name} spellCheck={false} onChange={(e) => setName(e.target.value)} />
            <select value={start} aria-label={s.start} title={s.start} onChange={(e) => setStart(e.target.value)}>
              <option value="">{originBase(view)}</option>
              {branches.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <OpButton id="new-here" view={view} t={t} disabled={!name.trim()} onRun={() => { void create('new-here'); }} />
            <OpButton id="new-worktree" view={view} t={t} tone="accent" disabled={!name.trim()} onRun={() => { void create('new-worktree'); }} />
          </div>
          <div className="vc-br-title">
            <span>{s.local}</span>
            <input type="search" value={query} placeholder={s.search} aria-label={s.search} spellCheck={false} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <OpResult op={view.ops['switch-branch']} />
          {found.length ? (
            <ul className="vc-br-list">
              {found.map((b) => {
                const here = b === view.repo!.branch;
                return (
                  <li key={b} aria-current={here || undefined}>
                    <button type="button" className="vc-mono" disabled={here || opRunning(view)} title={here ? undefined : s.goTo(b)}
                      onClick={() => act.run('switch-branch', { branch: b })}>{b}</button>
                    {here ? <span className="vc-br-current">{s.current}</span> : null}
                  </li>
                );
              })}
            </ul>
          ) : <p className="vc-br-hint">{s.noMatch}</p>}
        </>
      )}
    </>
  );
}
