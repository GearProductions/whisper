/** skill-chips — au-dessus du champ, les commandes du parcours (Note,
 *  Conception, Forme, Invariants, Coder, Revue, Audit, Livrer) : un clic écrit la
 *  commande en tête du champ (onPick), rien ne part.
 *  Ne connaît pas : le pont, le champ. Utilisé par : panel-app. */
import { SKILLS, type Skill, type Strings } from 'core/vibecoder';
import { ui } from 'shared/guide';

export function SkillChips({ t, onPick }: { t: Strings; onPick(id: Skill): void }) {
  return (
    <div className="vc-skills" {...ui('conversation.skills')} role="group" aria-label={t.skillsLabel}>
      {SKILLS.map((id) => <button key={id} type="button" className="vc-chip" title={t.skills[id][1]} onClick={() => onPick(id)}>{t.skills[id][0]}</button>)}
    </div>
  );
}
