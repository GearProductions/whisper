/** thread — le fil : les messages (heure, texte, actions de l'agent repliées en
 *  une ligne, pièces jointes, Écouter : le résumé oral dessous, la phrase dite
 *  surlignée) ; celui de l'agent en Markdown, les autres
 *  tels quels avec leurs liens et blocs de code ; au bas, ce que l'agent demande
 *  (autorisation, questions, plan) ou qu'il travaille. Une frappe dans le champ ne
 *  redessine pas le fil, un pas de l'agent ne redessine que le message changé
 *  (memo) : t et act gardent leur identité d'un rendu à l'autre.
 *  Ne connaît pas : le pont (rappels passés). Utilisé par : panel-app. */
import { memo, useEffect, useState } from 'react';
import { baseName, isBusy, kindOf } from 'core/conversation';
import { Linkified } from 'core/ui';
import type { Strings } from 'core/vibecoder';
import { clock, elapsed, fullDate } from 'helpers';
import { ui } from 'shared/guide';
import type { Answers, Decision, Message, Permission, Thread as ThreadData } from 'technicals/bridge';
import { MarkdownView } from 'app/panel/vibecoder';
import { PermissionCard } from './permission-card';
import { PlanCard, QuestionsCard } from './questions-card';

export type ThreadActions = {
  openLink(url: string): void;
  showFile(file: string): void;
  listen(index: number): void;   // lire ce message, ou arrêter sa lecture
  zoom(src: string): void;
  takeBack?(m: Message): void;    // un message pas encore lu, remis dans le champ
  answer(decision: Decision, key: number, answers?: Answers): boolean;
};
// Le message lu à voix haute et sa phrase en cours (-1 : pas encore de son).
export type Speaking = { index: number; part: number };

// Un message de l'agent : en Markdown (jamais de HTML, liens http(s) seulement).
// Les autres : le texte tel quel, liens cliquables ; seuls les blocs ``` deviennent des blocs de code.
function Body({ text, role, t, openLink }: { text: string; role: Message['role']; t: Strings; openLink(url: string): void }) {
  if (role === 'assistant') {
    return <div className="body" hidden={!text}><MarkdownView md={String(text || '')} t={t} onOpenLink={openLink} /></div>;
  }
  return (
    <div className="body" hidden={!text}>
      {String(text || '').split('```').map((part, i) => (i % 2 === 0
        ? (part ? <Linkified key={i} text={part.replace(/^\n+|\n+$/g, i ? '\n' : '')} onOpen={openLink} /> : null)
        : <pre key={i}>{part.replace(/^[\w+-]*\n/, '').replace(/\n$/, '')}</pre>))}
    </div>
  );
}

// Ce que l'agent a fait pendant le tour : « 12 actions », fermé ; ouvert, une ligne par action (le texte entier en infobulle).
function Tools({ tools }: { tools: string[] }) {
  if (!tools.length) return null;
  return (
    <details className="tools">
      <summary>{tools.length === 1 ? '1 action' : `${tools.length} actions`}</summary>
      {tools.map((t, i) => <div key={i} title={t}>{t}</div>)}
    </details>
  );
}

function who(m: Message, name: string, t: Strings) {
  if (m.role === 'user') return 'Vous';
  if (m.kind === 'stopped') return t.stopped;
  if (m.role === 'system') return m.kind === 'compact' ? 'Contexte compacté' : m.kind === 'error' ? 'Le tour a échoué' : 'Sortie de la commande';
  return name;
}

const MessageView = memo(function MessageView({ m, index, name, t, act, part }: { m: Message; index: number; name: string; t: Strings; act: ThreadActions; part: number | null }) {
  const body = <Body text={m.text} role={m.role} t={t} openLink={act.openLink} />;
  return (
    <article className={`message ${m.role}`} data-kind={m.kind ?? undefined} data-waiting={m.waiting}>
      <div className="who">
        {who(m, name, t)}
        {m.time ? <time title={fullDate(m.time)}>{clock(m.time)}</time> : null}
        {m.waiting ? <span className="waiting" title={m.waiting === 'next' ? t.waitingNextTitle : undefined}>{m.waiting === 'next' ? t.waitingNext : t.waitingLost}</span> : null}
        {m.waiting && act.takeBack ? <button type="button" className="vc-mini" title={t.takeBackTitle} onClick={() => act.takeBack!(m)}>{t.takeBack}</button> : null}
      </div>
      {/* Le résumé laissé par une compaction : long, à déplier. */}
      {m.kind === 'compact' ? <details><summary>Résumé de la conversation précédente</summary>{body}</details> : null}
      <Tools tools={m.tools || []} />
      {m.kind === 'compact' ? null : body}
      <details className="context" hidden={!m.context}>
        <summary>{m.context ? `Texte sélectionné joint (${m.context.length.toLocaleString('fr-FR')} caractères)` : ''}</summary>
        <pre>{m.context}</pre>
      </details>
      {/* Images (aperçus, clic : en grand) et fichiers (clic : dans le gestionnaire de fichiers). */}
      <div className="attachments">
        {(m.images || []).map((src, i) => <img key={`i${i}`} src={src} alt="Image jointe" title="Agrandir" onClick={() => act.zoom(src)} />)}
        {(m.files || []).map((file, i) => (
          <button key={`f${i}`} type="button" className="file" title={`${file}\n(clic : montrer dans le gestionnaire de fichiers)`}
            onClick={() => act.showFile(file)}>
            <span>{kindOf(file)}</span><span className="file-name">{baseName(file)}</span>
          </button>
        ))}
      </div>
      {part === null ? null : <p className="spoken">{(m.audio ?? []).map((s, i) => <span key={i} data-on={i === part || undefined}>{s} </span>)}</p>}
      <button className="listen" type="button" {...ui('conversation.listen')} hidden={m.role !== 'assistant' || !m.audio?.length} onClick={() => act.listen(index)}>
        {part === null ? '▶ Écouter' : '■ Arrêter'}
      </button>
    </article>
  );
});

// L'agent au travail (ou qui attend une autorisation), au bas du fil.
function Working({ data }: { data: ThreadData }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!data.since) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [data.since]);
  return (
    <div className="working" data-status={data.status}>
      <span className="dots"><i /><i /><i /></span>
      <span className="what">{data.status === 'asking' ? `${data.name} attend votre autorisation` : `${data.name} travaille`}</span>
      <span className="elapsed">{data.since ? elapsed(Date.now() - data.since) : ''}</span>
    </div>
  );
}

const showsWorking = (data: ThreadData) => data.live && !data.permission && isBusy(data.status);

// Ce que l'agent demande, au bas du fil.
function Ask({ p, t, act }: { p: Permission; t: Strings; act: ThreadActions }) {
  const common = { t, onOpenLink: act.openLink, onAnswer: (d: Decision, answers?: Answers) => act.answer(d, p.key, answers) };
  if (p.questions?.length) return <QuestionsCard permission={{ ...p, questions: p.questions }} {...common} />;
  if (p.plan) return <PlanCard plan={p.plan} {...common} />;
  return <PermissionCard permission={p} onAnswer={common.onAnswer} />;
}

// Les enfants de #thread, pour une conversation. Monté de nouveau quand elle change
// (clé) : ses <details> repartent fermés.
export const ThreadContent = memo(function ThreadContent({ data, t, act, speaking = null }: { data: ThreadData; t: Strings; act: ThreadActions; speaking?: Speaking | null }) {
  return (
    <>
      {data.messages.map((m, index) => (
        <MessageView key={index} m={m} index={index} name={data.name} t={t} act={act} part={speaking?.index === index ? speaking.part : null} />
      ))}
      {data.permission ? <Ask key={data.permission.key} p={data.permission} t={t} act={act} /> : null}
      {showsWorking(data) ? <Working data={data} /> : null}
    </>
  );
});
