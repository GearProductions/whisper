/** note-view — l'étape Note : la note du ticket, à jour pendant que l'agent
 *  l'écrit, rendue d'emblée (MarkdownView, sans attendre le texte suivi).
 *  Créer : *Modifier* ouvre l'édition, mise en forme au fil de la frappe
 *  (NoteEditor), ou Brut, le Markdown en texte (DraftEditor) ; la note est
 *  alors suivie par son id (act.follow('n') ; *Fermer* ou le changement
 *  d'étape, par vibe-coder, cessent de la suivre) ; la modification gardée
 *  (drafts : *Fermer* ne la jette pas), Ctrl+S, Enregistrer, Abandonner :
 *  useFileDraft, DraftFoot et DraftEditor (file-draft), grisés si note.locked
 *  (le motif en titre) ; avant le premier texte poussé, rendue en lecture.
 *  Relire : rendue, en lecture ; les remarques du brouillon sur la note sont
 *  sous son en-tête, celles d'un passage sous lui, grisées (DraftRemarks,
 *  remarksAt : crayon, croix), de même celles d'un bloc ; *Poser une question
 *  à l'agent*, à côté du 💬 (onAsk), cite le passage dans le champ (prefill, rien
 *  n'est envoyé) ; sur « À revoir », le bouton de
 *  remarque ouvre la zone, qui ne s'ouvre pas d'elle-même. Ce qui a changé
 *  depuis la note de référence (note.before : posée par le principal, changée par Vu ou la validation)
 *  a un liseré vert, et ce qui en a été retiré est rendu à sa place, barré en rouge, en lecture seule
 *  (removedGroups, placeRemoved d'après la note actuelle, MarkdownView removed ; en mode rendu seulement, disparu avec Vu ou
 *  la validation), « Changée depuis votre dernière relecture » ; « Voir les
 *  modifications » montre le diff brut, retraits compris, replié autour des
 *  changements (DiffView) ; « Vu » (Icon ok + texte) repart de la note actuelle. Les lignes de « Ce que ça
 *  ne doit pas faire » portent leur marque en pastille (variant : un bleu plus clair que invariant, même
 *  famille, dans les deux thèmes). Venue d'un cas d'invariant (noteFocus) : dans son affichage courant
 *  (rendue : MarkdownView focus ; Modifier : NoteEditor focus ; Brut : DraftEditor at), défilée à cette
 *  ligne (mustNotLine) et mise en évidence ; plus dans la note, ou le diff affiché : en haut, rien de mis
 *  en évidence ; puis goToNote(null). 💬 sur un bloc le cite
 *  dans le champ (Relire : il ouvre sous le bloc une zone de commentaire, pour
 *  le brouillon de revue ; ✗ sur la note aussi, sous son en-tête). En tête :
 *  son chemin, Ouvrir (IconButton open), Modifier ou Fermer et Brut (Créer), sa validation (Créer : Vérifier, puis Valider la note ou
 *  Revalider, deux boutons ; la course design-check en cours ou en attente à côté de Vérifier :
 *  d'après view.runs et view.queued, son ⏹ par act.runOp ; Relire : Valider ou À revoir).
 *  Au-dessus, Créer : les questions ouvertes (questions-view) ; Relire : la
 *  relecture de la note par l'agent (sans bouton). Pas de note : ce qu'il faut
 *  faire pour en avoir une. Styles : note-view.css.
 *  Le contrôle en trois points (note 0.16.0-controle-en-trois-points) : en créateur, deux gestes (MarkControl).
 *  Vérifier lance la vérification de conception (act.run('design-check')) et ne valide rien ; ses suggestions sont au
 *  questionnaire au-dessus. Valider la note (act.mark('note', 'ok')) n'est montré que si la dernière vérification
 *  n'a rien trouvé (note.verified, passé à MarkControl), et ne lance aucune vérification ; la note modifiée depuis
 *  cette vérification ('edited') : MarkControl le dit, Valider la note reste.
 *  L'écran de l'essentiel (note 0.16.0-ecran-essentiel), en créateur : pas de note, une phrase (« Demandez la note à l'agent, dans la
 *  conversation »), sans bouton Rédiger la note ni Nouvelle demande (elles restent lançables par la CLI) ; restent Vérifier, Valider la note, le
 *  questionnaire, Modifier (la note reste modifiable à l'écran : le document de l'utilisateur) et 💬 sur une ligne.
 *  La revue essentielle (note 0.16.0-revue-essentielle), en relecteur : la relecture de la note par l'agent
 *  (pr-<n>-note.md) reste au-dessus de la note, sans bouton à elle — ni Relire la note, ni Relancer (Préparer la revue,
 *  au fil d'Ariane, la lance ; la CLI aussi) ; pas encore de relecture : rien à sa place. Juger la note (Valider, À
 *  revoir, les remarques sur ses lignes, Poser une question à l'agent) : inchangé.
 *  Une lecture guidée (note 0.16.0-liste-a-faire), la note rendue en lecture seulement : ses rubriques `##` se
 *  replient (noteSections, MarkdownView folding) ; ouvertes au départ, celles de l'utilisateur et celles qui portent
 *  une ligne signalée (changée, retirée, remarquée au brouillon, venue d'un cas d'invariant) ; les autres fermées.
 *  L'état replié et la coche « lue », par titre, gardés pour la session (useKept), jamais écrits ni envoyés.
 *  Modifier et Brut montrent la note entière. Le corps de la carte : environ 70 caractères par ligne au plus.
 *  Ne connaît pas : le pont (rappels passés), le disque. Utilisé par : step-views. */
import { useEffect, useMemo, useState } from 'react';
import { blockQuotes, changedLines, excerpt, fileParts, isLive, lineDiff, mustNotLine, mustNotTags, noteSections, parseMarkdown, placeRemoved, remark, remarksAt, removedGroups } from 'core/vibecoder';
import type { MustNotMark, VibeLang } from 'technicals/bridge';
import { CommentBox } from './comment-box';
import { DraftRemarks } from './draft-remarks';
import { DiffView } from './diff-view';
import { DraftEditor, DraftFoot, useFileDraft } from './file-draft';
import { MarkdownView } from './markdown-view';
import { NoteEditor } from './note-editor';
import { QuestionsView } from './questions-view';
import { Invite, OutputCard, StepHead } from './step-parts';
import type { StepProps } from './step-views';
import { Icon, IconButton } from './icons';
import { useKept } from './kept-scope';
import { MarkControl } from './validation';
import './note-view.css';

const fr = {
  changes: 'Changée depuis votre dernière relecture',
  added: 'lignes ajoutées ou changées',
  removed: 'lignes retirées',
  showDiff: 'Voir les modifications',
  showNote: 'Voir la note',
  edit: 'Modifier',
  editTitle: 'Modifier la note ici (Fermer garde la modification)',
  raw: 'Brut',
  rendered: 'Rendu',
  rawTitle: 'Le Markdown tel qu\'il est dans le fichier',
  seen: 'Vu',
  seenTitle: 'Ne plus surligner : la note actuelle devient la référence',
  marks: {
    invariant: ['invariant', 'Critique et invisible à l\'écran : un test d\'invariant, protégé'],
    variant: ['variant', 'Un test ordinaire (variant) suffit'],
    review: ['review', 'Vu en review'],
    structure: ['structure', 'Garanti par la structure du code'],
    none: ['à classer', 'Sans marque : → invariant, variant, review ou structure ?'],
  } as Record<NonNullable<MustNotMark> | 'none', [string, string]>,
  noNote: 'Pas encore de note pour cette branche',
  noNoteText: ' Demandez la note à l\'agent, dans la conversation : il la rédige sous docs/tickets/ et pose à part ses questions ouvertes.',
  noNoteReview: 'Pas de note de ticket dans cette PR',
  noNoteReviewText: ' Une note se cherche sous docs/tickets/, d\'après la branche de la PR ; chargez d\'abord la PR à l\'étape PR.',
};
const S: Record<VibeLang, typeof fr> = {
  fr,
  en: {
    changes: 'Changed since your last review',
    added: 'lines added or changed',
    removed: 'lines removed',
    showDiff: 'Show the changes',
    showNote: 'Show the note',
    edit: 'Edit',
    editTitle: 'Edit the note here (Close keeps the change)',
    raw: 'Raw',
    rendered: 'Rendered',
    rawTitle: 'The Markdown as it is in the file',
    seen: 'Seen',
    seenTitle: 'Stop highlighting: the current note becomes the reference',
    marks: {
      invariant: ['invariant', 'Critical and invisible on screen: a protected invariant test'],
      variant: ['variant', 'An ordinary test (variant) is enough'],
      review: ['review', 'Checked in review'],
      structure: ['structure', 'Guaranteed by the code\'s structure'],
      none: ['unmarked', 'No mark: → invariant, variant, review or structure?'],
    },
    noNote: 'No note for this branch yet',
    noNoteText: ' Ask the agent for the note, in the conversation: it writes it under docs/tickets/ and asks its open questions apart.',
    noNoteReview: 'No ticket note in this PR',
    noNoteReviewText: ' A note is looked for under docs/tickets/, after the PR\'s branch; load the PR first, at the PR step.',
  },
};

export function NoteView(p: StepProps) {
  const { view, t, act, busy, answers, onAnswer } = p;
  const s = S[view.lang];
  const { note } = view;
  const review = view.flow === 'review';
  const [raw, setRaw] = useState(false);
  const [brut, setBrut] = useKept('brut', false); // gardé par agent et par étape (T-20)
  const before = note?.before ?? null, text = note?.text ?? '';
  const diff = useMemo(() => (before === null ? null : lineDiff(before, text)), [before, text]);

  // Créer : la note suivie, modifiable, une fois Modifier cliqué ; Fermer cesse de la suivre (la modification reste dans drafts).
  const [open, setOpen] = useState(false);
  const editable = !review && note && open ? note : null;
  useEffect(() => { if (editable) act.follow(editable.id); }, [editable?.id]);
  const toggle = () => { if (open) act.follow(null); setOpen(!open); };
  const locked = note?.locked ?? null;
  const d = useFileDraft(editable, p.code, locked, act.save, p.drafts);
  const editing = !!editable && d.text != null;
  // Les retraits depuis la référence, rendus à leur place : la note actuelle contre la référence, jamais le texte en édition.
  const removedAt = useMemo(() => (diff ? placeRemoved(removedGroups(diff), parseMarkdown(text), text) : undefined), [diff, text]);
  const shown = editing ? d.text! : text; // les pastilles et le liseré suivent le texte affiché
  const changed = useMemo(() => (before === null ? undefined : changedLines(lineDiff(before, shown))), [before, shown]);
  const tags = mustNotTags(shown, note?.mustNot ?? []);
  const output = review && view.pr ? view.outputs[`pr-${view.pr.number}-note.md`] : undefined;

  // 💬 : Créer, cité dans le champ ; Relire, une zone de commentaire sous le bloc, pour le brouillon de revue.
  const quote = !review && view.actions.some((a) => a.id === 'comment') ? (q: string) => act.prefill('comment', q) : undefined;
  const itemTarget = (q: string) => `note: ${excerpt(q, 80)}`;
  const comment = review ? (q: string, text: string) => act.draft({ add: remark(itemTarget(q), text) }) : undefined;
  // Relire, le bouton de remarque d'un « À revoir » : la zone de commentaire sous l'en-tête de la note.
  const [refusing, setRefusing] = useState(false);
  // Relire : les remarques du brouillon sur la note (sous l'en-tête), sur un bloc ou un élément de liste (sous lui).
  const onRemarks = { onDraft: act.draft, onOpenLink: act.openLink };
  const noteRemarks = review && note ? remarksAt(view.draft, 'note') : [];
  const remarksUnder = !review ? undefined : (q: string) => {
    const at = remarksAt(view.draft, itemTarget(q));
    return at.length ? <DraftRemarks remarks={at} t={t} {...onRemarks} /> : null;
  };
  const ask = review && view.actions.some((a) => a.id === 'comment') ? (q: string) => act.prefill('comment', q) : undefined;
  const tag = (line: number) => {
    if (!tags.has(line)) return null;
    const [label, title] = s.marks[tags.get(line) ?? 'none'];
    return <span className="vc-mn" data-mark={tags.get(line) ?? 'none'} title={title}>{label}</span>;
  };
  // Les pastilles : celles du rendu (vc-mn), la marque en classe (une gouttière ne pose pas data-mark).
  const editorTags = [...tags].map(([line, m]) => {
    const [label, title] = s.marks[m ?? 'none'];
    return { line, text: label, title, cls: `vc-mn vc-mn-${m ?? 'none'}` };
  });
  // Venue d'un cas : la ligne, dans l'affichage courant (le diff : aucune) ; gardée après goToNote(null), qui n'attend que l'arrivée.
  const [kept, setKept] = useState<string | null>(null);
  useEffect(() => { if (p.noteFocus != null) { setKept(p.noteFocus); p.goToNote?.(null); } }, [p.noteFocus]);
  const target = p.noteFocus ?? kept;
  const focus = (raw && diff) || target == null ? undefined : mustNotLine(shown, target) ?? undefined;
  // La note guidée : les lignes que l'écran signale ouvrent leur rubrique ; les choix de l'utilisateur (replié ou déplié,
  // lue) gardés par titre pour la session — une rubrique jamais touchée suit noteSections (open), donc s'ouvre si on la signale.
  // La clé : le chemin de la note et le titre, pour qu'une autre note (ou une Forme réécrite sous un autre fichier) ne reprenne pas l'état d'une rubrique de même titre.
  const [toggled, setToggled] = useKept<Record<string, boolean>>('sections', {});
  const [readTitles, setReadTitles] = useKept<Record<string, boolean>>('read', {});
  const keyOf = (title: string) => `${note?.path ?? ''}\n${title}`;
  const sections = useMemo(() => {
    const marked = new Set<number>(changed);
    if (diff) for (const g of removedGroups(diff)) marked.add(Math.max(0, g.at - 1));   // le retrait suit la ligne d'avant : sa rubrique
    if (review) for (const q of blockQuotes(text)) if (remarksAt(view.draft, itemTarget(q.text)).length) marked.add(q.line);
    if (focus !== undefined) marked.add(focus);
    const list = noteSections(text, marked);
    return { list, hit: focus === undefined ? undefined : list.find((x) => focus >= x.line && focus < x.end)?.title };
  }, [text, changed, diff, review, view.draft, focus]);
  // La ligne d'un cas d'invariant doit se voir : sa rubrique s'ouvre à l'arrivée, même repliée à la main avant
  // (les rubriques seulement changées ou remarquées gardent le choix de l'utilisateur).
  useEffect(() => {
    const k = sections.hit === undefined ? null : keyOf(sections.hit);
    if (k !== null && k in toggled) setToggled(({ [k]: _, ...o }) => o);
  }, [sections.hit, focus]);
  const openTitles = new Set(sections.list.filter((x) => toggled[keyOf(x.title)] ?? x.open).map((x) => x.title));
  const folding = {
    sections: sections.list, open: openTitles, read: new Set(sections.list.filter((x) => readTitles[keyOf(x.title)]).map((x) => x.title)),
    onToggle: (title: string) => setToggled((o) => ({ ...o, [keyOf(title)]: !openTitles.has(title) })),
    onRead: (title: string) => setReadTitles((o) => ({ ...o, [keyOf(title)]: !o[keyOf(title)] })),
  };
  // La vérification de conception : sa course en cours (isLive), ou en file.
  const dc = view.runs?.find((r) => r.id === 'design-check')?.state;
  const designRun = dc && isLive(dc) ? { state: dc as 'running' | 'asking' | 'stopped', onStop: () => act.runOp('design-check', 'stop') }
    : view.queued?.includes('design-check') ? { state: 'queued' as const } : undefined;
  const added = diff ? changedLines(diff).size : 0;
  const removed = diff ? diff.filter((l) => l.kind === 'removed').length : 0;

  return (
    <>
      <StepHead p={p} />
      {!review && view.questions.length ? <QuestionsView view={view} t={t} act={act} busy={busy} answers={answers} onAnswer={onAnswer} {...p.questions} /> : null}
      {output ? (
        <OutputCard title={t.outputs['pr-#-note.md']} file={`pr-${view.pr!.number}-note.md`} time={output.time} t={t}>
          <MarkdownView md={output.text} t={t} onOpenLink={act.openLink} onQuote={quote} onComment={comment} />
        </OutputCard>
      ) : null}
      {note ? (
        <section className="vc-card vc-note">
          <div className="vc-card-head">
            <span className="vc-note-file">📄</span>
            <span className="vc-note-path vc-mono" title={note.path}><span>{fileParts(note.path).dir}</span><b>{fileParts(note.path).name}</b></span>
            <IconButton icon="open" className="vc-note-open" label={t.openTitle} onClick={() => act.open(note.id)} />
            {!review ? (
              <button type="button" className="vc-mini" aria-pressed={open} title={open ? undefined : s.editTitle} onClick={toggle}>{open ? t.close : s.edit}</button>
            ) : null}
            {editing ? (
              <button type="button" className="vc-mini" aria-pressed={brut} title={s.rawTitle} onClick={() => setBrut(!brut)}>{brut ? s.rendered : s.raw}</button>
            ) : null}
            <span className="vc-note-mark"><MarkControl state={note.mark} review={review} lang={view.lang} onMark={(v) => act.mark('note', v)} onRemark={review ? () => setRefusing(true) : undefined}
              run={designRun} onCheck={review ? undefined : () => act.run('design-check')} verified={note.verified} /></span>
          </div>
          {refusing ? (
            <div className="vc-note-refuse">
              <CommentBox t={t} onCancel={() => setRefusing(false)}
                onSave={(text) => { act.draft({ add: remark('note', text) }); setRefusing(false); }} />
            </div>
          ) : null}
          {noteRemarks.length ? <div className="vc-note-refuse"><DraftRemarks remarks={noteRemarks} t={t} {...onRemarks} /></div> : null}
          {diff && (added || removed) ? (
            <div className="vc-note-changes" role="status">
              <span className="vc-note-pulse" aria-hidden="true" />
              <span className="vc-note-what">
                {s.changes}
                {added ? <span className="vc-note-n" data-kind="added" title={s.added}>{`+${added}`}</span> : null}
                {removed ? <span className="vc-note-n" data-kind="removed" title={s.removed}>{`−${removed}`}</span> : null}
              </span>
              <button type="button" className="vc-mini" aria-pressed={raw} onClick={() => setRaw(!raw)}>{raw ? s.showNote : s.showDiff}</button>
              <button type="button" className="vc-mini" title={s.seenTitle} onClick={() => { setRaw(false); act.set({ seen: true }); }}><Icon name="ok" />{s.seen}</button>
            </div>
          ) : null}
          <div className="vc-card-body">
            {raw && diff ? <DiffView diff={diff} lang={view.lang} />
              : editing && brut ? <DraftEditor d={d} file={note} locked={locked} t={t} at={focus === undefined ? undefined : focus + 1} />
              : editing ? (
                <>
                  <NoteEditor text={d.text!} locked={locked} changed={changed} tags={editorTags} focus={focus}
                    onChange={d.change} onSave={d.save} onQuote={quote} quoteLabel={t.quote} onOpenLink={act.openLink} />
                  <DraftFoot d={d} locked={locked} t={t} />
                </>
              )
              : editable && d.tooBig ? <div className="vc-empty">{t.tooBig}</div>
              : <MarkdownView md={note.text} t={t} onOpenLink={act.openLink} onQuote={quote} onComment={comment} changed={changed} tag={tag} focus={focus} onAsk={ask} blockEnd={remarksUnder} itemEnd={remarksUnder} removed={removedAt} folding={folding} />}
          </div>
        </section>
      ) : (
        <Invite title={review ? s.noNoteReview : s.noNote} text={review ? s.noNoteReviewText : s.noNoteText} />
      )}
    </>
  );
}
