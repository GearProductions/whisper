/** questions-view — les questions ouvertes de l'agent, au-dessus de la note
 *  (Créer) : une carte par question, numérotée, son badge d'importance à côté (q.level : important en
 *  couleur d'accent, secondaire en retrait ; sans niveau, aucun) ; ses réponses proposées en
 *  pastilles (une seule choisie, un second clic la retire ; en InlineMd, jamais en HTML), « Conseille-moi »,
 *  « Je te laisse trancher », et une précision libre (un PromptField : Joindre et le micro, sans
 *  Envoyer). « Envoyer les
 *  réponses » les envoie en une fois, une par question dans leur ordre (une
 *  sans réponse : le principal écrit « (pas de réponse) »). Les réponses en
 *  cours sont tenues par vibe-coder : elles survivent à un changement
 *  d'onglet, et le bouton de la prochaine étape envoie les mêmes. Les pièces jointes sont celles du
 *  questionnaire entier (StepPieces, tenues par l'appelant) : une seule liste, montrée dans le champ de
 *  chaque question (Joindre, coller ou déposer partout y ajoute) et envoyée avec « Envoyer les réponses ».
 *  Allégé (note 0.16.0-interface-lecture) : les questions restent à la suite, chacune compacte — son titre court sur
 *  une ligne (q.title, sinon q.text) et son badge ; son contexte (q.context) replié derrière un bouton Contexte, qui
 *  se déplie en glissant (aucun contexte : pas de bouton) ; ses réponses en boutons courts (optionLabel : le libellé en
 *  gras ; la marque recommandé visible sur celle que retient q.recommended ; sans libellé : la réponse entière), le texte complet
 *  dans une infobulle du thème (.vc-q-tip, en Markdown aéré : tipMarkdown puis MarkdownView ; jamais l'infobulle native :
 *  texte brut, illisible) : au survol après une
 *  courte pause, elle reste ouverte tant que la souris est sur le déclencheur ou sur elle ; un clic sur le titre ou une réponse
 *  l'épingle (choisir une réponse montre donc son texte entier), un second clic, Échap ou un clic hors de la question la ferme ;
 *  son texte se sélectionne et se copie (hors du bouton, une seule à la fois par question) ; Conseille-moi
 *  et Je te laisse trancher ; un champ « Autre » discret (la précision libre) ; une coche qui apparaît quand elle est
 *  répondue. Une barre d'envoi : la progression (« 1 / 2 ») et Envoyer les réponses. Une .vc-q par question et son
 *  data-answered restent (Express+ les lit, F-103). Ce qui part ne change pas : la ligne entière choisie (answersOf).
 *  Ne connaît pas : le pont (rappels passés). Utilisé par : note-view. */
import { useEffect, useRef, useState } from 'react';
import { answersOf, optionLabel, tipMarkdown, type Answer, type Answers, type Strings } from 'core/vibecoder';
import type { VibeLang, VibeQuestion, VibeView } from 'technicals/bridge';
import { InlineMd, MarkdownView } from './markdown-view';
import type { VibeActs } from './step-views';
import { PromptField } from './prompt-field';
import { Run, type StepPieces } from './step-parts';
import './questions-view.css';

const fr = {
  title: (n: number) => (n > 1 ? `${n} questions ouvertes` : 'Une question ouverte'),
  help: 'Une réponse par question ; une précision s\'y ajoute.',
  advise: 'Conseille-moi',
  adviseTitle: 'L\'agent donne son conseil et garde la question',
  decide: 'Je te laisse trancher',
  decideTitle: 'L\'agent choisit, et dit ce qu\'il a choisi',
  free: 'Autre…',
  recommended: 'recommandé',
  count: (n: number, of: number) => `${n} / ${of}`,
  countTitle: 'questions répondues',
  none: 'aucune réponse',
};
const S: Record<VibeLang, typeof fr> = {
  fr,
  en: {
    title: (n) => (n > 1 ? `${n} open questions` : 'One open question'),
    help: 'One answer per question; a detail is added to it.',
    advise: 'Advise me',
    adviseTitle: 'The agent gives its advice and keeps the question',
    decide: 'Your call',
    decideTitle: 'The agent decides, and says what it chose',
    free: 'Other…',
    recommended: 'recommended',
    count: (n, of) => `${n} / ${of}`,
    countTitle: 'questions answered',
    none: 'no answer',
  },
};

type Props = { view: VibeView; t: Strings; act: VibeActs; busy: boolean; answers: Answers; onAnswer(question: string, a: Answer): void } & StepPieces;

export function QuestionsView({ view, t, act, busy, answers, onAnswer, pieces, onRemove, onAttach, onFiles }: Props) {
  const s = S[view.lang];
  const texts = answersOf(view.questions, answers, view.lang);
  const given = texts.filter(Boolean).length;
  const send = view.actions.find((a) => a.id === 'answers');
  return (
    <section className="vc-questions" aria-label={s.title(view.questions.length)}>
      <div className="vc-q-head">
        <span className="vc-q-title">{s.title(view.questions.length)}</span>
        <span className="vc-q-help">{s.help}</span>
      </div>
      {view.questions.map((q) => (
        <Question key={q.text} q={q} a={Object.hasOwn(answers, q.text) ? answers[q.text] : undefined} s={s} t={t} act={act}
          pieces={{ pieces, onRemove, onAttach, onFiles }} onChange={(a) => onAnswer(q.text, a)} />
      ))}
      <div className="vc-q-send">
        <span className="vc-q-count" title={s.countTitle} data-all={given === texts.length || undefined}>{s.count(given, texts.length)}</span>
        <Run a={send && (given ? send : { ...send, disabled: send.disabled || s.none })} busy={busy} tone="accent"
          onRun={() => act.run('answers', { answers: texts })} />
      </div>
    </section>
  );
}

/** Ce qu'une infobulle montre : le titre (son texte entier), une réponse (son rang), Conseille-moi, Je te laisse trancher. */
type TipKey = 'q' | number | 'advise' | 'decide';
const OPEN_MS = 350;
const CLOSE_MS = 200;

/** L'infobulle d'une question : ouverte au survol (après OPEN_MS ; gardée tant que la souris est sur le déclencheur ou
 *  sur elle, CLOSE_MS pour passer de l'un à l'autre), épinglée au clic ; Échap ou un clic hors de `box` ferme l'épinglée. */
function useTip() {
  const [tip, setTip] = useState<{ key: TipKey; pinned: boolean } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const box = useRef<HTMLDivElement>(null);
  const later = (f: () => void, ms: number) => { window.clearTimeout(timer.current); timer.current = window.setTimeout(f, ms); };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!tip?.pinned) return;
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setTip(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setTip(null); };
    document.addEventListener('mousedown', out);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, [tip?.pinned]);
  const leave = () => later(() => setTip((x) => (x?.pinned ? x : null)), CLOSE_MS);
  return {
    tip, box,
    hover: (key: TipKey) => ({ onMouseEnter: () => later(() => setTip((x) => (x?.pinned ? x : { key, pinned: false })), OPEN_MS), onMouseLeave: leave }),
    keep: { onMouseEnter: () => window.clearTimeout(timer.current), onMouseLeave: leave },
    close: () => { window.clearTimeout(timer.current); setTip(null); },
    pin: (key: TipKey) => { window.clearTimeout(timer.current); setTip((x) => (x?.pinned && x.key === key ? null : { key, pinned: true })); },
  };
}

type QuestionProps = { q: VibeQuestion; a: Answer | undefined; s: typeof fr; t: Strings; act: VibeActs; pieces: StepPieces; onChange(a: Answer): void };

function Question({ q, a, s, t, act, pieces, onChange }: QuestionProps) {
  const [open, setOpen] = useState(false);
  const choice = a?.choice ?? null;
  const free = a?.free ?? '';
  const pick = (c: Answer['choice']) => onChange({ choice: c === choice ? null : c, free });
  const md = (text: string) => <InlineMd text={text} t={t} onOpenLink={act.openLink} />;
  const { tip, box, hover, keep, pin, close } = useTip();
  const tipText = (k: TipKey) => (k === 'q' ? q.text : k === 'advise' ? s.adviseTitle : k === 'decide' ? s.decideTitle : q.options[k]);
  const card = (shown: boolean) => tip && shown && (
    <div className="vc-q-tip" role="tooltip" data-pinned={tip.pinned || undefined} {...keep}>
      <MarkdownView md={tipMarkdown(tipText(tip.key))} t={t} onOpenLink={act.openLink} />
    </div>
  );
  /** Une réponse : la choisir et épingler son texte entier ; sans libellé (déjà entière à l'écran), pas d'infobulle. */
  const option = (c: Exclude<TipKey, 'q'>, full: boolean) => ({
    ...(full ? hover(c) : {}),
    onClick: () => { pick(c); if (full) pin(c); else close(); },
  });
  return (
    <div className="vc-q" ref={box} data-answered={choice !== null || !!free.trim() || undefined}>
      <div className="vc-q-text"><span className="vc-q-n">{q.n}</span>
        <button type="button" className="vc-q-name" aria-expanded={tip?.key === 'q' && tip.pinned} {...hover('q')} onClick={() => pin('q')}>{md(q.title || q.text)}</button>
        {q.level && <span className="vc-q-level" data-level={q.level}>{t.levels[q.level]}</span>}
        {q.context && <button type="button" className="vc-q-ctx" aria-expanded={open} onClick={() => setOpen(!open)}>{t.context}</button>}
        <span className="vc-q-check" aria-hidden="true">✓</span>{card(tip?.key === 'q')}</div>
      {open && q.context && <div className="vc-q-context"><p>{md(q.context)}</p></div>}
      <div className="vc-q-options" role="group" aria-label={q.title || q.text}>
        {q.options.map((o, i) => {
          const label = optionLabel(o);
          return (
            <button key={i} type="button" className="vc-q-opt" aria-pressed={choice === i} {...option(i, !!label)}>
              {label ? <><strong>{md(label)}</strong>{q.recommended === i && <span className="vc-q-rec">{s.recommended}</span>}</> : md(o)}
            </button>
          );
        })}
        <button type="button" className="vc-q-opt vc-q-alt" aria-pressed={choice === 'advise'} {...option('advise', true)}>
          {s.advise}
        </button>
        <button type="button" className="vc-q-opt vc-q-alt" aria-pressed={choice === 'decide'} {...option('decide', true)}>
          {s.decide}
        </button>
        {card(tip?.key !== 'q')}
      </div>
      <div className="vc-q-free">
        <PromptField t={t} text={free} setText={(v) => onChange({ choice, free: v.slice(0, 1500) })} placeholder={s.free} {...pieces} />
      </div>
    </div>
  );
}
