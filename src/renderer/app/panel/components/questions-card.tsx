/** questions-card — les questions de l'agent, au bas du fil, à la place de la
 *  demande d'autorisation : toutes à la suite, numérotées, chacune avec ses
 *  réponses en cartes (une seule, ou plusieurs si la question le permet), une
 *  réponse libre (et son micro), et l'aperçu de la réponse survolée, sinon de la
 *  choisie, à côté quand la place le permet. *Envoyer les réponses* attend que
 *  chacune en ait une ; *Ignorer* refuse la demande. Ce qui est choisi est gardé
 *  par agent (useKept), pour cette demande. Une question qui cite la note mot pour
 *  mot a un bouton qui montre le passage (Passages).
 *  Aussi : le plan de l'agent (PlanCard), rendu, à approuver ou à refuser.
 *  Ne connaît pas : le pont (onAnswer dit si la réponse est partie).
 *  Utilisé par : thread. */
import { useContext, useMemo, useState } from 'react';
import { answerOf, answersOf, optionLabel, pickOf, toggle, write, type Pick, type Picks } from 'core/conversation';
import { quotedIn, type Strings } from 'core/vibecoder';
import type { Answers, Decision, Permission, Question } from 'technicals/bridge';
import { InlineMd, MarkdownView, Passages, PromptField, useKept } from 'app/panel/vibecoder';
import './questions-card.css';

type Common = { t: Strings; onOpenLink(url: string): void; onAnswer(d: Decision, answers?: Answers): boolean };

export function QuestionsCard({ permission, t, onOpenLink, onAnswer }: Common & { permission: Permission & { questions: Question[] } }) {
  const { key, questions } = permission;
  const [kept, setKept] = useKept<{ key: number; picks: Picks }>('questions', { key, picks: {} });
  const [answered, setAnswered] = useState(false);
  const picks = kept.key === key ? kept.picks : {};
  const q = t.questions;
  const done = questions.filter((x) => answerOf(pickOf(picks, x))).length;
  const answers = answersOf(questions, picks);
  const say = (d: Decision, a?: Answers) => { if (onAnswer(d, a)) setAnswered(true); };
  return (
    <article className="vc-questions" aria-label={q.title(questions.length)}>
      <div className="vc-q-title">{q.title(questions.length)}</div>
      {questions.map((x, i) => (
        <QuestionView key={i} n={i + 1} q={x} pick={pickOf(picks, x)} t={t} onOpenLink={onOpenLink}
          onPick={(p) => setKept((k) => ({ key, picks: { ...(k.key === key ? k.picks : {}), [x.question]: p } }))} />
      ))}
      <div className="vc-q-foot">
        <span className="vc-q-count" title={q.countTitle} data-all={done === questions.length || undefined}>{q.count(done, questions.length)}</span>
        <button type="button" className="vc-run" data-tone="ghost" title={q.skipTitle} disabled={answered} onClick={() => say('deny')}>{q.skip}</button>
        <button type="button" className="vc-run" data-tone="accent" title={answers ? undefined : q.missing} disabled={answered || !answers}
          onClick={() => say('allow', answers!)}>{q.send}</button>
      </div>
    </article>
  );
}

type QuestionProps = { n: number; q: Question; pick: Pick; t: Strings; onOpenLink(url: string): void; onPick(p: Pick): void };

function QuestionView({ n, q, pick, t, onOpenLink, onPick }: QuestionProps) {
  const [over, setOver] = useState<string | null>(null);   // la réponse survolée, ou au clavier
  const { note, quote, show } = useContext(Passages);
  const cited = useMemo(() => note && quotedIn(note, q.question), [note, q.question]);
  const md = (text: string) => <InlineMd text={text} t={t} onOpenLink={onOpenLink} />;
  const previewOf = (label: string | null | undefined) => q.options.find((o) => o.label === label)?.preview;
  const preview = previewOf(over) ?? previewOf(pick.labels.at(-1)) ?? q.options.find((o) => o.preview)?.preview;
  return (
    <section className="vc-q" data-answered={!!answerOf(pick) || undefined}>
      <div className="vc-q-head">
        <span className="vc-q-n">{n}</span>
        <h3>{md(q.question)}</h3>
        {q.header ? <span className="vc-q-tag">{q.header}</span> : null}
        <span className="vc-q-check" aria-hidden="true">✓</span>
      </div>
      {cited ? (
        <button type="button" className="vc-mini vc-q-note" title={t.questions.inNoteTitle} aria-pressed={quote === cited}
          onClick={() => show(quote === cited ? null : cited)}>{t.questions.inNote}</button>
      ) : null}
      <div className="vc-q-body" data-preview={preview ? true : undefined}>
        <div className="vc-q-options" role={q.multiSelect ? 'group' : 'radiogroup'} aria-label={q.question} onMouseLeave={() => setOver(null)}>
          {q.options.map((o) => {
            const { text, recommended } = optionLabel(o.label);
            return (
              <button key={o.label} type="button" className="vc-q-opt" role={q.multiSelect ? 'checkbox' : 'radio'} aria-checked={pick.labels.includes(o.label)}
                onClick={() => onPick(toggle(q, pick, o.label))} onMouseEnter={() => setOver(o.label)} onFocus={() => setOver(o.label)} onBlur={() => setOver(null)}>
                <span className="vc-q-mark" aria-hidden="true" />
                <span className="vc-q-said">
                  <span className="vc-q-label"><strong>{md(text)}</strong>{recommended ? <span className="vc-q-rec">{t.questions.recommended}</span> : null}</span>
                  {o.description ? <span className="vc-q-desc">{md(o.description)}</span> : null}
                </span>
              </button>
            );
          })}
        </div>
        {preview ? <div className="vc-q-preview scroll"><MarkdownView md={drawn(preview)} t={t} onOpenLink={onOpenLink} /></div> : null}
      </div>
      {q.multiSelect ? <span className="vc-q-several">{t.questions.several}</span> : null}
      <PromptField t={t} text={pick.free} setText={(free) => onPick(write(q, pick, free))} placeholder={t.questions.other} />
    </section>
  );
}

// Un dessin en caractères (maquette, schéma) sans clôture de code : gardé tel quel.
const drawn = (md: string) => (/[─-▟]/.test(md) && !md.includes('```') ? `\`\`\`\n${md}\n\`\`\`` : md);

export function PlanCard({ plan, t, onOpenLink, onAnswer }: Common & { plan: string }) {
  const [answered, setAnswered] = useState(false);
  const say = (d: Decision) => { if (onAnswer(d)) setAnswered(true); };
  return (
    <article className="vc-questions" aria-label={t.plan.title}>
      <div className="vc-q-title">{t.plan.title}</div>
      <MarkdownView md={plan} t={t} onOpenLink={onOpenLink} />
      <div className="vc-q-foot">
        <button type="button" className="vc-run" data-tone="ghost" disabled={answered} onClick={() => say('deny')}>{t.plan.refuse}</button>
        <button type="button" className="vc-run" data-tone="accent" disabled={answered} onClick={() => say('allow')}>{t.plan.approve}</button>
      </div>
    </article>
  );
}
