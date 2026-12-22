/** artifact-ops — gérer les artefacts du projet comme des fichiers, au clic : renameArtifact,
 *  newArtifact (fichier vide ouvert en 'wx', dossier par mkdir non récursif), trashArtifacts,
 *  moveArtifacts, copyArtifacts (coller), duplicateArtifacts (chacun dans son dossier).
 *  La page ne donne que des ids du dernier relevé de l'agent affiché (a<i> fichier, d<i> dossier,
 *  absent : la racine), jamais lus comme des chemins (I-37), et un nom tapé (plainName). Chaque
 *  élément passe par noLinkPath : sous le dossier du projet, aucun lien sur le chemin. Jamais
 *  d'écrasement ni de rename : copie exclusive puis effacement, un nom pris prend le premier
 *  numéro libre (copyInto, moveInto), sauf renommer (refusé). Supprimer : les noms confirmés
 *  doivent être, un à un, ceux des ids dans le dernier relevé, sinon rien ne part ; puis la
 *  corbeille du système, jamais unlink ni rm. Les réponses (la forme de DirectResult) sont dans la
 *  langue de l'interface.
 *  Ne connaît pas : la page (ses canaux), les libellés de l'écran.
 *  Utilisé par : controllers/ops. */
import fs from 'node:fs';
import path from 'node:path';
import { shell } from 'electron';
import type { AgentConfig } from 'core/agents';
import { vibeLang } from 'core/config';
import { artifactItem, folderOf, noLinkPath, within } from 'core/vibecoder';
import { plainName } from 'helpers';
import { copyInto, moveInto, renameItem } from 'technicals/file-tree';
import type { DirectResult } from 'technicals/direct';
import type { TreeReport } from 'technicals/file-tree';
import { loadConfig } from 'app/settings';
import { projectArtifactsDir, projectArtifactsPath } from './artifacts';
import { viewAgent } from './agents';
import { lastView } from './survey';

export type Trash = (file: string) => Promise<void>;

type Scope = NonNullable<ReturnType<typeof scope>>;
type Item = { name: string; folder: boolean };

const TEXT = {
  fr: {
    refused: 'Refusé :', unknownItem: 'artefact inconnu.', unknownFolder: 'dossier inconnu.', invalid: 'nom non valable.',
    notPlain: 'ce n\'est pas un simple fichier ou dossier des artefacts.', exists: (n: string) => `« ${n} » existe déjà.`,
    left: 'des dossiers cachés ou des liens sont restés à l\'ancienne place.', intoItself: 'un dossier ne va pas dans lui-même.',
    names: 'les noms confirmés ne sont pas ceux des artefacts.', same: 'Rien à renommer.', renamed: (n: string) => `Renommé en ${n}`, but: ', mais ',
    failed: (why: string) => `Échec : ${why}`, created: (n: string) => `${n} créé.`, problems: (n: number) => `, ${n} refusé${n > 1 ? 's' : ''} ou en échec`,
    trashed: 'Mis à la corbeille :', moved: 'Déplacé :', copied: 'Copié :', duplicated: 'Dupliqué :',
  },
  en: {
    refused: 'Refused:', unknownItem: 'unknown artifact.', unknownFolder: 'unknown folder.', invalid: 'invalid name.',
    notPlain: 'not a plain file or folder of the artifacts.', exists: (n: string) => `"${n}" already exists.`,
    left: 'hidden folders or links stayed in the old place.', intoItself: 'a folder cannot move into itself.',
    names: 'the confirmed names differ from the artifacts.', same: 'Nothing to rename.', renamed: (n: string) => `Renamed to ${n}`, but: ', but ',
    failed: (why: string) => `Failed: ${why}`, created: (n: string) => `Created ${n}.`, problems: (n: number) => `, ${n} refused or failed`,
    trashed: 'Moved to trash:', moved: 'Moved:', copied: 'Copied:', duplicated: 'Duplicated:',
  },
};
const say = () => TEXT[vibeLang(loadConfig())];
type Why = 'unknownItem' | 'unknownFolder' | 'invalid' | 'notPlain' | 'names';
const refusal = (line: string): DirectResult => ({ ok: false, line: `${say().refused} ${line}`, detail: '' });
const refused = (why: Why) => refusal(say()[why]);
const lstat = (p: string) => fs.lstatSync(p, { throwIfNoEntry: false });
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
// Le dossier d'un élément du relevé : '' pour la racine.
const parentOf = (name: string) => path.posix.dirname(name).replace(/^\.$/, '');

// L'agent affiché, son dossier d'artefacts et son dernier relevé ; null pour un autre agent.
// create : le dossier créé au besoin (un premier fichier à la racine), seulement pour l'agent affiché.
function scope(agent: AgentConfig, create = false) {
  if (viewAgent()?.id !== agent.id) return null;
  return { root: create ? projectArtifactsDir(agent.dir) : projectArtifactsPath(agent.dir), view: lastView(agent.id) };
}

// Les éléments du relevé de ces ids ; null si ce n'est pas une liste non vide d'ids connus.
function items(s: Scope, ids: unknown): Item[] | null {
  if (!Array.isArray(ids) || !ids.length) return null;
  const list = ids.map((id) => artifactItem(s.view, id));
  return list.every(Boolean) ? (list as Item[]) : null;
}

// Sans ceux qui sont sous un dossier de la liste : il part (ou se déplace) avec lui.
const top = (list: Item[]) => list.filter((i) => !list.some((f) => f.folder && f !== i && within(i.name, f.name)));

// Le dossier d'arrivée d'un id (absent : la racine) : son nom dans le relevé et son chemin, sans lien ; null sinon.
function target(s: Scope, folder: unknown) {
  const name = folderOf(s.view, folder);
  const dir = name === null ? null : noLinkPath(s.root, name, lstat);
  return dir === null || name === null ? null : { name, dir };
}
type Into = NonNullable<ReturnType<typeof target>>;

// Ce que le rapport d'un élément dit : son premier échec, ou rien.
const failure = (r: TreeReport) => r.failed[0]?.error;
// Un déplacement qui a laissé des dossiers cachés ou des liens : la source reste, à dire.
const leftover = (r: TreeReport) => failure(r) ?? (r.hidden.length || r.links.length ? say().left : undefined);

// Fait `job` pour chaque élément, sur son chemin sans lien ; job rend un problème (refusé, échec), null si
// rien à faire, rien si c'est fait. Un échec n'arrête pas les suivants (le tout est alors refused).
// `to` : le dossier d'arrivée de la page (folder absent : la racine) ; un id inconnu est refusé avant le premier élément.
type Job<I> = (item: Item, src: string, into: I) => Promise<string | null | void>;
// Avec `to`, le job reçoit son dossier d'arrivée (jamais null : un dossier inconnu est refusé avant) ; sans, rien.
type Verb = 'trashed' | 'moved' | 'copied' | 'duplicated';
function each(agent: AgentConfig, ids: unknown, verb: Verb, job: Job<undefined>): Promise<DirectResult>;
function each(agent: AgentConfig, ids: unknown, verb: Verb, job: Job<Into>, to: { folder: unknown }): Promise<DirectResult>;
async function each(
  agent: AgentConfig, ids: unknown, verb: Verb,
  job: Job<Into> | Job<undefined>,
  to?: { folder: unknown },
): Promise<DirectResult> {
  const s = scope(agent);
  const list = s && items(s, ids);
  if (!s || !list) return refused('unknownItem');
  const into = to ? target(s, to.folder) ?? undefined : undefined;
  if (to && !into) return refused('unknownFolder');
  const problems: string[] = [];
  let done = 0;
  for (const item of top(list)) {
    const src = noLinkPath(s.root, item.name, lstat);
    const problem = src ? await (job as Job<Into | undefined>)(item, src, into).catch(message) : say().notPlain;
    if (problem) problems.push(`${item.name}: ${problem}`);
    else if (problem === undefined) done++;
  }
  const line = `${say()[verb]} ${done}${problems.length ? say().problems(problems.length) : ''}.`;
  return problems.length ? { ok: false, line, detail: problems.join('\n') } : { ok: true, line, detail: '' };
}

export async function renameArtifact(agent: AgentConfig, id: unknown, name: unknown): Promise<DirectResult> {
  const s = scope(agent);
  const item = s && artifactItem(s.view, id);
  if (!s || !item) return refused('unknownItem');
  const to = plainName(name, item.folder);
  if (!to) return refused('invalid');
  const src = noLinkPath(s.root, item.name, lstat);
  if (!src) return refused('notPlain');
  if (to === path.basename(src)) return { ok: true, line: say().same, detail: '' };
  try {
    const done = await renameItem(src, to);
    if (done === 'taken') return refusal(say().exists(to));
    if (done === 'left') return { ok: false, line: `${say().renamed(to)}${say().but}${say().left}`, detail: '' };
  } catch (e) { return { ok: false, line: say().failed(message(e)), detail: '' }; }
  return { ok: true, line: `${say().renamed(to)}.`, detail: '' };
}

// Un fichier vide ou un dossier dans le dossier visé (absent : la racine), créé au besoin ; le nom pris : refusé.
export async function newArtifact(agent: AgentConfig, folder: unknown, name: unknown, dir: boolean): Promise<DirectResult> {
  const s = scope(agent, true);
  const into = s && target(s, folder);
  if (!into) return refused('unknownFolder');
  const n = plainName(name, dir);
  if (!n) return refused('invalid');
  const file = path.join(into.dir, n);
  try {
    if (dir) await fs.promises.mkdir(file);
    else await (await fs.promises.open(file, 'wx')).close();
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EEXIST'
      ? refusal(say().exists(n)) : { ok: false, line: say().failed(message(e)), detail: '' };
  }
  return { ok: true, line: say().created(n), detail: '' };
}

// Supprimer : `names` doit être, un à un et dans l'ordre, les noms des ids dans le dernier relevé, sinon rien ne
// part ; ils ne sont jamais lus comme des chemins. Puis chaque élément à la corbeille, jamais effacé.
export async function trashArtifacts(
  agent: AgentConfig, ids: unknown, names: unknown, trash: Trash = (f) => shell.trashItem(f),
): Promise<DirectResult> {
  const s = scope(agent);
  const list = s && items(s, ids);
  if (!list) return refused('unknownItem');
  if (!Array.isArray(names) || names.length !== list.length || list.some((i, k) => i.name !== names[k]))
    return refused('names');
  return each(agent, ids, 'trashed', async (_item, src) => { await trash(src); });
}

// Déplacer vers un dossier (absent : la racine) : pas dans soi ni dessous, rien s'il y est déjà.
export const moveArtifacts = (agent: AgentConfig, ids: unknown, folder: unknown) =>
  each(agent, ids, 'moved', async (item, src, into) => {
    if (item.folder && within(into.name, item.name)) return say().intoItself;
    if (parentOf(item.name) === into.name) return null;
    return leftover(await moveInto(src, into.dir));
  }, { folder });

// Coller : copier vers un dossier (absent : la racine), le nom pris prend un numéro.
export const copyArtifacts = (agent: AgentConfig, ids: unknown, folder: unknown) =>
  each(agent, ids, 'copied', async (_item, src, into) => failure(await copyInto(src, into.dir)), { folder });

// Dupliquer : chacun dans son dossier, sous un numéro.
export const duplicateArtifacts = (agent: AgentConfig, ids: unknown) =>
  each(agent, ids, 'duplicated', async (_item, src) => failure(await copyInto(src, path.dirname(src))));
