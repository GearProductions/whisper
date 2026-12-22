/** vibe-coder — l'écran d'un agent : l'en-tête (sa branche et où elle en est, qui
 *  montre le bloc Branches ; Chercher, la conversation montrée ou non, ⚙), qui
 *  sert de barre de titre ; ce qui ne va pas (relevé, disposition) ; ses blocs
 *  dans leur disposition (layout-view, use-layout) ; la barre d'état.
 *  Chaque bloc a sa saisie gardée par agent (KeptScope) et sa garde : un bloc
 *  qui plante ne fait tomber ni les autres, ni le brouillon. Masquer la
 *  conversation masque tout son groupe ; montrer un de ses blocs le rend.
 *  Il donne `reveal` (montrer un bloc) à panel-app ; Ctrl+1…9 montre le bloc de
 *  ce rang.
 *  Ne connaît pas : le pont (rappels passés), le contenu de la conversation
 *  (children). Utilisé par : panel-app. */
import { Component, useEffect, useMemo, useState, type ReactNode, type RefObject } from 'react';
import { isBusy, titleOf } from 'core/conversation';
import { activeOf, frames, nthBlock } from 'core/layout';
import { openTarget } from 'core/panels';
import { digitOf } from 'core/switcher';
import { scoped, t as strings, type Kept, type Scoped, type Strings } from 'core/vibecoder';
import { ui } from 'shared/guide';
import type { BlockId } from 'shared/layout';
import type { Thread, VibeCode, VibeView } from 'technicals/bridge';
import type { VibeActs } from './acts';
import { ArtifactsView } from './artifacts-view';
import { BranchesView } from './branches-view';
import { Icon } from './icons';
import { KeptScope, KeptScroll } from './kept-scope';
import { LayoutView, type Tab } from './layout-view';
import { NoteView } from './note-view';
import { Notice } from './notice';
import { PanelFrame } from './panel-frame';
import { ProcessesView } from './processes-view';
import { onBase, originBase } from './rebase-onto';
import { StatusBar } from './status-bar';
import { useLayout } from './use-layout';
import './vibecoder.css';

export type Reveal = (b: BlockId) => void;

type Props = {
  view: VibeView;
  thread: Thread;              // la conversation affichée : son titre, son état, ses tâches
  act: VibeActs;
  code: VibeCode | null;       // le texte de l'artefact suivi (act.follow)
  kept: Kept;                  // la saisie de l'écran, par agent
  reveal: RefObject<Reveal | null>;
  tasks: ReactNode;            // le bloc Tâches
  children: ReactNode;         // le bloc Conversation
  convOpen: boolean;
  onConvOpen(open: boolean): void;
  historyOpen: boolean;
  onHistory(): void;
  contextOpen: boolean;
  onGauge(): void;             // le détail du contexte, sur la conversation
  onSearch(): void;
  onSettings(): void;
};

export function VibeCoder(p: Props) {
  const { kept, view } = p;
  const screen = useMemo(() => scoped(kept, view.agentId, 'screen'), [kept, view.agentId]);
  return <KeptScope.Provider value={screen}><Screen {...p} /></KeptScope.Provider>;
}

const count = (label: string, n: number) => (n ? `${label} (${n})` : label);

function Screen(p: Props) {
  const { view, thread, act, kept, convOpen, onConvOpen } = p;
  const t = strings(view.lang);
  const busy = isBusy(thread.status);
  const layout = useLayout(view, (next) => act.set({ layout: next }));
  const without = convOpen ? undefined : 'conversation';
  const isShown = (b: BlockId) => frames(layout.tree, without).frames.some((f) => activeOf(f.tabs, layout.recent) === b);
  const reveal: Reveal = (b) => {
    layout.reveal(b);
    if (!convOpen && frames(layout.tree).frames.some((f) => f.tabs.includes(b) && f.tabs.includes('conversation'))) onConvOpen(true);
  };
  p.reveal.current = reveal;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const n = digitOf(e);
      const b = n && nthBlock(layout.tree, n);
      if (!b) return;
      e.preventDefault();
      reveal(b);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const scopes = useMemo(() => new Map<BlockId, Scoped>(), [kept, view.agentId]);
  const scopeOf = (b: BlockId) => scopes.get(b) ?? scopes.set(b, scoped(kept, view.agentId, b)).get(b)!;
  // L'artefact qu'un panneau demande : choisi dans la saisie gardée du bloc, relue à son montage (key).
  const [picked, setPicked] = useState(0);
  const open = (name: string) => {
    const to = openTarget(name, view.panels, view.artifacts);
    if (!to) return;
    if (to.artifact) {
      const scope = scopeOf('artifacts');
      const parents = to.artifact.split('/').slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join('/'));
      scope.set('sel', { keys: [to.artifact], anchor: to.artifact });
      scope.set('open', new Set([...scope.get<ReadonlySet<string>>('open', new Set()), ...parents]));
      setPicked((n) => n + 1);
    }
    reveal(to.block);
  };

  const panelOf = (b: BlockId) => view.panels.find((x) => b === `panel:${x.name}`);
  const running = (list: { status: string }[] | undefined) => list?.filter((x) => x.status === 'running').length ?? 0;
  const tasks = count(t.blocks.tasks, running(thread.tasks));
  const tab = (b: BlockId): Tab => {
    switch (b) {
      case 'conversation': return { label: t.blocks.conversation, more: titleOf(thread), title: titleOf(thread) };
      case 'tasks': return { label: tasks, title: t.blockTitles.tasks };
      case 'processes': return { label: count(t.blocks.processes, running(view.processes)), title: t.blockTitles.processes };
      case 'note': case 'artifacts': case 'branches': return { label: t.blocks[b], title: t.blockTitles[b] };
      default: return { label: panelOf(b)?.title ?? b };
    }
  };
  const content = (b: BlockId): ReactNode => {
    switch (b) {
      case 'conversation': return p.children;
      case 'note': return <KeptScroll><NoteView view={view} t={t} act={act} /></KeptScroll>;
      case 'artifacts': return <ArtifactsView key={picked} view={view} t={t} code={p.code} act={act} onChoose={act.follow} />;
      case 'branches': return <KeptScroll><BranchesView view={view} t={t} act={act} /></KeptScroll>;
      case 'tasks': return p.tasks;
      case 'processes': return <ProcessesView view={view} t={t} act={act} />;
      default: {
        const panel = panelOf(b);
        return panel ? (
          <PanelFrame panel={panel} t={t} onRead={(source) => act.panelRead(panel.name, source)} onSave={(text) => act.panelSave(panel.name, text)}
            onError={(message) => act.panelError(panel.name, message)} onPropose={act.propose} onOpen={open} />
        ) : null;
      }
    }
  };

  return (
    <div className="vc">
      <Top {...p} t={t} branches={isShown('branches')} onBranches={() => reveal('branches')} />
      {view.error || view.layoutError ? (
        <div className="vc-alerts">
          {view.error ? <Notice title={view.error} text={t.errorHint} /> : null}
          {view.layoutError ? (
            <Notice title={t.layoutError} text={view.layoutError}>
              <button type="button" className="vc-mini" onClick={() => act.open('layout')}>{t.layoutOpen}</button>
            </Notice>
          ) : null}
        </div>
      ) : null}
      <LayoutView tree={layout.tree} closed={layout.closed} recent={layout.recent} without={without} t={t} tab={tab}
        tools={(b) => (b === 'conversation' ? (
          <button type="button" className="vc-icon vc-history" {...ui('conversation.history')} title={t.history} aria-label={t.history} aria-pressed={p.historyOpen} onClick={p.onHistory}>
            <Icon name="history" />
          </button>
        ) : null)}
        onPick={layout.pick} onShow={reveal} onClose={layout.close} onMove={layout.move} onReset={layout.reset}
        onResize={layout.resize} onResized={layout.resized}>
        {(b) => <KeptScope.Provider value={scopeOf(b)}><Guard t={t}>{content(b)}</Guard></KeptScope.Provider>}
      </LayoutView>
      <StatusBar view={view} thread={thread} t={t} busy={busy} tasks={tasks} tasksOpen={isShown('tasks')} contextOpen={p.contextOpen}
        onSet={act.set} onGauge={p.onGauge} onTasks={() => reveal(isShown('tasks') ? 'conversation' : 'tasks')} onRefresh={act.refresh} />
    </div>
  );
}

type TopProps = Props & { t: Strings; branches: boolean; onBranches(): void };

function Top({ view, act, t, branches, onBranches, convOpen, onConvOpen, onSearch, onSettings }: TopProps) {
  const conv = convOpen ? t.convHide : t.convShow;
  const { repo, sync } = view;
  const moved = repo && !onBase(view) ? sync?.baseAhead ?? 0 : 0;
  return (
    <div className="vc-top">
      <div className="vc-ident">
        {repo ? (
          <button type="button" className="vc-top-btn vc-branch" {...ui('branch')} aria-pressed={branches} onClick={onBranches}
            title={[t.branch(repo.branch, repo.base), sync?.behind ? t.toPull(sync.behind) : null, sync?.ahead ? t.toPush(sync.ahead) : null,
              moved ? t.baseAhead(moved, originBase(view)) : null, t.branchesOpen].filter(Boolean).join('\n')}>
            <Icon name="branch" /><span className="vc-mono">{repo.branch}</span>
            {sync?.behind ? <b className="vc-branch-behind">↓{sync.behind}</b> : null}
            {sync?.ahead ? <span>↑{sync.ahead}</span> : null}
          </button>
        ) : null}
      </div>
      <span className="vc-appname">VibeCoder</span>
      <div className="vc-tools">
        <button type="button" className="vc-search" {...ui('search')} title={`${t.search} (${t.searchKeys})`} onClick={onSearch}>
          <Icon name="search" /><span>{t.search}</span><kbd>{t.searchKeys}</kbd>
        </button>
        {view.dev === 'reload' ? (
          <button type="button" className="vc-mini vc-dev" title={t.reloadUiTitle} onClick={() => act.set({ reloadUi: true })}>{t.reloadUi}</button>
        ) : view.dev === 'restart' ? (
          <button type="button" className="vc-mini vc-dev" data-restart title={t.restartAppTitle} onClick={() => act.set({ restartApp: true })}>
            <span className="vc-dev-dot" aria-hidden="true" />{t.restartApp}
          </button>
        ) : view.dev === 'install' ? <span className="vc-dev" title={t.installDepsTitle}><span className="vc-dev-dot" aria-hidden="true" />{t.installDeps}</span> : null}
        <button type="button" className="vc-icon vc-side-toggle" {...ui('side')} title={conv} aria-label={conv} aria-pressed={convOpen} onClick={() => onConvOpen(!convOpen)}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5" /><path d="M10 2.5v11" /></svg>
        </button>
        <button type="button" className="vc-icon" {...ui('settings')} title={t.settingsTitle} aria-label={t.settingsTitle} onClick={onSettings}><Icon name="gear" /></button>
      </div>
    </div>
  );
}

// Un bloc qui plante sur un contenu inattendu : un message et Réessayer, le reste de l'écran tient.
class Guard extends Component<{ t: Strings; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="vc-empty">
        {this.props.t.broken}{' '}
        <button type="button" className="vc-mini" onClick={() => this.setState({ failed: false })}>{this.props.t.retry}</button>
      </div>
    );
  }
}
