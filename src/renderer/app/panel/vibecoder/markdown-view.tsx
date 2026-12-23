/** markdown-view — un texte Markdown rendu (la note, un artefact, un message de
 *  l'agent, un plan) : les blocs de parseMarkdown en éléments, jamais en HTML ;
 *  un lien ne navigue pas : onOpenLink. Avec onQuote, un 💬 au survol de chaque
 *  bloc et de chaque élément de liste cite son texte (blockQuotes), ou ce qui y
 *  est sélectionné. changed (des lignes du texte, depuis 0) : un liseré sur ce
 *  qui les contient ; tag : une pastille devant l'élément de liste d'une ligne ;
 *  removed (placeRemoved) : ce qui a été retiré, rendu à sa place, barré, en
 *  lecture seule ; folding : chaque rubrique `##` se replie sur son titre et son
 *  résumé, avec une coche « lue » ; here : le bloc ou l'élément de cette ligne est
 *  montré (data-here) ; pin : une marque devant celui d'une ligne.
 *  InlineMd : un texte d'une ligne.
 *  Ne connaît pas : le pont (rappels passés).
 *  Utilisé par : note-view, artifacts-view ; components (thread, questions-card). */
import { Fragment, useMemo, type ReactNode } from 'react';
import { blockQuotes, parseInline, parseMarkdown, type Block, type Inline, type NoteSection, type RemovedPlaces, type Strings } from 'core/vibecoder';
import { Icon } from './icons';

type Ctx = {
  t: Strings;
  onOpenLink(url: string): void;
  onQuote?(text: string): void;
  changed?: Set<number>;           // lignes ajoutées ou changées (depuis 0)
  removed?: RemovedPlaces;         // les lignes retirées, rendues à part et barrées, devant ce qui les suit
  tag?(line: number): ReactNode;   // devant le texte de l'élément de liste qui commence à cette ligne
  folding?: Folding;               // les rubriques `##` repliables (la note rendue)
  here?: number | null;            // la ligne du passage montré
  pin?(line: number): ReactNode;   // devant le bloc ou l'élément qui commence à cette ligne
};

// Les rubriques repliables : sections (noteSections) ; open, les titres ouverts ; read, ceux cochés lus.
export type Folding = {
  sections: NoteSection[];
  open: Set<string>;
  read: Set<string>;
  onToggle(title: string): void;
  onRead(title: string): void;
};

// Ce que cite le 💬 du bloc ou de l'élément qui commence à une ligne (depuis 0).
// ponytail: une ligne, un texte — une citation ou un élément qui s'ouvre sur une
// liste (« > - a », « - - a ») prend le texte de son élément ; clé plus fine si gênant.
type Quotes = Map<number, string>;

export function MarkdownView({ md, ...given }: Ctx & { md: string }) {
  const blocks = useMemo(() => parseMarkdown(md), [md]);
  const quotes = useMemo<Quotes>(() => new Map(blockQuotes(md).map((q) => [q.line, q.text])), [md]);
  const ctx: Full = { ...given, quotes };
  const sections = given.folding?.sections ?? [];
  const isOpen = (k: number) => given.folding!.open.has(sections[k].title);
  return (
    <div className="vc-md">
      {blocks.map((b, i) => {
        const end = blocks[i + 1]?.line ?? Infinity;
        const k = sections.findIndex((s) => b.line >= s.line && b.line < s.end);
        const head = k >= 0 && sections[k].line === b.line;
        if (k >= 0 && !head && !isOpen(k)) return null;   // le corps d'une rubrique fermée
        // un retrait devant un titre de rubrique clôt la précédente : caché avec elle
        const shown = head ? k === 0 || isOpen(k - 1) : true;
        return (
          <Fragment key={i}>
            {b.kind === 'list' || !shown ? null : <Removed md={ctx.removed?.before.get(b.line)} ctx={ctx} />}
            {b.kind === 'list' || b.kind === 'rule' ? <BlockView b={b} end={end} ctx={ctx} /> : (
              <div className="vc-block" data-changed={touched(ctx, b.line, end) || undefined} data-here={b.line === ctx.here || undefined}>
                {ctx.pin?.(b.line)}<BlockView b={b} end={end} ctx={ctx} done={b.line} /><Quote line={b.line} ctx={ctx} />
              </div>
            )}
            {head && !isOpen(k) && sections[k].summary ? <p className="vc-summary"><InlineMd text={sections[k].summary} t={ctx.t} onOpenLink={ctx.onOpenLink} /></p> : null}
          </Fragment>
        );
      })}
      {sections.length && !isOpen(sections.length - 1) ? null : <Removed md={ctx.removed?.end} ctx={ctx} />}
    </div>
  );
}

// Un texte d'une ligne : code, gras, italique, liens (jamais de HTML).
export function InlineMd({ text, ...ctx }: Ctx & { text: string }) {
  const inline = useMemo(() => parseInline(text), [text]);
  return <Inlines inline={inline} ctx={{ ...ctx, quotes: new Map() }} />;
}

// Une ligne de [from, to) est ajoutée ou changée.
const touched = ({ changed }: Ctx, from: number, to: number) => !!changed && [...changed].some((l) => l >= from && l < to);

type Full = Ctx & { quotes: Quotes };

// Ce qui est sélectionné dans l'élément du bouton ; '' : rien.
const selectedIn = (el: Element | null) => {
  const s = getSelection();
  return s && !s.isCollapsed && el?.contains(s.anchorNode) ? s.toString().trim() : '';
};

function Quote({ line, ctx: { onQuote, quotes, t } }: { line: number; ctx: Full }) {
  const text = quotes.get(line);
  if (!onQuote || !text) return null;
  return (
    <button type="button" className="vc-quote" title={t.quote} aria-label={t.quote} onMouseDown={(e) => e.preventDefault() /* garder la sélection */}
      onClick={(e) => onQuote(selectedIn(e.currentTarget.parentElement) || text)}><Icon name="comment" /></button>
  );
}

function Inlines({ inline, ctx }: { inline: Inline[]; ctx: Full }) {
  return (
    <>
      {inline.map((x, i) => {
        if (x.kind === 'link') {
          return <a key={i} href={x.href} title={x.href} onClick={(e) => { e.preventDefault(); ctx.onOpenLink(x.href); }}>{x.text}</a>;
        }
        if (x.kind === 'code') return <code key={i}>{x.text}</code>;
        if (x.kind === 'strong') return <strong key={i}>{x.text}</strong>;
        if (x.kind === 'em') return <em key={i}>{x.text}</em>;
        return x.text;
      })}
    </>
  );
}

// Un retrait : son Markdown rendu comme le reste mais sans rien d'interactif (contexte vide : ni 💬, ni
// pastille, ni case, ni remarque), barré par vc-removed ; as : li dans une liste.
function Removed({ md, ctx, as: Tag = 'div' }: { md?: string | null; ctx: Full; as?: 'div' | 'li' }) {
  const blocks = useMemo(() => (md ? parseMarkdown(md) : []), [md]);
  if (!blocks.length) return null;
  const bare: Full = { t: ctx.t, onOpenLink: ctx.onOpenLink, quotes: new Map() };
  return <Tag className="vc-removed">{blocks.map((b, i) => <BlockView key={i} b={b} end={blocks[i + 1]?.line ?? Infinity} ctx={bare} />)}</Tag>;
}

const HEADINGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const;

// end : la ligne où commence ce qui suit le bloc (la fin de son dernier élément de liste) ; done : la ligne dont
// le retrait est déjà rendu plus haut (un élément qui s'ouvre sur un autre, « - - a », n'en rend pas un second).
function BlockView({ b, end, ctx, done }: { b: Block; end: number; ctx: Full; done?: number }) {
  switch (b.kind) {
    case 'heading': {
      const H = HEADINGS[Math.min(6, Math.max(1, b.level)) - 1];
      const f = ctx.folding;
      const sec = f && b.level === 2 ? f.sections.find((x) => x.line === b.line) : undefined;
      if (!f || !sec) return <H><Inlines inline={b.inline} ctx={ctx} /></H>;
      const open = f.open.has(sec.title), read = f.read.has(sec.title), { unfold, fold, markRead, read: readLabel } = ctx.t.noteSections;
      return (
        <H>
          <button type="button" className="vc-fold" aria-expanded={open} title={open ? fold : unfold} aria-label={open ? fold : unfold} onClick={() => f.onToggle(sec.title)} />
          <span className="vc-fold-title"><Inlines inline={b.inline} ctx={ctx} /></span>
          <button type="button" className="vc-read" aria-pressed={read} title={read ? readLabel : markRead} aria-label={read ? readLabel : markRead} onClick={() => f.onRead(sec.title)}>
            <Icon name="ok" />
          </button>
        </H>
      );
    }
    case 'paragraph': return <p><Inlines inline={b.inline} ctx={ctx} /></p>;
    case 'list': {
      const List = b.ordered ? 'ol' : 'ul';
      return (
        <List>
          {b.items.map((item, i) => {
            const next = b.items[i + 1]?.line ?? end;
            const sub = item.children.find((c) => c.kind === 'list')?.line ?? next; // une sous-liste a ses propres liserés
            return (
              <Fragment key={i}>
              {item.line === done ? null : <Removed as="li" md={ctx.removed?.before.get(item.line)} ctx={ctx} />}
              <li className={item.checked === null ? undefined : 'vc-task'} data-changed={touched(ctx, item.line, sub) || undefined}
                data-here={item.line === ctx.here || undefined}>
                {ctx.pin?.(item.line)}
                {item.checked === null ? null : <span className="vc-box" data-checked={item.checked || undefined} aria-hidden="true" />}
                {ctx.tag?.(item.line)}
                <Inlines inline={item.inline} ctx={ctx} />
                <Quote line={item.line} ctx={ctx} />
                {item.children.map((c, j) => <BlockView key={j} b={c} end={item.children[j + 1]?.line ?? next} ctx={ctx} done={item.line} />)}
              </li>
              </Fragment>
            );
          })}
        </List>
      );
    }
    case 'quote': return <blockquote>{b.blocks.map((c, i) => <BlockView key={i} b={c} end={b.blocks[i + 1]?.line ?? end} ctx={ctx} done={done} />)}</blockquote>;
    case 'code': return <pre className="vc-code"><code>{b.text}</code></pre>;
    case 'table':
      return (
        <div className="vc-table scroll">
          <table>
            <thead><tr>{b.head.map((c, i) => <th key={i}><Inlines inline={c} ctx={ctx} /></th>)}</tr></thead>
            <tbody>{b.rows.map((row, i) => <tr key={i}>{row.map((c, j) => <td key={j}><Inlines inline={c} ctx={ctx} /></td>)}</tr>)}</tbody>
          </table>
        </div>
      );
    default: return <hr />;
  }
}
