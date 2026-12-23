/** note-view — le bloc Note : la note du ticket de la branche, à jour pendant
 *  que l'agent l'écrit. Rendue (MarkdownView) : ses rubriques `##` se replient,
 *  une coche les dit lues (par note et par titre, gardées pour la session) ; les
 *  marques de « Ce que ça ne doit pas faire » en pastilles ; 💬 cite un bloc ou
 *  sa sélection dans le champ. Ce qui a changé depuis la note de référence
 *  (note.before) a un liseré vert, ce qui en a été retiré est barré à sa place ;
 *  « Vu » fait de la note actuelle la référence. *Modifier* ouvre l'éditeur
 *  (NoteEditor) sur la modification gardée (useFileDraft) ; *Fermer* la garde.
 *  Le passage dont on parle (Passages) est encadré, sa rubrique ouverte ; ceux que
 *  citent les questions en cours portent leur numéro, qui y mène.
 *  Pas de note : ce qui en donne une. Styles : note-view.css.
 *  Ne connaît pas : le pont (rappels passés), le disque. Utilisé par : vibe-coder. */
import { useContext, useEffect, useMemo, useRef } from 'react';
import { changedLines, lineDiff, noteMarks, noteSections, parseMarkdown, passageLine, placeRemoved, quotedIn, removedGroups, withoutMarks, type Mark, type Strings } from 'core/vibecoder';
import { ui } from 'shared/guide';
import type { VibeLang, VibeNote, VibeView } from 'technicals/bridge';
import type { VibeActs } from './acts';
import { DraftFoot, useFileDraft, type Drafts } from './file-draft';
import { Icon, IconButton } from './icons';
import { useKept } from './kept-scope';
import { MarkdownView } from './markdown-view';
import { NoteEditor } from './note-editor';
import { Passages, type Shown } from './passages';
import './note-view.css';

const fr = {
  changes: 'Changée depuis votre dernière relecture',
  added: 'lignes ajoutées ou changées',
  removed: 'lignes retirées',
  edit: 'Modifier',
  editTitle: 'Modifier la note ici (Fermer garde la modification)',
  seen: 'Vu',
  seenTitle: 'Ne plus surligner : la note actuelle devient la référence',
  marks: {
    invariant: 'Critique et invisible à l\'écran : un test d\'invariant, protégé',
    variant: 'Un test ordinaire (variant) suffit',
    review: 'Vu en review',
    structure: 'Garanti par la structure du code',
  } as Record<Mark, string>,
  none: 'Pas encore de note pour cette branche',
  noneText: 'Dites à l\'agent ce que vous voulez : il pose ses questions, puis écrit la note dans le dépôt.',
  write: 'Écrire la note',
  question: (n: number) => `La question ${n} parle de ce passage : la voir`,
};
const S: Record<VibeLang, typeof fr> = {
  fr,
  en: {
    changes: 'Changed since your last review',
    added: 'lines added or changed',
    removed: 'lines removed',
    edit: 'Edit',
    editTitle: 'Edit the note here (Close keeps the change)',
    seen: 'Seen',
    seenTitle: 'Stop highlighting: the current note becomes the reference',
    marks: {
      invariant: 'Critical and invisible on screen: a protected invariant test',
      variant: 'An ordinary test (variant) is enough',
      review: 'Checked in review',
      structure: 'Guaranteed by the code\'s structure',
    },
    none: 'No note for this branch yet',
    noneText: 'Tell the agent what you want: it asks its questions, then writes the note in the repository.',
    write: 'Write the note',
    question: (n) => `Question ${n} is about this passage: see it`,
  },
};

type Props = { view: VibeView; t: Strings; act: VibeActs };

export function NoteView({ view, t, act }: Props) {
  const s = S[view.lang];
  if (view.note) return <Note key={view.note.path} note={view.note} s={s} t={t} act={act} />;
  return (
    <div className="vc-invite">
      <div><b>{s.none}</b>{s.noneText}</div>
      <button type="button" className="vc-run" {...ui('note.write')} data-tone="accent" title={t.skills.note[1]} onClick={() => act.skill('note')}>{s.write}</button>
    </div>
  );
}

function Note({ note, s, t, act }: { note: VibeNote; s: typeof fr; t: Strings; act: VibeActs }) {
  const { path, text, before } = note;
  const [editing, setEditing] = useKept('editing', false);
  const d = useFileDraft(note, act.saveNote, useKept<Drafts>('drafts', {}));
  const name = path.lastIndexOf('/') + 1;

  // Les retraits et les comptes : la note du disque ; le liseré et les pastilles suivent le texte affiché.
  const diff = useMemo(() => (before === null ? [] : lineDiff(before, text)), [before, text]);
  const gone = useMemo(() => removedGroups(diff), [diff]);
  const places = useMemo(() => placeRemoved(gone, parseMarkdown(text), text), [gone, text]);
  const added = changedLines(diff).size;
  const removed = diff.filter((l) => l.kind === 'removed').length;
  const shown = editing ? d.text : text;
  const changed = useMemo(() => (before === null ? undefined : changedLines(lineDiff(before, shown))), [before, shown]);
  const marks = useMemo(() => noteMarks(shown), [shown]);
  const rendered = useMemo(() => withoutMarks(text, noteMarks(text)), [text]);

  // Le passage montré, et ceux que citent les questions en cours (ligne → leurs numéros).
  const { shown: passage, questions, toQuestion } = useContext(Passages);
  const here = useMemo(() => (passage ? passageLine(text, passage.quote) : null), [text, passage]);
  const asked = useMemo(() => {
    const out = new Map<number, number[]>();
    questions.forEach((q, i) => {
      const said = quotedIn(text, q);
      const line = said && passageLine(text, said);
      if (typeof line === 'number') out.set(line, [...(out.get(line) ?? []), i + 1]);
    });
    return out;
  }, [text, questions]);

  // Les rubriques : une que l'utilisateur n'a pas touchée suit noteSections, donc s'ouvre quand un changement y arrive.
  const [toggled, setToggled] = useKept<Record<string, boolean>>('sections', {});
  const [read, setRead] = useKept<Record<string, boolean>>('read', {});
  const keyOf = (title: string) => `${path}\n${title}`;
  // un retrait suit la ligne d'avant : il ouvre sa rubrique
  const sections = useMemo(() => noteSections(text, [...changedLines(diff), ...gone.map((g) => Math.max(0, g.at - 1)), ...asked.keys()]), [text, diff, gone, asked]);
  const open = new Set(sections.filter((x) => toggled[keyOf(x.title)] ?? x.open).map((x) => x.title));

  // Chaque demande de passage, une fois : l'éditeur quitté, la rubrique ouverte, puis le passage amené à l'écran.
  const card = useRef<HTMLElement>(null);
  const [met, setMet] = useKept<Shown | null>('passage', null);
  const holds = here === null ? undefined : sections.find((x) => here > x.line && here < x.end)?.title;
  useEffect(() => {
    if (here === null || met === passage) return;
    setMet(passage);
    setEditing(false);
    if (holds) setToggled((o) => ({ ...o, [keyOf(holds)]: true }));
  }, [passage, met, here, holds]);
  const last = useRef(met);   // le bloc revenu garde son défilement
  useEffect(() => {
    if (last.current !== met) card.current?.querySelector('[data-here]')?.scrollIntoView?.({ block: 'center' });
    last.current = met;
  }, [met]);

  return (
    <section className="vc-card vc-note" ref={card}>
      <div className="vc-card-head">
        <span className="vc-note-path vc-mono" title={path}><span>{path.slice(0, name)}</span><b>{path.slice(name)}</b></span>
        <IconButton icon="open" label={t.openTitle} onClick={() => act.open('n')} />
        <button type="button" className="vc-mini vc-note-edit" {...ui('note.edit')} aria-pressed={editing} title={editing ? undefined : s.editTitle}
          onClick={() => setEditing(!editing)}>{editing ? t.close : s.edit}</button>
      </div>
      {added || removed ? (
        <div className="vc-note-changes" role="status">
          <span className="vc-note-pulse" aria-hidden="true" />
          <span className="vc-note-what">
            {s.changes}
            {added ? <span className="vc-note-n" data-kind="added" title={s.added}>{`+${added}`}</span> : null}
            {removed ? <span className="vc-note-n" data-kind="removed" title={s.removed}>{`−${removed}`}</span> : null}
          </span>
          <button type="button" className="vc-mini" {...ui('note.seen')} title={s.seenTitle} onClick={() => act.set({ seen: true })}><Icon name="ok" />{s.seen}</button>
        </div>
      ) : null}
      <div className="vc-card-body">
        {editing ? (
          <>
            <NoteEditor text={d.text} changed={changed} tags={[...marks].map(([line, m]) => ({ line, text: m, title: s.marks[m], cls: `vc-mn vc-mn-${m}` }))}
              onChange={d.change} onSave={d.save} onQuote={act.quote} quoteLabel={t.quote} onOpenLink={act.openLink} />
            <DraftFoot d={d} t={t} />
          </>
        ) : (
          <MarkdownView md={rendered} t={t} onOpenLink={act.openLink} onQuote={act.quote} changed={changed}
            removed={places} here={here}
            pin={(line) => asked.get(line)?.map((n) => <button key={n} type="button" className="vc-pin" title={s.question(n)} aria-label={s.question(n)} onClick={() => toQuestion(n)}>{n}</button>)}
            tag={(line) => { const m = marks.get(line); return m ? <span className={`vc-mn vc-mn-${m}`} title={s.marks[m]}>{m}</span> : null; }}
            folding={{
              sections, open, read: new Set(sections.filter((x) => read[keyOf(x.title)]).map((x) => x.title)),
              onToggle: (title) => setToggled((o) => ({ ...o, [keyOf(title)]: !open.has(title) })),
              onRead: (title) => setRead((o) => ({ ...o, [keyOf(title)]: !o[keyOf(title)] })),
            }} />
        )}
      </div>
    </section>
  );
}
