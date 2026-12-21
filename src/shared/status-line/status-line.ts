/** status-line — la ligne qui dit où en est le parcours d'un agent, et s'il attend l'utilisateur : une seule phrase,
 *  dans la langue du relevé (phrases). Déplacée de renderer/core/vibecoder/status-line (note 0.16.0-un-agent-t-attend)
 *  pour que le principal la calcule pour chaque agent, l'affiché comme les autres : mêmes règles, même ordre, une
 *  seule copie.
 *  statusLine(view: VibeView): StatusLine | null — la ligne d'avant, inchangée sauf : la CI en échec est « à vous »
 *  (yours true ; elle comptait comme « le système travaille »). Les verdicts des tests (« à revoir », « à juger ») sont
 *  comptés par caseKeys (shared/test-cases), comme progress de la page.
 *  waitingLine(view: VibeView): string | null — la phrase de la ligne quand l'agent attend l'utilisateur (yours), sauf
 *  « Demandez la note » et « Choisissez la PR à relire » : un agent au repos n'attend personne ; sinon null (le système
 *  travaille, ou un relevé en erreur).
 *  Ce qui attend un geste (note 0.16.0-parcours-entre-tickets) : awaitsUser(run: VibeRun): boolean — une action arrêtée
 *  qui attend Garder ou Annuler (stopped), ou une permission (asking) ; la pastille de l'onglet Actions. Une action
 *  arrêtée (stopped) passe avant tout dans statusLine, les deux rôles, le relevé sans erreur : yours, la phrase
 *  line.held (phrases), qui renvoie à l'onglet Actions — jamais « reprenez ».
 *  Ne connaît pas : le DOM, React, Electron, le pont, la conversation et les courses d'un agent (core/switcher les ajoute).
 *  Utilisé par : main/core/switcher (waitOf), renderer/core/vibecoder (re-exportée par son barrel : breadcrumb ; screen :
 *  awaitsUser). */
import type { VibeRun, VibeStepId, VibeTestFile, VibeView } from 'shared/bridge';
import { caseKeys } from 'shared/test-cases';
import { phrases, type StatusPhrases } from './phrases';

export type StatusLine = { text: string; yours: boolean; over?: true };

// Les cas d'invariants et leurs verdicts, comptés par clé (caseKeys), comme progress de la page.
function verdicts(files: VibeTestFile[]): { total: number; ok: number; ko: number } {
  const v = { total: 0, ok: 0, ko: 0 };
  for (const f of files) {
    v.total += f.cases.length;
    for (const key of caseKeys(f.cases)) { const m = Object.hasOwn(f.marks, key) ? f.marks[key] : null; if (m === 'ok' || m === 'ko') v[m]++; }
  }
  return v;
}

// Les actions qui tournent : en cours ou en attente d'autorisation (la page les reprend : renderer/core/vibecoder/screen).
export const isRunning = (r: VibeRun) => r.state === 'running' || r.state === 'asking';
export const running = (runs: VibeRun[] = []) => runs.filter(isRunning);

// Une action qui attend un geste de l'utilisateur : arrêtée (Garder ou Annuler) ou une permission demandée.
export const awaitsUser = (r: VibeRun) => r.state === 'stopped' || r.state === 'asking';

// Le relecteur : chaque arrêt d'après son état au relevé (steps), jamais recalculé ici.
function reviewerLine(view: VibeView): StatusLine {
  const l = phrases(view.lang).review;
  const yours = (text: string): StatusLine => ({ text, yours: true });
  if (!view.pr) return yours(l.choosePr);
  if (view.repo && view.repo.branch !== view.pr.head) return yours(l.switchBranch);
  const now = running(view.runs);
  if (now.length) return { text: l.reading(now.map((r) => r.label).join(', ')), yours: false };
  if (view.prepare?.length) return yours(l.prepare);
  const notDone = (id: VibeStepId) => view.steps.find((x) => x.id === id)?.status !== 'done';
  if (notDone('note')) return yours(l.judgeNote);
  if (notDone('invariants')) { const p = verdicts(view.invariants); return yours(l.toJudge(p.total - p.ok - p.ko)); }
  if (notDone('revue')) return yours(l.tryApp((view.screen ?? []).filter((c) => c.done !== true).length));
  if (notDone('pr')) return yours(l.publish);
  return { text: l.published, yours: false, over: true };
}

// Une course du moteur : son libellé et son avancement (son étape comprise).
function runText(s: StatusPhrases, run: VibeRun): string {
  const progress = run.progress ? s.runProgress(run.progress) : '';
  return s.line.run(`${run.label}${progress ? ` · ${progress}` : ''}`);
}

// La PR et sa CI, d'après gh seul (jamais ci.md) ; null : pas de PR. Verte : over si rien d'autre n'est à attendre (allDone).
function prLine(view: VibeView, l: StatusPhrases['line'], allDone: boolean): StatusLine | null {
  const pr = view.pr;
  if (!pr) return null;
  if (!pr.state || pr.state === 'OPEN') {   // état inconnu : ouverte, comme pr-view
    const ci = pr.ci?.state;   // absent : inconnu, ni verte ni over
    if (ci === 'ok') return allDone ? { text: l.green, yours: true, over: true } : { text: l.green, yours: true };
    if (ci === 'ko') return { text: l.ciFailed, yours: true };   // la CI en échec attend l'utilisateur (note 0.16.0-un-agent-t-attend)
    return { text: ci === 'pending' ? l.ciRunning : l.ciUnknown, yours: false };
  }
  if (pr.state === 'MERGED') return { text: l.merged, yours: false, over: true };
  if (pr.state === 'CLOSED') return { text: l.closed, yours: false, over: true };
  return null;
}

export function statusLine(view: VibeView): StatusLine | null {
  if (view.error) return null;
  // une action arrêtée attend Garder ou Annuler : avant toute autre phrase, les deux rôles (jamais « reprenez »)
  if (view.runs?.some((r) => r.state === 'stopped')) return { text: phrases(view.lang).line.held, yours: true };
  if (view.flow === 'review') return reviewerLine(view);
  const s = phrases(view.lang);
  const l = s.line;
  const yours = (text: string): StatusLine => ({ text, yours: true });
  const pause = view.pause ?? null;
  // le correctif express en cours passe avant tout, comme une course du moteur
  const fix = running(view.runs).find((r) => r.id === 'express-fix');
  if (fix) return { text: runText(s, fix), yours: false };
  // sans note : la PR du correctif fini s'il y en a une (aucun parcours à reprendre), sinon « Demandez la note »
  if (!view.note?.filled) return prLine(view, l, true) ?? yours(l.noNote);
  if (view.questions.length) return yours(l.questions(view.questions.length));
  // l'étape Note d'après le relevé, pas la marque brute : faite seulement pour la conception d'aujourd'hui (la marque 'ok')
  if (view.steps.find((x) => x.id === 'note')?.status !== 'done') return yours(pause === 'note' ? s.pause.note : l.verifyNote);
  // un test noté « À revoir » retient le parcours à la pause de l'étape Invariants : la ligne dit combien, et à qui le dire
  const ko = pause === 'withdrawn:invariants' ? verdicts(view.invariants).ko : 0;
  if (ko) return yours(l.toReview(ko));
  if (pause?.startsWith('withdrawn:')) return yours(s.pause[pause as keyof typeof s.pause]);
  if (view.vibe) {
    const run = running(view.runs)[0];
    const step = view.steps.find((x) => x.status === 'current');
    const what = run ? runText(s, run) : step ? l.step[step.id] : l.working;
    return { text: what, yours: false };
  }
  // la pause après les invariants revenue : des tests ont changé depuis que l'utilisateur les a laissés passer (leur ✓ « changed »)
  if (pause === 'invariants' && view.steps.find((x) => x.id === 'invariants')?.check?.state === 'changed') return yours(l.relook);
  if (pause === 'invariants' || pause === 'modules') return yours(l.pause[pause]);
  // la note revalidée dont le changement n'est pas commité : le système l'applique à la reprise (Reprendre reste, pas over) ;
  // une PR fusionnée ou fermée garde sa ligne, sans Reprendre
  if (view.note.git === 'modified' && (!view.pr?.state || view.pr.state === 'OPEN')) return yours(l.applyNote);
  return prLine(view, l, view.steps.every((x) => x.status === 'done')) ?? yours(l.stopped);
}

// Ce que la ligne dit à l'utilisateur quand elle l'attend ; « Demandez la note » et « Choisissez la PR » n'attendent personne.
export function waitingLine(view: VibeView): string | null {
  const line = statusLine(view);
  if (!line?.yours) return null;
  const p = phrases(view.lang);
  return line.text === p.line.noNote || line.text === p.review.choosePr ? null : line.text;
}
