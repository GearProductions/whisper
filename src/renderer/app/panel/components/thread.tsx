/** thread — le fil : messages (heure, texte — celui de l'agent rendu en
 *  Markdown par MarkdownView, sans 💬 ; les autres tels quels, avec liens et
 *  blocs de code —, actions de l'agent, pièces jointes, Écouter),
 *  demande d'autorisation, agent au travail.
 *  Les actions de l'agent d'un message (note 0.16.0-liste-a-faire) : une petite ligne grise, « 1 action »,
 *  « 12 actions », fermée au départ ; dépliée, une ligne par action, coupée à la largeur (« … »), entière en
 *  infobulle ; aucune action : rien. La demande d'autorisation (PermissionCard) ne change pas (I-13). Un message
 *  fait environ 70 caractères par ligne au plus (conversation.css).
 *  Un message de VibeCoder (Message.notices, note 0.16.0-fil-et-captures) : ni bulle ni « Vous », une petite ligne
 *  fine d'une autre couleur par avis (NoticeLines), fermée au départ, qui dit l'action et son issue ; sa pastille
 *  (alert) se voit fermée ; un clic la déplie : l'avis entier, en texte (jamais de HTML).
 *  Ne connaît pas : le pont (rappels passés), la forme d'un avis (le principal l'a reconnu).
 *  Utilisé par : panel-app. */
import { useEffect, useState, type ReactElement } from 'react';
import { baseName, isBusy, kindOf } from 'core/conversation';
import { Linkified } from 'core/ui';
import { t as strings } from 'core/vibecoder';
import { clock, elapsed, fullDate } from 'helpers';
import type { Decision, Message, Thread as ThreadData, ThreadNotice } from 'technicals/bridge';
import { MarkdownView } from 'app/panel/vibecoder';
import { PermissionCard } from './permission-card';

export type ThreadActions = {
  openLink(url: string): void;
  showFile(file: string): void;
  listen(index: number): void;
  zoom(src: string): void;
  answer(decision: Decision, key: number): boolean;
};

const FR = strings('fr');

// Un message de l'agent : en Markdown (jamais de HTML, liens http(s) seulement).
// Les autres : le texte tel quel, liens cliquables ; seuls les blocs ``` deviennent des blocs de code.
function Body({ text, role, openLink }: { text: string; role: Message['role']; openLink(url: string): void }) {
  if (role === 'assistant') {
    return <div className="body" hidden={!text}><MarkdownView md={String(text || '')} t={FR} onOpenLink={openLink} /></div>;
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

// Les lignes de VibeCoder d'un message : une par avis, fermées, comme « 12 actions » ; une pastille si alert.
export function NoticeLines({ notices }: { notices: ThreadNotice[] }): ReactElement {
  return (
    <div className="notices">
      {notices.map((n, i) => (
        <details key={i} className="notice">
          <summary title={n.summary}>{n.summary}{n.alert ? <b className="alert">{n.alert}</b> : null}</summary>
          <div className="notice-text">{n.text}</div>
        </details>
      ))}
    </div>
  );
}

function who(m: Message, data: ThreadData) {
  if (m.role === 'user') return 'Vous';
  if (m.role === 'system') return m.kind === 'compact' ? 'Contexte compacté' : 'Sortie de la commande';
  return data.name;
}

function MessageView({ m, index, data, act }: { m: Message; index: number; data: ThreadData; act: ThreadActions }) {
  if (m.notices?.length) return <NoticeLines notices={m.notices} />;
  const body = <Body text={m.text} role={m.role} openLink={act.openLink} />;
  return (
    <article className={`message ${m.role}`}>
      <div className="who">
        {who(m, data)}
        {m.time ? <time title={fullDate(m.time)}>{clock(m.time)}</time> : null}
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
      <button className="listen" type="button" hidden={m.role !== 'assistant' || !m.audio} onClick={() => act.listen(index)}>▶ Écouter</button>
    </article>
  );
}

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

export const showsWorking = (data: ThreadData) => data.live && !data.permission && isBusy(data.status);

// Les enfants de #thread, pour une conversation. Monté de nouveau quand elle change
// (clé) : ses <details> repartent fermés.
export function ThreadContent({ data, act }: { data: ThreadData; act: ThreadActions }) {
  return (
    <>
      {data.messages.map((m, index) => <MessageView key={index} m={m} index={index} data={data} act={act} />)}
      {/* L'agent demande une autorisation : elle se valide ici, au bas du fil. */}
      {data.permission ? <PermissionCard key={data.permission.key} permission={data.permission}
        onAnswer={(d) => act.answer(d, data.permission!.key)} /> : null}
      {showsWorking(data) ? <Working data={data} /> : null}
    </>
  );
}
