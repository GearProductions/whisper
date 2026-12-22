/** avatar — la pastille d'un agent : ses initiales sur sa couleur, en rond, plus
 *  petite pour un worktree. Décorative : son nom est à côté.
 *  Ne connaît pas : le pont. Utilisé par : palette. */
import type { CSSProperties } from 'react';
import { initials } from 'core/switcher';
import type { AgentView } from 'technicals/bridge';
import './avatar.css';

export function Avatar({ agent }: { agent: AgentView }) {
  return (
    <span className="vc-avatar" data-child={agent.parent ? true : undefined} aria-hidden="true"
      style={{ '--vc-agent': agent.color } as CSSProperties}>{initials(agent.name)}</span>
  );
}
