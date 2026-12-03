/** skills-bar — au-dessus du champ, en VibeCoder : la nouvelle demande seule,
 *  et seulement retenue (view.request) ; plus de lien Demander sans modifier
 *  ni Retour → fixup. « Voulez-vous créer la branche … ? », son nom
 *  prérempli et modifiable (état local, remis à view.request.branch quand elle
 *  change), ses choix du relevé (new-here, new-worktree avec { direct: true,
 *  branch: le nom saisi } ; stash avec { direct: true }, F-114), grisés avec
 *  leur raison, absents si masqués ; le dernier échec de chaque lien à côté
 *  (icône ko). Les skills se trouvent par « / » dans le champ.
 *  held (note 0.16.0-a-faire-worktree-dependances) : la carte tenue par la page
 *  pour un élément d'À faire, aucun agent du projet sur la base : elle passe
 *  avant view.request, son nom (held.branch) prérempli et modifiable, Nouveau
 *  worktree pour seul choix, avec { direct: true, branch: le nom saisi, todo:
 *  held.rank }. Annuler (onCancel, seulement pour la carte tenue) : une petite
 *  croix au bout du bandeau et Échap dans le champ du nom ; la page oublie la
 *  carte, rien n'est créé ni envoyé.
 *  Ne connaît pas : le pont (rappels passés). Utilisé par : panel-app. */
import { Fragment, useState, type ReactElement } from 'react';
import type { VibeAction, VibeArgs, VibeView } from 'technicals/bridge';
import { Icon } from './icons';

// Les choix d'une nouvelle demande retenue, faits par l'appli elle-même.
const CHOICES = ['new-here', 'new-worktree', 'stash'];
const NAMED = ['new-here', 'new-worktree'];

type Props = { view: VibeView; busy: boolean; held?: { branch: string; rank: number } | null; onRun(id: string, args?: VibeArgs): void; onCancel?(): void };
type Link = (a: VibeAction, args?: VibeArgs, off?: boolean) => ReactElement;

export function SkillsBar({ view, busy, held, onRun, onCancel }: Props) {
  const pick = (ids: string[]) => view.actions.filter((a) => ids.includes(a.id) && !a.hidden);
  const branch = held?.branch ?? view.request?.branch;   // la carte tenue par la page passe avant la demande retenue
  if (branch === undefined) return null;
  const link: Link = (a, args, off) => {
    const failed = a.direct?.last && !a.direct.last.ok ? a.direct.last.line : null;
    return (
      <Fragment key={a.id}>
        <button type="button" className="vc-barlink" disabled={!!a.disabled || !!off || (busy && a.kind === 'send')}
          title={a.disabled ? `${a.hint}\n— ${a.disabled}` : a.hint} onClick={() => onRun(a.id, args)}>{a.label}</button>
        {failed ? <span className="vc-direct-res" data-state="ko" title={failed}><span className="vc-direct-mark"><Icon name="ko" /></span> {failed}</span> : null}
      </Fragment>
    );
  };
  return (
    <div className="vc-skills">
      <Request key={`${held?.rank}:${branch}`} branch={branch} rank={held?.rank} en={view.lang === 'en'} choices={pick(held ? ['new-worktree'] : CHOICES)} link={link} onCancel={held ? onCancel : undefined} />
    </div>
  );
}

// Remonté (key) à chaque nouvelle branche proposée (ou nouvel élément tenu) : le nom saisi repart d'elle.
function Request({ branch, rank, en, choices, link, onCancel }: { branch: string; rank?: number; en: boolean; choices: VibeAction[]; link: Link; onCancel?(): void }) {
  const [name, setName] = useState(branch);
  const typed = name.trim();
  const label = en ? 'Branch name' : 'Nom de la branche';
  const cancel = en ? 'Cancel' : 'Annuler';
  return (
    <>
      <span className="vc-barlink">{en ? 'Create the branch' : 'Voulez-vous créer la branche'}</span>
      <input className="vc-mono" value={name} aria-label={label} title={label} spellCheck={false} onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape' && onCancel) { e.preventDefault(); onCancel(); } }} />
      <span className="vc-barlink">?</span>
      {choices.map((a) => (NAMED.includes(a.id) ? link(a, { direct: true, branch: typed, ...(rank === undefined ? {} : { todo: rank }) }, !typed) : link(a, { direct: true })))}
      {onCancel ? <button type="button" className="vc-tool vc-skills-cancel" title={cancel} aria-label={cancel} onClick={onCancel}><Icon name="close" /></button> : null}
    </>
  );
}
