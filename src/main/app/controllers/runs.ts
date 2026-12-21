/** runs — les courses : une action d'étape qui court à part de la conversation,
 *  sous sa propre entrée du runtime des agents, `<agent>~<clé>` (runKey).
 *  Lancer (startRun : si aucune course vivante ni action directe en cours ne
 *  la retient, blockedBy ; retenue, elle rend aussi sa clé, reason (lockCode : same, busy, changing) et by (qui retient) ; elle retient le module qu'elle génère, Run.module,
 *  pour codeLock ; le robot suit dès le départ ; un processus neuf, suivi des fichiers écrits ;
 *  ses droits (runRights) : le mode qui ne demande jamais, quel que soit celui de l'agent, les outils de son skill
 *  plus Bash entier, la liste de refus moins ce que son skill en ouvre (core/vibecoder rights : le skill de son
 *  gabarit, `note` pour answers ; le préfixe des actions), le contrôle de ses fichiers (core/vibecoder bounds : le projet, ses sorties, le plugin ;
 *  le dossier d'artefacts du projet en lecture seule, projectArtifactsPath de controllers/artifacts, s'il est un
 *  dossier et pas un lien ; une action en lecture n'écrit que dans ses sorties) ; seulement les sorties de l'agent
 *  en dossier de travail, pas le dossier des artefacts du projet (que la conversation garde) ;
 *  le message part avec ses images ({ text, images }) ;
 *  modèle et effort du skill que son texte appelle, sinon ceux de l'agent ; answers reprend la session de la course de la note),
 *  suivre (son état d'après runPhase : en cours tant que son processus travaille ou que le runtime lui voit des
 *  tâches de fond — hors repos, le plus haut des comptes, runTasks —, aucune limite de temps ; son avancement,
 *  Run.progress d'après les tâches du runtime et le total de modules restants au départ (action modules), gardé
 *  après sa fin, jamais lu pour son état ; ses tâches de fond tombées à 0 hors tour, GRACE_MS laissés au tour
 *  qu'elles réveillent ; un sous-agent relancé par SendMessage la tient en cours (core/agents tasks, T-32) ; sa fin, revenue
 *  au repos après avoir travaillé, ou son échec avant même son tour : fermée, en échec si un sous-agent a fini sans qu'aucun
 *  tour relise sa réponse (unreadAgents) ; ses refus, d'elle ou d'un sous-agent, pendant ou hors tour, ne la font pas
 *  échouer — une ligne en tête de sa réponse les cite (denialLine), comme un sous-agent non relu (unreadLine) —, et un avis à la conversation de l'agent, gardé tant qu'elle
 *  travaille, I-25), agir sur une course (runOp : l'arrêter — son
 *  processus et son verrou restent —, la garder ou l'annuler — rewind, puis
 *  fermée —, répondre à sa demande d'autorisation : la porte de l'écran de la CLI seulement, run.allow ; une course
 *  n'en pose plus, l'onglet Actions n'en montre aucune, runPending retiré). Plus de boîte aux lettres (0.15.0) : ni <sorties>/actions/ lu, ni
 *  <sorties>/actions.json écrit, ni avis de demande refusée ; l'orchestrateur passe par la CLI (controllers/commands).
 *  Le signal des courses sur le robot (F-55, runSignal) : chacune retient l'état où on l'a vue (noticed) ; runsTab :
 *  l'agent dont l'onglet Actions est ouvert, ses courses vues d'office (une question reste jusqu'à sa
 *  réponse) ; runSignalOf (pour pushAgents) : ses courses et le nombre de questions de son questionnaire,
 *  <sorties>/questions.md (parseQuestions, lu à chaque appel ; absent ou illisible : 0) — le « ? » tant qu'il en reste une ;
 *  à chaque changement d'une course, le robot suit si son signal a changé, et à chaque changement de la conversation
 *  (pushAgents relit le questionnaire).
 *  runsShown : l'agent est affiché, ou sa conversation lue (controllers/agents) : ses courses finies sont vues
 *  (noticedOnShow), pas celles en échec, qui gardent leur « ! » jusqu'à l'onglet Actions (T-18) ; runTasksOf : les
 *  tâches de fond de ses courses vivantes (le robot, T-13).
 *  Le mode Vibe de chaque agent (F-103 ; vibe-mode) : vibeStart (on), vibeStop (halted : la file d'attente jetée,
 *  rien d'interrompu), vibeOn (on seulement) ; au repos (une conversation qui finit son tour, après ses
 *  avis ; vibeStop ; une course arrêtée) : nextVibeMode, avec les questions ouvertes de
 *  <sorties>/questions.md (parseQuestions, comme le parcours) ; quitter on : un relevé forcé d'abord (ses ✓).
 *  La file d'attente (0.15.0 ; waits) : queueStart met une demande en file derrière l'action qui retient (by), queuedOf la
 *  rend (action, by), releaseWaits la relit au relevé du panneau (refreshVibe), retryWaits relève le robot à neuf (surveyAgent ; gh et git redemandés si la file n'est pas vide) puis la
 *  relit, à la fin d'une course ou d'un tour de la conversation, et quand garder ou annuler libère le dossier, sans dépendre de l'affichage
 *  (panneau caché, écran verrouillé : T-31) ; le moteur en route (vibeOn ; note 0.16.0-moteur-panneau-cache), il relève le robot
 *  de même la file vide, et ce relevé y joue le geste du moteur (controllers/engine) ; le moteur pas en route et la file vide :
 *  aucun relevé de plus qu'avant ; ce qui peut partir part seul (startAction, comme un clic), ce que la course ou l'action
 *  directe retient reste (busy, changing), tout autre refus (grisée, same, invalide…) quitte la file ; vibeStop la vide, et arrêté (halted), rien ne part de la file ni par la porte agent (vibeHalted). runEnd (run.wait) : la fin d'une course en cours, ou en attente puis partie (état done,
 *  failed ou stopped, sa réponse) ; null : ni l'une ni l'autre, ou la demande n'a plus de course (file vidée, invalide, agent oublié).
 *  La course Commit (commit) : l'appli efface <sorties>/commit.md à sa fin si le commit est passé (HEAD a bougé depuis son départ ;
 *  dropCommitMessage) — le skill ne l'efface pas ; le relevé de sa fin (retryWaits) attend cet effacement.
 *  La course Commiter les modules (commit-modules ; note 0.16.0-commit-message-du-ticket) : l'appli efface
 *  <sorties>/commit-message.txt à son départ (startRun, une fois partie : pas retenue), avant que l'agent ne parte —
 *  jamais le message d'un ticket ou d'un passage d'avant ; aucune autre sortie touchée.
 *  Les deux rythmes (note 0.16.0-controle-en-trois-points), en mémoire avec le mode : expressOn (le rythme express de
 *  l'agent ; absent : par défaut), setExpress (le régler : l'interrupteur Express du fil d'Ariane) ; vibeStart(agent, released) retient la pause
 *  d'où l'utilisateur relance (celle du dernier relevé : elle n'est plus tenue) ; pauseVibe(agent, view), à chaque
 *  relevé de l'agent (controllers/vibecoder, panneau visible ou non) : le mode en cours et la pause du relevé tenue
 *  (holdsPause de core/vibecoder : rythme, pause relancée) → arrêté comme par le bouton Arrêter du moteur (vibeStop : la file jetée,
 *  la porte agent refuse halted, la course en cours finit) ; rien d'autre ne tient une pause. La pause d'un ✓ d'étape
 *  retiré à la main ('withdrawn:<étape>') passe par là comme celle de la note sans son ✓ : tenue en express aussi,
 *  relancée ou pas, sans mécanisme de plus. releasedPause(agentId) : la pause d'où l'utilisateur vient de reprendre, tant
 *  que le relevé s'y tient (controllers/vibecoder : Reprendre à la pause après les invariants les valide). stoppedByNote(agentId) : le moteur enchaînait quand la pause de la note l'a
 *  arrêté, et le parcours s'y tient encore (oublié dès que le relevé en sort, ou que le moteur repart) : Valider la note le
 *  relance alors (controllers/vibecoder) ; arrêté avant, non. Le rythme n'est jamais
 *  écrit dans les réglages : l'appli relancée, chaque agent est au rythme par défaut.
 *  Express+ (note 0.16.0-express-plus) : un troisième rythme, en mémoire comme les deux autres (oublié avec l'agent,
 *  closeRuns ; l'appli relancée : par défaut) ; setExpress(agent, on: boolean | 'plus') : 'plus' l'y met (expressOn
 *  vrai aussi : pour les pauses, Express+ est l'express), true l'express seul, false le rythme par défaut ;
 *  expressPlusOn(agentId): boolean — l'agent est en Express+. Quitter Express+ retire de la file l'envoi seul de ses
 *  réponses qui n'est pas encore parti (queueStart(…, self) : celui de decide, controllers/vibecoder), jamais un envoi de l'utilisateur. Le modèle et l'effort d'une
 *  course ne dépendent pas du rythme : en Express+ aussi, ceux du skill ou de l'agent (note 0.16.0-express-plus-sans-opus-max :
 *  Express+ est juste un mode rapide).
 *  Les deux contrôles de la preuve (même note), tenus par l'appli et non par la consigne d'un skill :
 *  - la course Vérifier l'alignement (align) part avec, dans le contrôle de ses fichiers (bounds.frozen), les
 *    fichiers de tests d'invariants qui existaient au départ de la branche (isInvariantTest sur les fichiers du
 *    commit où elle part de sa base, lus par technicals/git avant l'envoi de son message, GIT_READ inchangé) : elle
 *    n'y écrit pas ; liste illisible : elle finit en échec avant son tour, sa réponse le dit ; ce contrôle ne voit pas
 *    les commandes de son terminal, qu'elle garde : l'état de ces seuls fichiers (un WorkState de core/vibecoder :
 *    l'empreinte du contenu de chacun, lue sur le disque, absent compris) est donc relevé à son départ et à sa fin
 *    quelle qu'elle soit (finish, l'arrêt) ; l'un d'eux changé, disparu ou revenu (touched) : sa réponse commence par
 *    touchedLine (le fichier nommé), finie elle est en échec, et l'appli efface <sorties>/align.md (comme preuve.md
 *    ci-dessous : l'étape Invariants ne paraît pas faite après cet échec) ; aucun changé, ou liste vide : rien de plus ;
 *  - la course Prouver les invariants (prove) : l'état du dossier de travail et de l'index (workState de
 *    core/vibecoder : HEAD, status, diff --cached, l'empreinte du contenu des fichiers changés ou pas suivis) est
 *    relevé à son départ et à sa fin quelle qu'elle soit (finish, l'arrêt) ; une différence (touched) ou un état
 *    illisible : sa réponse commence par touchedLine (les fichiers nommés), finie elle est en échec, et l'appli
 *    efface <sorties>/preuve.md (la preuve manque : l'étape Modules pas faite) ; sans différence : rien de plus.
 *  Le correctif express (express-fix ; note 0.16.0-express-visible) : le même contrôle que l'alignement (guardOf) —
 *  les tests d'invariants du départ de la branche gelés (bounds.frozen : il n'y écrit pas), leur état relevé au départ
 *  et à la fin ; l'un d'eux changé : sa réponse commence par touchedLine, finie elle est en échec ; rien à effacer.
 *  Son avancement : Run.progress dès que le fil dit une étape (stage de runProgress : Test, Code, Vérifications, PR),
 *  plus seulement pour l'action modules (total 0 hors modules ; sans étape, aucun) ; relu à chaque message du fil
 *  (onProgress : un TodoWrite ne change ni l'état ni les tâches), avec les tâches comme avant.
 *  L'appli enchaîne les étapes (note 0.16.0-appli-enchaine-etapes) : une course finie le moteur en route (vibeOn), que
 *  l'appli, le modèle ou un clic l'ait lancée, ne réveille pas la conversation : son avis de fin est gardé, jamais
 *  envoyé seul (deliver ne l'envoie pas), même une fois le moteur arrêté à une pause ; peekNotices(agentId) /
 *  takeNotices(agentId): string[] — les avis gardés, dans l'ordre, lus sans les effacer, puis rendus une fois et oubliés
 *  (controllers/engine les joint au prochain réveil, et ne les prend qu'une fois l'envoi parti). engineMemory : la mémoire du moteur par agent (controllers/engine). Une
 *  course finie le moteur pas en route : son avis part comme avant (I-25). La fin d'une course relève l'agent
 *  (refreshVibe, et retryWaits le moteur en route : panneau caché, écran verrouillé, affiché ou non) : le moteur y prend
 *  la suite (controllers/engine) ; au repos, rest relève d'abord ce robot-là (surveyAgent sans redemander gh ni git, affiché ou non), le moteur
 *  encore en route, et la course qu'il vient de lancer garde le mode on. Deux relevés qui se croisent (la fin d'une
 *  course, la file, la fin d'un tour) ne jouent pas deux fois le même geste : la course lancée par le premier retient
 *  le second. wakeSent(agentId) : un réveil du modèle vient de partir
 *  (le tour commence après un await : il compte comme un tour jusque-là, comme un avis envoyé) ; conversationBusy(agentId) :
 *  la conversation travaille, ou un envoi vient de partir.
 *  Courses, avis, file, mode Vibe et rythme : en mémoire. closeRuns : l'agent oublié.
 *  Une course ne lit pas le `context` de son skill (note 0.16.0-sans-context-fork : elle est déjà une conversation
 *  neuve, les skills d'étape ne forkent plus) : ses tâches de fond sont permises, elle les attend (runPhase), et une
 *  commande de fond arrêtée ne la fait pas échouer. Une course part avec l'environnement
 *  de son robot (launchOptions : son jeton, jamais un autre).
 *  Son dossier temporaire (décision du 13 novembre ; controllers/run-tmp, core/vibecoder run-tmp) : créé vide à son
 *  lancement et donné par CLAUDE_CODE_TMPDIR (runEnv ; pas pu le créer : la variable reste ce qu'elle était), surveillé tant qu'elle court ;
 *  au-delà de cfg.runTmpMax, elle est arrêtée comme par runOp stop (son processus et son verrou restent), sa
 *  réponse commence par tmpLine ; effacé à sa fin quelle qu'elle soit (finish, l'arrêt — garder ou annuler
 *  viennent après, plus rien à effacer —, closeRuns).
 *  La revue essentielle (note 0.16.0-revue-essentielle) : viewLocks lit le catalogue tel que le rôle du relevé le lance
 *  (roleDefs de core/vibecoder) — en relecteur, l'alignement en cours est une lecture : il ne retient pas les autres
 *  lectures, et elles ne le retiennent pas ; startRun reçoit sa définition déjà passée par roleDefs (controllers/vibecoder).
 *  La branche d'une course (note 0.16.0-parcours-entre-tickets) : startRun retient la branche où elle naît (Run.branch :
 *  celle du dernier relevé de l'agent, <sorties>/.branche de followBranch ; inconnue : null) ; rebranchRuns(agentId, from,
 *  to) : la base quittée pour la branche que Rédiger la note crée, ses courses nées sur la base suivent cette branche.
 *  forgetStepRuns retiré : une course d'une autre branche reste à l'onglet Actions, le parcours l'ignore (journey).
 *  Ne connaît pas : la page, les fenêtres.
 *  Utilisé par : controllers/vibecoder (releaseWaits), controllers/agents,
 *  controllers/module-code, controllers/commands (runOp, runEnd, queuedOf), controllers/engine (engineMemory, peekNotices, takeNotices, wakeSent,
 *  conversationBusy, vibeOn, expressOn, expressPlusOn, releasedPause), menus/agent-menus. */
import fs from 'node:fs';
import path from 'node:path';
import type { RunSignal, SendResult, VibeArgs, VibePause, VibeRunOp, VibeView } from 'shared/bridge';
import { EMPTY_LOG, runProgress, unreadAgents, type AgentConfig, type RunRights } from 'core/agents';
import { agentList, vibeLang, type Config } from 'core/config';
import type { PreparedImage } from 'core/conversation';
import {
  denialLine, endNotice, fileDecision, GRACE_MS, headField, holdsPause, isInvariantTest, listSkill, LOCKING,
  lockCode, lockText, nextVibeMode, ownRun, parseQuestions, roleDefs, runEnv, runKey, runRules, skillModel, tmpLine, touched, touchedLine, unreadLine,
  noticedOnShow, remainingModules, runPhase, runSignal, runTasks, workState, type ActionDef, type EngineMemory, type Run, type RunState, type VibeMode, type WorkState,
} from 'core/vibecoder';
import { gitReader, gitRun } from 'technicals/git';
import { loadConfig, vibeActions, vibeOutDir, vibePluginDir } from 'app/settings';
import { agents, CLAUDE_MISSING, isBusy, launchOptions, pushAgents, sendToAgent } from './agents';
import { projectArtifactsPath } from './artifacts';
import { promptPrefix } from './processes';
import { dropRunTmp, openRunTmp, watchRunTmp } from './run-tmp';
import { bigBlob, directLocks, lastView, refreshVibe, startAction, surveyAgent } from './vibecoder';

/** La fin d'une course, ce que rend run.wait. */
export type RunEnd = { action: string; state: 'done' | 'failed' | 'stopped'; reply: string };

// Une course, et ce que la règle et sa fin en retiennent : `reads` (elle lit seulement), `seen` (son tour a commencé),
// `tasks` (ses tâches de fond comptées au dernier changement, runTasks), `grace` (le minuteur du délai de grâce, s'il court),
// `noticed` (l'état où l'utilisateur l'a vue, null : jamais), `tmp` (son dossier temporaire et l'arrêt de sa surveillance, tant qu'il existe).
// `head` (la course Commit) : le dossier de l'agent et son HEAD au départ, d'où se voit que le commit est passé.
// `guard` (les courses align, express-fix et prove) : ce qu'elle ne doit pas changer, relevé à son départ ; `closing` : la comparaison de sa fin, en cours (sa fin et son arrêt l'attendent) ; `line` : la ligne
// en tête de sa réponse quand elle a touché ce qu'elle ne devait pas (touchedLine).
type Live = Run & {
  reads: boolean; seen: boolean; tasks: number; noticed: RunState | null; grace?: NodeJS.Timeout; tmp?: { dir: string; stop: () => void };
  head?: { dir: string; before: Promise<string | null> }; guard?: Guard; closing?: Promise<string>; line?: string;
};

const stopGrace = (run: Live) => { clearTimeout(run.grace); run.grace = undefined; };

// Les délais de grâce de toutes les courses retirés (stopVibeSurvey, entre deux cas des tests) : une course laissée en cours avec
// ses tâches de fond n'y finit plus GRACE_MS plus tard, en plein cas suivant, avec l'avis qui part dans sa conversation.
export const stopGraces = () => { for (const runs of all.values()) for (const run of runs.values()) stopGrace(run); };

// Son dossier temporaire effacé, sa surveillance arrêtée (à chaque fin de la course) ; sans effet s'il n'y en a plus.
function dropTmp(run: Live) {
  if (!run.tmp) return;
  run.tmp.stop();
  dropRunTmp(run.tmp.dir);
  run.tmp = undefined;
}

// Les deux contrôles de l'appli sur ce qu'une course ne change pas : `before` (son état au départ, null : illisible),
// `after` (son état maintenant), `erase` (les sorties effacées si elle a touché quelque chose), `frozen` (align, express-fix : les tests
// d'invariants du départ de la branche que le contrôle des fichiers lui refuse ; null : illisible, elle ne part pas).
type Guard = { erase: string[]; frozen?: Promise<string[] | null>; before: Promise<WorkState | null>; after: () => Promise<WorkState | null> };

// L'état du dossier de travail et de l'index (workState : HEAD, status, diff --cached) ; null : git ne répond pas.
// ponytail: l'empreinte de chaque fichier changé ou pas suivi est lue de façon synchrone ; borné par le dossier, à passer en flux si un projet en change des milliers.
async function readWorkState(dir: string): Promise<WorkState | null> {
  const git = gitRun(dir);
  const [head, status, staged] = await Promise.all([
    git(['rev-parse', 'HEAD']), git(['status', '--porcelain', '-z', '--untracked-files=all']), git(['diff', '--cached', '--raw', '--no-abbrev', '-z']),
  ]);
  return head === null || status === null || staged === null ? null : workState({ head, status, staged }, (rel) => bigBlob(dir, rel));
}

// Les tests d'invariants qui existaient au départ de la branche : les fichiers du commit où elle part de sa base (git diff
// contre l'arbre vide : GIT_READ n'a pas ls-tree) ; null : git ne répond pas, ou pas de base.
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
async function startTests(dir: string): Promise<string[] | null> {
  const git = gitRun(dir);
  const reader = gitReader(git);
  const base = (await reader.facts())?.base;
  const fork = base ? await reader.forkPoint(base) : null;
  const files = fork ? await git(['diff', '--name-only', '-z', '--no-ext-diff', '--no-textconv', EMPTY_TREE, fork, '--']) : null;
  return files === null ? null : files.split('\0').filter(isInvariantTest);
}

// Le contrôle de la course `id` de l'agent dans `dir` ; aucun pour les autres.
function guardOf(id: string, dir: string): Guard | undefined {
  if (id === 'prove') return { erase: ['preuve.md'], before: readWorkState(dir), after: () => readWorkState(dir) };
  if (id !== 'align' && id !== 'express-fix') return undefined;
  const frozen = startTests(dir);
  const state = async () => { const files = await frozen; return files && Object.fromEntries(files.map((f) => [f, bigBlob(dir, f) ?? '-'])); };
  // liens.md : son rattachement range les tests à l'écran, comme align.md dit l'étape faite ; le correctif express n'écrit aucune sortie de l'étape
  return { erase: id === 'align' ? ['align.md', 'liens.md'] : [], frozen, before: state(), after: state };
}

// La fin d'une course gardée : son état comparé à celui du départ ; rien de changé : ''. Sinon la ligne qui nomme les fichiers
// (touchedLine ; état illisible : elle le dit) et les sorties du contrôle effacées (preuve.md ; align.md et liens.md : l'étape n'est plus faite).
async function checkGuard(agentId: string, g: Guard): Promise<string> {
  const [before, after] = [await g.before, await g.after()];
  const files = before && after ? touched(before, after) : null;
  if (files && !files.length) return '';
  for (const f of g.erase) fs.rmSync(path.join(vibeOutDir(agentId), f), { force: true });
  return touchedLine(files, vibeLang(loadConfig()));
}

const FROZEN_FAILED = {
  fr: 'Les tests d’invariants du départ de la branche n’ont pas pu être lus (git) : l’action ne part pas.',
  en: 'The branch’s starting invariant tests could not be read (git): the action does not start.',
};

const UNREADABLE = {
  fr: 'L’état du dossier de travail n’a pas pu être lu (git) : l’action ne part pas.',
  en: 'The state of the working folder could not be read (git): the action does not start.',
};

const all = new Map<string, Map<string, Live>>();                       // par agent, par clé : la dernière course
const waits = new Map<string, { id: string; args: VibeArgs; by: string; self?: true }[]>();   // par agent : la file d'attente, dans l'ordre (queueStart ; self : l'envoi seul d'Express+)
const ends = new Map<string, { action: string; resolve: (end: RunEnd | null) => void }[]>();   // par agent : ceux qui attendent une fin (runEnd)
const notices = new Map<string, string[]>();                            // par agent : les avis pas encore envoyés
const kept = new Map<string, string[]>();                               // par agent : les avis gardés le moteur en route (takeNotices)
export const engineMemory = new Map<string, EngineMemory>();           // par agent : la mémoire du moteur (controllers/engine) ; oubliée avec l'agent (closeRuns)
const wasBusy = new Set<string>();                                      // les conversations au travail au dernier changement
const signals = new Map<string, RunSignal>();                           // par agent : le signal montré au dernier changement
const modes = new Map<string, VibeMode>();                              // par agent : le mode Vibe (absent : off)
const express = new Map<string, true | 'plus'>();                       // les agents au rythme express (absent : par défaut) ; 'plus' : Express+
const noteStops = new Set<string>();                                    // les agents dont le moteur enchaînait quand la pause de la note l'a arrêté (pauseVibe)
const relaunched = new Map<string, VibePause>();                        // par agent : la pause d'où l'utilisateur a relancé (pas tenue)
const sending = new Set<string>();                                      // un avis parti, le tour pas encore commencé (await du SDK)
let tab: string | null = null;                                          // l'agent dont l'onglet Actions est ouvert

const entryId = (agentId: string, key: string) => `${agentId}~${key}`;
const mine = (agentId: string) => [...(all.get(agentId)?.values() ?? [])];

// Le nombre de questions de <sorties>/questions.md, lu à chaque appel (absent ou illisible : 0).
function questionsOf(agentId: string) {
  try { return parseQuestions(fs.readFileSync(path.join(vibeOutDir(agentId), 'questions.md'), 'utf8')).length; } catch { return 0; }
}

// Le signal de l'agent sur son robot (pushAgents) : ses courses et son questionnaire.
export const runSignalOf = (agentId: string): RunSignal | null => runSignal(mine(agentId), questionsOf(agentId));

// Une course de l'agent a changé : vue d'office si son onglet Actions est ouvert ; le robot suit si son signal a changé.
function signalFollow(agentId: string) {
  if (tab === agentId) for (const r of mine(agentId)) r.noticed = r.state;
  const signal = runSignalOf(agentId);
  if (signal === (signals.get(agentId) ?? null)) return;
  if (signal) signals.set(agentId, signal); else signals.delete(agentId);
  pushAgents();
}

// L'agent est affiché, ou sa conversation lue : ses courses finies sont vues (noticedOnShow), le robot suit.
export function runsShown(agentId: string) {
  for (const r of mine(agentId)) r.noticed = noticedOnShow(r);
  signalFollow(agentId);
}

// Les tâches de fond des courses vivantes de l'agent (runTasks, au dernier changement de chacune).
export const runTasksOf = (agentId: string) =>
  mine(agentId).filter((r) => r.state === 'running' || r.state === 'asking').reduce((n, r) => n + r.tasks, 0);

// L'onglet Actions ouvert sur cet agent (null : fermé) : ses courses vues aussitôt.
export function runsTab(agentId: string | null) {
  tab = agentId;
  if (agentId) signalFollow(agentId);
}

// Les courses de l'agent (pour le relevé, l'onglet Actions).
export const runsOf = (agent: Pick<AgentConfig, 'id'>): Run[] => mine(agent.id);

// Celles qui retiennent les autres (LOCKING), pour blockedBy, le parcours et codeLock (module).
export const lockingRuns = (agentId: string) => mine(agentId).filter((r) => LOCKING.includes(r.state))
  .map((r) => ({ id: r.id, reads: r.reads, module: r.module }));

// Le SKILL.md du skill qu'appelle un gabarit (« /vibecoder:<nom> … ») ; null pour un autre texte.
export function skillMd(template: string) {
  const name = listSkill('', template);
  try { return name ? fs.readFileSync(path.join(vibePluginDir(), 'skills', name, 'SKILL.md'), 'utf8') : null; } catch { return null; }
}

// Ceux qui attendent la fin de `action` (runEnd) : résolus avec `end` (null : la demande n'aura pas de course).
function settle(agentId: string, action: string, end: RunEnd | null) {
  const list = ends.get(agentId) ?? [];
  for (const w of list.filter((x) => x.action === action)) w.resolve(end);
  ends.set(agentId, list.filter((x) => x.action !== action));
}

// run.wait : la fin de la course de l'action, en cours ou en attente (puis partie) ; null : ni l'une ni l'autre.
export function runEnd(agentId: string, action: string): Promise<RunEnd | null> {
  const live = mine(agentId).some((r) => r.id === action && (r.state === 'running' || r.state === 'asking'));
  if (!live && !waits.get(agentId)?.some((w) => w.id === action)) return Promise.resolve(null);
  return new Promise((resolve) => { ends.set(agentId, [...(ends.get(agentId) ?? []), { action, resolve }]); });
}

// Une demande qui doit attendre : en file derrière `by` (l'action qui retient) ; elle part seule (retryWaits).
// self : l'envoi seul des réponses d'Express+ (decide), retiré de la file si l'on quitte Express+ avant qu'il parte (setExpress).
export function queueStart(agent: Pick<AgentConfig, 'id'>, id: string, args: VibeArgs, by: string, self?: true) {
  const queue = waits.get(agent.id) ?? [];
  const at = queue.findIndex((w) => w.id === id);
  // Déjà en file : une seule fois ; la demande de l'utilisateur prend la place de l'envoi seul d'Express+ (ses réponses gagnent).
  if (at >= 0) { if (queue[at].self && !self) queue[at] = { id, args, by }; return; }
  waits.set(agent.id, [...queue, { id, args, by, ...(self && { self }) }]);
}

// La file de l'agent, pour runs.
export const queuedOf = (agentId: string) => (waits.get(agentId) ?? []).map((w) => ({ action: w.id, by: w.by }));

// Une action partie à la demande de l'orchestrateur, comme au clic : vibe lance le mode, le relevé suit.
export function afterStart(agent: AgentConfig, id: string) {
  if (id === 'vibe') vibeStart(agent, lastView(agent.id)?.pause);
  void refreshVibe({ now: true });
}

// La file, dans l'ordre, contre l'état vivant et le relevé `view` : ce qui part (startAction, comme un clic) quitte la file, et ce
// qu'une course ou une action directe retient (busy, changing) y reste ; tout autre refus (grisée au relevé : PR fusionnée, étape
// passée ; same ; relecteur ; invalide, hors du catalogue) la quitte aussi, rien ne la retiendrait plus.
// Appelée par le relevé du panneau (refreshVibe) ; retryWaits en donne un neuf.
export function releaseWaits(agent: AgentConfig, view: VibeView) {
  const queue = waits.get(agent.id);
  if (!queue?.length) return;
  if (vibeHalted(agent.id)) { for (const w of queue) settle(agent.id, w.id, null); waits.delete(agent.id); return; }   // arrêté : rien ne part
  const cfg = loadConfig();
  const defs = vibeActions(vibeLang(cfg));
  const left = queue.filter((w) => {
    const def = defs.find((d) => d.id === w.id);
    const sent = def && startAction(agent, def, w.args, view, cfg);
    if (sent && sent.ok) {
      afterStart(agent, w.id);
      if (!ownRun(def)) settle(agent.id, w.id, null);   // pas une course : rien à attendre
      return false;
    }
    if (sent && (sent.reason === 'busy' || sent.reason === 'changing')) return true;   // retenue : elle reste
    settle(agent.id, w.id, null);   // refusée pour une autre raison : plus de course à attendre
    return false;
  });
  waits.set(agent.id, left);
}

// À la fin d'une course ou d'un tour, quand garder ou annuler libère le dossier : le robot relevé à neuf (affiché ou non, le panneau
// caché ou l'écran verrouillé n'y change rien), puis la file relue d'après ce relevé. La file vide : relevé seulement le moteur en
// route (vibeOn), pour son geste (note 0.16.0-moteur-panneau-cache) ; sinon rien, comme avant.
export async function retryWaits(agent: AgentConfig) {
  const queued = !!waits.get(agent.id)?.length;
  if (!queued && !vibeOn(agent.id)) return;
  const view = await surveyAgent(agent, { fresh: queued });   // la file vide : gh et git gardés (le moteur n'en attend pas de neuf ici ; la minuterie les redemande)
  if (view) releaseWaits(agent, view);   // la file vide : rien (le relevé a déjà joué le geste du moteur)
}

// Les droits de la course de l'action `def` lancée avec le gabarit `template` (rights : listSkill, runRules — `md`, le
// SKILL.md de ce skill (celui de `note` pour answers) déjà lu, son dossier, promptPrefix — : allow et deny ;
// bounds : fileDecision sur les chemins réels du dossier de l'agent, de ses sorties, du plugin et du dossier
// d'artefacts de son projet — absent, ou un lien : aucun —, def.reads).
export function runRights(agent: AgentConfig, def: ActionDef, template: string, md: string | null, cfg: Config, frozen?: string[]): RunRights {
  const real = (p: string) => { try { return fs.realpathSync(p); } catch { return p; } };   // un dossier absent : tel quel
  const name = listSkill(def.id, template);
  const skillDir = path.join(vibePluginDir(), 'skills', name ?? '');
  const out = vibeOutDir(agent.id);
  const arts = projectArtifactsPath(agent.dir);   // sans le créer ; un lien (lstat) : aucun dossier d'artefacts
  const artifacts = fs.lstatSync(arts, { throwIfNoEntry: false })?.isDirectory() ? real(arts) : undefined;
  const bounds = { project: real(agent.dir), out: real(out), plugin: real(vibePluginDir()), artifacts, reads: !!def.reads, frozen };
  return {
    ...runRules({ skillMd: md, skillDir, out, prefix: promptPrefix(agent, cfg) }),
    check: (tool, input) => fileDecision(tool, input, bounds, fs.realpathSync),
  };
}

// Lance l'action `def` (son message déjà rempli : le texte, et les images qui partent avec lui) dans sa course,
// si aucune course vivante ni action directe en cours de l'agent ne la retient. Modèle et effort : ceux du skill
// que le texte appelle (la variante du modèle choisi, /vibecoder:<nom>--<modèle>), sinon ceux de l'agent.
// `module` : celui qu'elle génère (runModule), retenu tant qu'elle court.
// Retenue par une course ou une action directe : son texte (error) et sa clé (reason : lockCode, by : celle qui retient).
export function startRun(
  agent: AgentConfig, def: ActionDef, message: { text: string; images: PreparedImage[] }, cfg: Config, module: string | null = null,
): SendResult & { reason?: 'same' | 'busy' | 'changing'; by?: string } {
  const lang = vibeLang(cfg);
  const locks = [...lockingRuns(agent.id), ...directLocks(agent.id, vibeActions(lang))];
  const lock = lockCode(def, locks);
  if (lock) return { ok: false, error: lockText(lock, lang), reason: lock.code, by: lock.by };
  if (!agents.isAvailable(cfg.agentCommand)) return { ok: false, error: CLAUDE_MISSING };
  const key = runKey(def.id);
  const runs = all.get(agent.id) ?? new Map<string, Live>();
  all.set(agent.id, runs);
  const md = skillMd(message.text);
  const run: Live = {
    id: def.id, key, since: Date.now(), end: null, state: 'running', reply: '', reads: !!def.reads, seen: false, tasks: 0, noticed: null, module,
    total: def.id === 'modules' ? remainingModules(lastView(agent.id)?.modules ?? []) : null,
    sessionId: def.id === 'answers' ? runs.get(key)?.sessionId ?? null : null, guard: guardOf(def.id, agent.dir),
  };
  if (def.id === 'commit') run.head = { dir: agent.dir, before: gitRun(agent.dir)(['rev-parse', 'HEAD']) };
  if (def.id === 'commit-modules') fs.rmSync(path.join(vibeOutDir(agent.id), 'commit-message.txt'), { force: true });   // le message de ce passage, écrit à neuf
  runs.set(key, run);   // tout de suite : un second clic la voit (blockedBy)
  signalFollow(agent.id);   // le robot clignote dès le départ
  const entry: AgentConfig = {
    ...agent, id: entryId(agent.id, key), name: `${agent.name} ~ ${def.id}`, sessionId: run.sessionId,
    model: skillModel(md) ?? agent.model, effort: headField(md, 'effort') || agent.effort,
  };
  // Un processus neuf par course : rewind ramène au premier message de CELLE-CI.
  // Ses tâches de fond oubliées : celles d'une course précédente, tuée en route, la tiendraient en cours.
  const launch = launchOptions(agent, cfg);   // le jeton est celui du robot, pas de la course
  const base = launch.env ?? process.env;
  // Son dossier temporaire, surveillé : au-delà de la borne, arrêtée comme à la main (sa réponse dit pourquoi).
  const tmp = openRunTmp(agent.id, key);
  if (tmp) {
    const stop = watchRunTmp(tmp, cfg.runTmpMax, () => { run.reply = `${tmpLine(cfg.runTmpMax, lang)}\n`; void runOp(agent, def.id, 'stop'); });
    run.tmp = { dir: tmp, stop };
  }
  // Son état relevé (guard.before) et la liste de ses fichiers gelés lue avant que son message parte ; illisible : elle ne part pas.
  const ready = async () => {
    const frozen = await run.guard?.frozen;
    const before = await run.guard?.before;
    if (frozen === null) { run.guard = undefined; throw new Error(FROZEN_FAILED[lang]); }
    if (before === null) { run.guard = undefined; throw new Error(UNREADABLE[lang]); }
    return frozen;
  };
  agents.close(entry.id).then(() => agents.forgetReply(entry.id)).then(ready).then((frozen) => agents.send(entry, message, {
    ...launch, checkpoint: true, rights: runRights(agent, def, message.text, def.id === 'answers' ? skillMd('/vibecoder:note') : md, cfg, frozen),
    dirs: [vibeOutDir(agent.id)],   // les sorties seules : le dossier des artefacts du projet reste à la conversation, la course le lit par le contrôle (runRights)
    // env remplace celui du processus (le SDK ne fusionne pas) : celui du robot, sinon process.env recopié, plus le dossier
    // temporaire (pas pu le créer : la variable reste ce qu'elle était).
    env: runEnv(base, tmp),
    onChange: () => changed(agent.id, run),
    onSession: (id) => { run.sessionId = id; },
    onProgress: () => { if ((run.state === 'running' || run.state === 'asking') && followProgress(agent.id, run)) refreshVibe(); },   // un TodoWrite ne change ni l'état ni les tâches : l'étape se lit à chaque message
    onPermission: () => {},   // dontAsk : canUseTool ne tombe jamais ; le hook est requis par le runtime
  })).catch((err) => {
    // Partie en échec avant son tour : une fin comme une autre, l'orchestrateur en est prévenu.
    if (run.state !== 'running') return;
    finish(agent.id, run, err instanceof Error ? err.message : String(err));
    refreshVibe();
  });
  return { ok: true };
}

// L'avancement de la course d'après son fil (runProgress) : pour modules (total d'au départ) ou dès que le fil dit une étape
// (total 0), sinon aucun ; gardé après la fin, et après la mort du processus (log vidé). true : il a changé.
function followProgress(agentId: string, run: Live): boolean {
  const log = agents.tasks(entryId(agentId, run.key));
  if (log === EMPTY_LOG && run.progress) return false;
  const p = runProgress(log);
  const next = run.total != null ? { ...p, total: run.total } : p.stage ? { ...p, total: 0 } : undefined;
  if (JSON.stringify(next) === JSON.stringify(run.progress)) return false;
  run.progress = next;
  return true;
}

// Un changement de l'entrée d'une course (son tour, ses tâches de fond) : son état suit (runPhase) ; revenue au
// repos après avoir travaillé, sans qu'on l'ait arrêtée : sa fin. Pas de limite de temps : on l'arrête à la main.
// Ses tâches de fond tombées à 0 hors tour (grace) : elle reste en cours GRACE_MS, le temps du tour qu'elles
// réveillent ; un tour qui commence annule le minuteur, au bout son état relu (ce même chemin) la finit au repos.
// Un processus mort emporte ses tâches de fond (core/agents) : la course revient au repos.
function changed(agentId: string, run: Live) {
  const before = run.tasks;
  if (run.state === 'running' || run.state === 'asking') {
    const { status, tasks } = agents.state(entryId(agentId, run.key));
    const phase = runPhase(status, tasks, run.tasks);
    run.tasks = runTasks(status, tasks, run.tasks);
    followProgress(agentId, run);
    if (phase === 'grace') run.grace ??= setTimeout(() => { run.grace = undefined; changed(agentId, run); }, GRACE_MS);
    else if (phase !== 'idle') { stopGrace(run); Object.assign(run, { seen: true, state: phase }); }
    else if (run.seen && !run.grace) finish(agentId, run);
  }
  signalFollow(agentId);
  if (run.tasks !== before) pushAgents();   // le robot compte ses tâches de fond (runTasksOf)
  if (!run.closing) refreshVibe();   // une course gardée qui finit : le relevé attend la comparaison (finish), pour ne pas valider ce qu'elle va effacer
}

// Fin d'une course : sa réponse (ou `failure` : elle n'a pas pu partir), son processus fermé, l'avis à la
// conversation, les demandes revues. En échec, sa réponse en tête le dit : un refus qui n'est pas une lecture (une lecture
// refusée seule : citée, sans échec), un sous-agent fini que rien n'a relu (unreadAgents, d'après la fin de son dernier tour) ; les tâches et les refus
// sont lus avant la fermeture, qui les emporte.
function finish(agentId: string, run: Live, failure?: string) {
  // Une course gardée finit après la comparaison de son état (async) ; un second appel pendant ce temps attend, et une course
  // arrêtée ou oubliée entre-temps ne finit pas une seconde fois.
  if (run.guard) {
    if (run.closing) return;
    run.closing = checkGuard(agentId, run.guard);
    void run.closing.then((line) => {
      run.guard = undefined;
      run.line = line;
      if (all.get(agentId)?.get(run.key) === run && (run.state === 'running' || run.state === 'asking')) { finish(agentId, run, failure); refreshVibe(); }
    });
    return;
  }
  stopGrace(run);
  dropTmp(run);
  const entry = entryId(agentId, run.key);
  const cfg = loadConfig();
  const lang = vibeLang(cfg);
  const last: { text: string; error?: boolean; at?: number } | null | undefined = failure === undefined ? agents.lastReply(entry) : { error: true, text: failure };
  const log = failure === undefined ? agents.tasks(entry) : EMPTY_LOG;
  const unread = unreadAgents(log, last?.at ?? null);
  const head = [run.line, log.denials.length && denialLine(log.denials, lang), unread && unreadLine(unread, lang)];
  // Un refus ne fait plus échouer une course (note 0.15.0-contrat-elargi) : l'appel reste refusé, la ligne en tête le cite.
  const failed = unread || last?.error || run.line;
  Object.assign(run, { state: failed ? 'failed' : 'done', reply: head.filter(Boolean).map((l) => `${l}\n`).join('') + (last?.text ?? ''), end: Date.now() });
  void agents.close(entry);
  const dropped = run.head ? dropCommitMessage(agentId, run.head) : null;
  signalFollow(agentId);
  settle(agentId, run.id, { action: run.id, state: run.state as 'done' | 'failed', reply: run.reply });
  const def = vibeActions(lang).find((d) => d.id === run.id);
  notify(agentId, endNotice(run, def, lang));
  const agent = agentList(cfg).find((a) => a.id === agentId);
  if (!agent) return;
  deliver(agent, cfg);
  // Le relevé de la file et du moteur après l'effacement de commit.md d'une course Commit, qui sinon le relèverait encore là.
  if (dropped) void dropped.finally(() => retryWaits(agent)); else void retryWaits(agent);
  // Arrêté (Arrêter, une pause) pendant cette course : son avis gardé, aucun tour de conversation ne finira pour ramener le mode au repos.
  if (modes.get(agentId) === 'halted') void rest(agent);
}

// La course Commit finie : si HEAD a bougé depuis son départ, le commit est passé et l'appli efface commit.md (le skill ne
// l'efface pas) ; HEAD illisible ou inchangé (un hook a refusé) : le message reste.
async function dropCommitMessage(agentId: string, head: { dir: string; before: Promise<string | null> }) {
  const [before, after] = [await head.before, await gitRun(head.dir)(['rev-parse', 'HEAD'])];
  if (!before || !after || before === after) return;
  fs.rmSync(path.join(vibeOutDir(agentId), 'commit.md'), { force: true });
  refreshVibe();
}

// Un avis à l'orchestrateur (fin de course), envoyé par deliver.
const notify = (agentId: string, notice: string) => notices.set(agentId, [...(notices.get(agentId) ?? []), notice]);

// Les avis en attente, d'un message, si la conversation est libre (I-25) et qu'aucun avis n'est en envoi. Le moteur en route :
// gardés (kept), jamais envoyés seuls, que la conversation soit libre ou non.
function deliver(agent: AgentConfig, cfg: Config) {
  const queued = notices.get(agent.id);
  if (!queued?.length) return;
  if (modes.has(agent.id)) { notices.delete(agent.id); kept.set(agent.id, [...(kept.get(agent.id) ?? []), ...queued]); return; }
  if (isBusy(agent.id) || sending.has(agent.id)) return;
  notices.delete(agent.id);
  if (!sendToAgent(agent, { text: queued.join('\n'), images: [] }, cfg).ok) notices.set(agent.id, queued);
  else sending.add(agent.id);
}

// Les avis de fin gardés le moteur en route, dans l'ordre, sans les effacer (le prochain réveil, controllers/engine : takeNotices
// une fois l'envoi parti).
export const peekNotices = (agentId: string): string[] => kept.get(agentId) ?? [];

// Les mêmes, rendus une fois puis oubliés.
export function takeNotices(agentId: string): string[] {
  const list = kept.get(agentId) ?? [];
  kept.delete(agentId);
  return list;
}

// Un réveil du modèle vient de partir (controllers/engine) : comme un avis, son tour commence après un await ; jusque-là
// la conversation compte comme travaillante (conversationBusy, le repos de rest), le moteur n'enchaîne rien.
export const wakeSent = (agentId: string) => { sending.add(agentId); };

// La conversation travaille, ou un envoi vient de partir et son tour n'a pas commencé.
export const conversationBusy = (agentId: string) => isBusy(agentId) || sending.has(agentId);

// Le mode Vibe de l'agent est en cours (le relevé, la bannière) ; arrêté (halted) : non.
export const vibeOn = (agentId: string) => modes.get(agentId) === 'on';

// Le mode Vibe de l'agent est arrêté (halted) : rien de nouveau ne part, ni de la file ni par sa porte (controllers/commands).
export const vibeHalted = (agentId: string) => modes.get(agentId) === 'halted';

// Vibe lancé (l'action vibe partie) ; released : la pause du dernier relevé, d'où l'utilisateur relance (absent : aucune).
export function vibeStart(agent: Pick<AgentConfig, 'id'>, released?: VibePause | null) {
  modes.set(agent.id, 'on');
  noteStops.delete(agent.id);
  if (released) relaunched.set(agent.id, released); else relaunched.delete(agent.id);
}

// La pause après les invariants tenue pour ce relevé (le rythme par défaut, pas celle d'où l'utilisateur vient de reprendre),
// le moteur en route ou non : à la porte agent, les actions qui bâtissent sur les tests (étapes Modules, Revue, PR : le
// premier commit, les modules, la preuve, la revue, la PR) sont refusées halted (controllers/commands) — un agent qui
// corrige dans la conversation ne passe pas devant l'utilisateur ; la Forme, les invariants, leur alignement et leur lecture restent lançables.
export const holdsInvariants = (agentId: string, view: Pick<VibeView, 'pause'> | null): boolean =>
  view?.pause === 'invariants' && holdsPause({ at: 'invariants', express: expressOn(agentId), released: relaunched.get(agentId) ?? null });

// La pause d'où l'utilisateur vient de relancer le moteur (Reprendre), tant que le relevé s'y tient ; null : aucune.
export const releasedPause = (agentId: string): VibePause | null => relaunched.get(agentId) ?? null;

// Le rythme express de l'agent (aucune pause) ; non : le rythme par défaut.
export const expressOn = (agentId: string) => express.has(agentId);

// L'agent en Express+ (expressOn vrai aussi) ; non : l'express seul ou le rythme par défaut.
export const expressPlusOn = (agentId: string): boolean => express.get(agentId) === 'plus';

// L'interrupteur Express du fil d'Ariane : passer en express (true), en Express+ ('plus'), ou revenir au rythme par défaut (false).
export function setExpress(agent: Pick<AgentConfig, 'id'>, on: boolean | 'plus') {
  if (on) express.set(agent.id, on === 'plus' ? 'plus' : true); else express.delete(agent.id);
  if (on === 'plus') return;
  // Hors d'Express+ : son envoi seul encore en file ne part pas (note 0.16.0-express-plus, décision du 8 déc.).
  const queue = waits.get(agent.id) ?? [];
  for (const w of queue.filter((x) => x.self)) settle(agent.id, w.id, null);
  waits.set(agent.id, queue.filter((x) => !x.self));
}

// À chaque relevé de l'agent : le mode en cours et la pause du relevé tenue (holdsPause) → arrêté comme par le bouton Arrêter du moteur (vibeStop).
// La pause d'où l'on a relancé est oubliée dès que le relevé en est sorti : y revenir la tient de nouveau.
export function pauseVibe(agent: Pick<AgentConfig, 'id'>, view: Pick<VibeView, 'pause'>) {
  const at = view.pause ?? null;
  if (relaunched.get(agent.id) !== at) relaunched.delete(agent.id);
  if (at !== 'note') noteStops.delete(agent.id);
  if (modes.get(agent.id) === 'on' && holdsPause({ at, express: expressOn(agent.id), released: relaunched.get(agent.id) ?? null })) {
    if (at === 'note') noteStops.add(agent.id);
    vibeStop(agent);
  }
}

// Le moteur enchaînait quand la note a perdu son ✓, et c'est cette pause qui l'a arrêté (le parcours s'y tient encore) :
// Valider la note le relance (controllers/vibecoder). Arrêté avant (une pause, Arrêter, l'appli relancée) : non.
export const stoppedByNote = (agentId: string) => noteStops.has(agentId);

// La bannière : Vibe arrêté ; la file d'attente jetée, la course en cours finit ; déjà au repos : off.
export function vibeStop(agent: Pick<AgentConfig, 'id'>) {
  const mode = modes.get(agent.id);
  if (!mode) return;
  modes.set(agent.id, nextVibeMode(mode, 'stop'));
  for (const w of waits.get(agent.id) ?? []) settle(agent.id, w.id, null);
  waits.delete(agent.id);
  void rest(agent);
}

// Le mode où irait l'agent au repos (nextVibeMode) ; undefined : hors Vibe. Vivante : une course qui travaille
// (arrêtée, elle attend Garder ou Annuler sans rien faire). Un avis qui vient de partir compte comme un tour
// (son tour commence après un await). Les questions : celles de <sorties>/questions.md, lues comme le parcours,
// que l'orchestrateur a pu écrire pendant le tour qui finit.
function restMode(agentId: string) {
  const mode = modes.get(agentId);
  if (!mode) return undefined;
  return nextVibeMode(mode, {
    busy: isBusy(agentId) || sending.has(agentId), live: mine(agentId).filter((r) => r.state === 'running' || r.state === 'asking').length,
    waiting: waits.get(agentId)?.length ?? 0, questions: questionsOf(agentId),
  });
}

// Un point de repos : le mode suit (restMode) ; changé, la page aussi. Quitter on : deux relevés forcés d'abord, de ce robot
// (surveyAgent sans redemander gh ni git : affiché ou non, panneau caché compris), encore en Vibe, pour les ✓ des dernières étapes faites (vibeMarks, F-102) et le geste du moteur (controllers/engine : un geste
// par relevé, la validation des modules, puis la course qui la suit), puis le mode revu.
// ponytail: un envoi qui échoue après coup laisse `sending` posé jusqu'au tour suivant ; à lever s'il arrive.
async function rest(agent: Pick<AgentConfig, 'id'>) {
  const mode = modes.get(agent.id);
  if (restMode(agent.id) === mode) return;
  const full = mode === 'on' ? agentList(loadConfig()).find((a) => a.id === agent.id) : undefined;   // surveyAgent veut l'agent entier (vibeStop n'a que l'id, jamais en route ici)
  if (full) { await surveyAgent(full, { fresh: false }); await surveyAgent(full, { fresh: false }); }
  const now = modes.get(agent.id);
  const next = restMode(agent.id);
  if (!next || next === now) return;
  if (next === 'off') modes.delete(agent.id); else modes.set(agent.id, next);
  refreshVibe();
}

// À chaque changement des agents (pushAgents) : un tour de conversation fini → la file revue ; une
// conversation libre → ses avis de fin ; puis, tour fini, le mode Vibe au repos (rest).
export function runsFollow(list: AgentConfig[], cfg: Config) {
  for (const agent of list) {
    const busy = isBusy(agent.id);
    const ended = !busy && wasBusy.delete(agent.id);
    if (ended) void retryWaits(agent);
    if (busy) { wasBusy.add(agent.id); sending.delete(agent.id); }
    deliver(agent, cfg);
    if (ended) void rest(agent);
  }
}

// Agir sur une course de l'agent (l'id de son action) : l'arrêter (en cours), la garder ou l'annuler
// (arrêtée), répondre à sa demande d'autorisation. false : rien à faire.
export async function runOp(agent: AgentConfig, id: string, op: VibeRunOp): Promise<boolean> {
  const run = mine(agent.id).find((r) => r.id === id);
  if (!run) return false;
  const entry = entryId(agent.id, run.key);
  if (op === 'stop' && (run.state === 'running' || run.state === 'asking')) {
    stopGrace(run);
    dropTmp(run);
    Object.assign(run, { state: 'stopped', end: Date.now() });   // avant interrupt : sa fin n'en est pas une
    agents.interrupt(entry);
    // Gardée : son état comparé d'abord, sa réponse le dit (ce qui l'attend la reçoit ensuite).
    if (run.guard) {
      run.closing ??= checkGuard(agent.id, run.guard);   // la comparaison de fin déjà en cours : on l'attend
      void run.closing.then((line) => {
        run.guard = undefined;
        if (line) run.reply = `${line}\n${run.reply}`;
        settle(agent.id, run.id, { action: run.id, state: 'stopped', reply: run.reply });
        refreshVibe({ now: true });
      });
    } else settle(agent.id, run.id, { action: run.id, state: 'stopped', reply: run.reply });
  } else if ((op === 'keep' || op === 'undo') && run.state === 'stopped') {
    if (op === 'undo') {
      const back = await agents.rewind(entry);   // retient encore (stopped) pendant l'attente
      Object.assign(run, back.ok ? { state: 'undone' } : { state: 'failed', reply: back.error ?? '' });
    } else run.state = 'kept';
    void agents.close(entry);
  } else if (op === 'allow' || op === 'always' || op === 'deny') {
    if (!agents.answer(entry, op)) return false;
  } else return false;
  signalFollow(agent.id);
  refreshVibe({ now: true });
  if (op === 'stop') void rest(agent);   // arrêtée : ni avis ni tour, le repos est ici
  else if (op === 'keep' || op === 'undo') void retryWaits(agent);   // le dossier est libéré
  return true;
}

// Les courses et actions directes qui retenaient au relevé `view` (ce que le parcours a passé à blockedBy).
// Le catalogue tel que le rôle du relevé le lance (roleDefs) : en relecteur, l'alignement en cours est une lecture.
export function viewLocks(view: VibeView, defs: ActionDef[]) {
  const launched = roleDefs(defs, view.flow);
  return [
    ...(view.runs ?? []).filter((r) => LOCKING.includes(r.state)).map((r) => r.id),
    ...view.actions.filter((a) => a.direct?.running).map((a) => a.id),
  ].map((id) => ({ id, reads: !!launched.find((d) => d.id === id)?.reads }));
}

// La branche quittée est la base (followBranch : Rédiger la note part de la base et crée la branche) : les courses de l'agent nées
// sur `from` prennent `to`, celles d'une autre branche gardent la leur (note 0.16.0-parcours-entre-tickets).
export function rebranchRuns(_agentId: string, _from: string, _to: string): void {
  throw new Error('not implemented');
}

// Une branche quittée (followBranch) : ses courses finies des étapes (modules, invariants, align) oubliées, pour qu'elles ne comptent
// pas pour le ticket suivant du même agent (la journey les lit : generated, written). Retirée par la note 0.16.0-parcours-entre-tickets :
// l'étiquette de branche de chaque course (Run.branch, ofBranch) la remplace, une course finie après le changement comprise.
export function forgetStepRuns(agentId: string) {
  for (const [key, r] of all.get(agentId) ?? []) {
    if (!['modules', 'invariants', 'align'].includes(r.id) || r.state !== 'done') continue;
    stopGrace(r); dropTmp(r); agents.forget(entryId(agentId, r.key));
    all.get(agentId)!.delete(key);
  }
}

// L'agent oublié (retiré, nouvelle session, robot d'un worktree retiré) : ses courses fermées et oubliées.
export function closeRuns(agent: Pick<AgentConfig, 'id'>) {
  for (const r of mine(agent.id)) { stopGrace(r); dropTmp(r); agents.forget(entryId(agent.id, r.key)); }
  for (const w of ends.get(agent.id) ?? []) w.resolve(null);
  for (const m of [all, waits, ends, notices, kept, engineMemory, signals, modes, relaunched]) m.delete(agent.id);
  express.delete(agent.id);
  noteStops.delete(agent.id);
  wasBusy.delete(agent.id);
  sending.delete(agent.id);
}
