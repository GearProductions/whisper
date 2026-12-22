/** artifacts-view — le bloc Artefacts : à gauche l'arborescence (ArtifactTreeView,
 *  aussi la zone de dépôt) et le dernier résultat de ses opérations ; à côté, le
 *  seul fichier choisi (au départ, le premier) : Markdown rendu, texte dans
 *  CodeView (le texte reçu par `code`), page dans un bac à sable sans script,
 *  média ; ses gestes en tête (Ouvrir, Montrer dans le dossier, Copier dans le
 *  projet). Tout est tenu par le nom : les ids du relevé (a<i>, d<i>) glissent
 *  quand la liste change, ils ne sont lus qu'au moment d'agir. L'id affiché est
 *  annoncé par onChoose, null quand le bloc se ferme. Après Renommer, Déplacer
 *  ou Nouveau, la sélection attend le nom à venir, sauf échec. Supprimer passe
 *  par ConfirmBox et envoie les noms confirmés avec les ids. Un lien d'un
 *  artefact ne mène nulle part.
 *  Ne connaît pas : le pont (rappels passés), le disque. Utilisé par : vibe-coder. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { artifactResult, artifactTree, duplicateArgs, fileSize, idsOf, menuEntries, nameProblem, pasteArgs, moveArgs, treeKey, visibleRows, type Clip, type ClipOp, type Strings } from 'core/vibecoder';
import { keptSelection, select, type Selection } from 'helpers';
import type { VibeCode, VibeOpArgs, VibeOpId, VibeView } from 'technicals/bridge';
import type { VibeActs } from './acts';
import { ArtifactTreeView } from './artifact-tree-view';
import { CodeView } from './code-view';
import { ConfirmBox } from './confirm-box';
import { ContextMenu } from './context-menu';
import { IconButton } from './icons';
import { useKept } from './kept-scope';
import { MarkdownView } from './markdown-view';
import { OpResult } from './op-button';
import './artifacts-view.css';

type Props = {
  view: VibeView; t: Strings;
  code: VibeCode | null;          // le texte de l'artefact choisi (VibeCode de son id)
  act: Pick<VibeActs, 'open' | 'run' | 'drop'>;
  onChoose(id: string | null): void;
};

const noLink = () => {};
const NEW = '\0new';   // la clé de la ligne de saisie d'un nouveau fichier ou dossier

type Edit = { key: string; folder: boolean; parent: string; typed: string | null };
type Menu = { x: number; y: number; keys: string[]; target: 'item' | 'folder' | 'blank'; folder: string };

export function ArtifactsView({ view, t, code, act, onChoose }: Props) {
  const { artifacts, artifactDirs } = view;
  const result = artifactResult(view.ops);
  const nodes = useMemo(() => artifactTree(artifacts, artifactDirs), [artifacts, artifactDirs]);
  const [open, setOpen] = useKept<ReadonlySet<string>>('open', new Set());
  const [sel, setSel] = useKept<Selection | null>('sel', null);   // null : rien choisi encore, le premier fichier
  const [focus, setFocus] = useState<string | null>(null);
  const [clip, setClip] = useState<Clip>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [confirm, setConfirm] = useState<string[] | null>(null);
  const want = useRef<string[] | null>(null);   // la sélection attendue du prochain relevé (après Renommer, Déplacer, Nouveau)
  const side = useRef<HTMLElement>(null);

  const rows = useMemo(() => visibleRows(nodes, open), [nodes, open]);
  const first = nodes.find((n) => !n.folder);
  const cur: Selection = sel ?? { keys: first ? [first.key] : [], anchor: first?.key ?? null };
  const node = (key: string) => nodes.find((n) => n.key === key);
  const chosen = cur.keys.length === 1 ? node(cur.keys[0])?.artifact : undefined;

  // La sélection suit le nom attendu dès qu'il est au relevé ; sinon elle perd ce qui a disparu.
  useEffect(() => {
    const keys = nodes.map((n) => n.key);
    if (want.current) {
      if (!want.current.every((k) => keys.includes(k))) return;
      setSel({ keys: want.current, anchor: want.current[0] });
      want.current = null;
    } else setSel((s) => s && keptSelection(s, keys));
  }, [nodes]);

  // Refusé ou en échec : le nom attendu n'arrivera pas, la sélection ne l'attend plus.
  const failedAt = result.last && !result.last.ok ? result.last.time : null;
  useEffect(() => { if (failedAt) want.current = null; }, [failedAt]);

  // Le fichier affiché annoncé une fois par changement : un autre id, ou un autre nom sous le même id (renommé, liste changée).
  const sent = useRef<string | null>(null);
  const shown = chosen ? `${chosen.id} ${chosen.name}` : null;
  useEffect(() => {
    if (!shown || shown === sent.current) return;
    sent.current = shown;
    onChoose(chosen!.id);
  }, [shown]);
  useEffect(() => () => onChoose(null), []);

  const run = (op: VibeOpId, args: VibeOpArgs) => act.run(op, args);
  const pick = (s: Selection) => { want.current = null; setSel(s); };
  // Les clés de la sélection après un renommage ou un déplacement : [ancien chemin, nouveau chemin].
  const follow = (moves: [string, string][]) => {
    want.current = cur.keys.map((k) => { const m = moves.find(([from]) => k === from || k.startsWith(`${from}/`)); return m ? m[1] + k.slice(m[0].length) : k; });
  };
  const child = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);
  const endEdit = () => { setEdit(null); side.current?.querySelector<HTMLElement>('.vc-tree')?.focus(); };
  const ask = (keys: string[]) => { if (keys.length) setConfirm(keys); };
  const folderId = (key: string) => nodes.find((n) => n.key === key && n.folder)?.id || undefined;

  const send = (a: ClipOp | null, moves?: [string, string][]) => {
    if (!a) return;
    if (moves) follow(moves);
    run(a.op, a.args);
  };
  const moved = (keys: string[], folder: string): [string, string][] => keys.map((k) => [k, child(folder, k.slice(k.lastIndexOf('/') + 1))]);

  const startRename = (key: string) => { const n = node(key); if (n) setEdit({ key, folder: n.folder, parent: n.parent, typed: n.label }); };
  const startNew = (parent: string, folder: boolean) => {
    if (parent) setOpen((o) => new Set(o).add(parent));
    setEdit({ key: NEW, folder, parent, typed: null });
  };
  const siblings = (e: Edit) => nodes.filter((n) => n.parent === e.parent && n.key !== e.key).map((n) => n.label);
  const problemOf = (e: Edit, name: string) => nameProblem(name, siblings(e), e.folder);
  const done = (name: string) => {
    const e = edit!;
    const n = node(e.key);
    if (name && !problemOf(e, name) && !(n && name === n.label)) {
      if (e.key === NEW) {
        run(e.folder ? 'new-artifact-folder' : 'new-artifact-file', { name, ...(folderId(e.parent) ? { folder: folderId(e.parent) } : {}) });
        want.current = [child(e.parent, name)];
      } else if (n?.id) {
        follow([[n.key, child(n.parent, name)]]);
        run('rename-artifact', { artifacts: [n.id], name });
      }
    }
    endEdit();
  };

  // Les ids et les noms sortent des mêmes nœuds, au moment de confirmer.
  const trash = () => {
    const ids = idsOf(nodes, confirm!);
    const names = nodes.filter((n) => n.id && ids.includes(n.id)).map((n) => n.key);
    setConfirm(null);
    if (ids.length) run('trash-artifacts', { artifacts: ids, names });
  };

  const onKey = (e: KeyboardEvent) => {
    const at = focus ?? cur.keys[0] ?? null;
    const r = treeKey(rows, open, at, e.key, e.shiftKey);
    if (!r) return;
    e.preventDefault();
    if (r.open) setOpen(r.open);
    if (r.focus) {
      setFocus(r.focus);
      pick(select(cur, rows.map((n) => n.key), r.focus, { ctrl: false, shift: !!r.extend }));
    }
    if (r.command === 'rename' && at) startRename(at);
    if (r.command === 'trash') ask(cur.keys);
  };

  const onMenu = (x: number, y: number, key: string | null) => {
    const n = key === null ? undefined : node(key);
    let keys: string[] = [];
    if (n) {
      keys = cur.keys.includes(n.key) ? cur.keys : [n.key];
      if (keys !== cur.keys) pick({ keys, anchor: n.key });
      setFocus(n.key);
    }
    setMenu({ x, y, keys, target: n ? (n.folder ? 'folder' : 'item') : 'blank', folder: n ? (n.folder ? n.key : n.parent) : '' });
  };
  const onPick = (entry: string) => {
    const m = menu!;
    switch (entry) {
      case 'rename': return startRename(m.keys[0]);
      case 'trash': return ask(m.keys);
      case 'copy': case 'cut': return setClip({ mode: entry, keys: m.keys });
      case 'paste': {
        if (clip?.mode === 'cut') setClip(null);
        return send(pasteArgs(clip, nodes, m.folder), clip?.mode === 'cut' ? moved(clip.keys, m.folder) : undefined);
      }
      case 'duplicate': return send(duplicateArgs(nodes, m.keys));
      case 'newFile': return startNew(m.folder, false);
      case 'newFolder': return startNew(m.folder, true);
    }
  };
  const closeMenu = useCallback(() => setMenu(null), []);

  const typedProblem = edit?.typed ? problemOf(edit, edit.typed) : null;   // rien avant la première frappe d'un nom neuf
  const shownProblem = typedProblem && t.nameProblem[typedProblem];
  const text = chosen && code?.id === chosen.id ? code : null;
  return (
    <div className="vc-arts">
      <nav ref={side} className="vc-art-side scroll" aria-label={t.blocks.artifacts}>
        {open.size ? <div className="vc-art-top"><button type="button" className="vc-mini" onClick={() => setOpen(new Set())}>{t.artifactCollapseAll}</button></div> : null}
        {nodes.length ? null : <p className="vc-art-none">{t.artifactsNone}</p>}
        <ArtifactTreeView rows={rows} open={open} selected={cur.keys} focus={focus}
          editing={edit && { key: edit.key, folder: edit.folder, parent: edit.parent }}
          problem={shownProblem}
          onToggle={(key) => setOpen((o) => { const n = new Set(o); if (!n.delete(key)) n.add(key); return n; })}
          onSelect={(key, mods) => { setFocus(key); pick(select(cur, rows.map((n) => n.key), key, mods)); }}
          onKey={onKey} onMenu={onMenu}
          onEdit={(typed) => setEdit((e) => e && { ...e, typed })} onEditDone={done} onEditCancel={endEdit}
          onMove={(keys, folder) => send(moveArgs(nodes, keys, folder), moved(keys, folder))}
          onDropFiles={(files, folder) => act.drop(files, folderId(folder))} />
        <div className="vc-art-result" role="status"><OpResult op={result} /></div>
        {cur.keys.length > 1 ? (
          <div className="vc-art-multi">
            <button type="button" className="vc-mini" title={t.artifactCopyTitle}
              onClick={() => run('copy-artifact', { artifacts: idsOf(nodes, cur.keys) })}>{t.artifactCopy}</button>
          </div>
        ) : null}
      </nav>
      <div className="vc-art-main">
        {chosen ? (
          <div className="vc-art" key={chosen.name}>
            <div className="vc-art-head">
              <h2 className="vc-mono" title={chosen.name}>{chosen.name}</h2>
              <span className="vc-art-size">{fileSize(chosen.size, view.lang)}</span>
              <IconButton icon="open" label={t.openTitle} onClick={() => act.open(chosen.id)} />
              <IconButton icon="folder" label={t.showInFolder} onClick={() => act.open(`dir:${chosen.id}`)} />
              <button type="button" className="vc-mini" title={t.artifactCopyTitle}
                onClick={() => run('copy-artifact', { artifacts: idsOf(nodes, cur.keys) })}>{t.artifactCopy}</button>
            </div>
            {chosen.kind === 'page' && chosen.url ? <iframe className="vc-art-frame" sandbox="" src={chosen.url} title={chosen.name} />
              : chosen.kind === 'media' && chosen.url ? <iframe className="vc-art-frame" src={chosen.url} title={chosen.name} />
              : !text ? null
              : text.text === null ? <div className="vc-empty">{t.artifactUnreadable}</div>
              : (
                <>
                  {text.truncated || chosen.truncated ? <div className="vc-art-cut" role="status">{t.artifactTruncated}</div> : null}
                  {chosen.kind === 'markdown'
                    ? <div className="vc-art-md scroll"><MarkdownView md={text.text} t={t} onOpenLink={noLink} /></div>
                    : <CodeView code={text.text} path={chosen.name} />}
                </>
              )}
          </div>
        ) : null}
      </div>
      {menu ? (
        <ContextMenu x={menu.x} y={menu.y} onPick={onPick} onClose={closeMenu}
          entries={menuEntries(menu.target, menu.keys.length, clip).map((id) => ({
            id, label: t.artifactMenu[id], disabled: id === 'paste' && !pasteArgs(clip, nodes, menu.folder),
          }))} />
      ) : null}
      {confirm ? (
        <ConfirmBox message={`${t.artifactConfirm(confirm.length, confirm[0])} ${t.artifactConfirmHint}`} items={confirm.length > 1 ? confirm : []}
          confirm={t.artifactMenu.trash} cancel={t.artifactConfirmNo} onConfirm={trash} onCancel={() => setConfirm(null)} />
      ) : null}
    </div>
  );
}
