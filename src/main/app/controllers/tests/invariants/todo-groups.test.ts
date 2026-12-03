// Invariants des groupes de la liste À faire (note 0.16.0, docs/tickets/feat/0.16.0-a-faire-groupes-etat.md, « Ce que ça
// ne doit pas faire »), sur les chemins neufs de la branche (le rang d'un groupe ou d'une sous-tâche joint à new-request,
// à new-worktree) :
//   - I-2, I-3 : « Envoyer à un agent un texte que l'utilisateur n'a pas relu et envoyé depuis le champ, hors du gabarit
//     d'une action ; désigner un groupe ou une sous-tâche autrement que par son rang du dernier relevé » : une demande
//     jointe au rang d'un groupe ou d'une sous-tâche envoie à l'agent ce qu'elle enverrait sans lui ; Nouveau worktree
//     d'un groupe ne fait partir aucun message ; un titre joint au clic par la page ne désigne rien, seul le rang compte.
//   - I-39 : « Modifier le dépôt autrement que par la liste fermée des commandes » : lancer un groupe (new-here,
//     new-worktree) écrit ses lignes Branche dans a-faire.md du dossier des artefacts ; le dépôt reste propre, le
//     worktree du groupe est la seule modification.
//   - I-37 : « Lire ou écrire la liste par un chemin venu de la page » : un chemin joint au clic d'un groupe ne désigne
//     aucune liste.
// Protégé : si un test échoue, corriger le code.
//
// Sur le vrai principal (contrôleurs, fenêtres, état, réglages et fichiers sur disque, git réel sur un dépôt d'essai et
// son origin, un dépôt nu local), par le décor commun (app/tests/harness) ; faux : Electron (la question de confiance
// acceptée), le SDK de Claude Code (chaque message reçu par un agent est relevé en entier, le tour finit aussitôt) et gh
// (un faux préfixe : git passe au vrai git, gh ne trouve aucune PR).
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { click, closeAll, fakeElectron, git as rawGit, openPanel, profile, quiet, remote, repoResources, settle, write, writeConfig } from 'app/tests/harness';

// Chaque message reçu par un agent, en entier.
const fake = { prompts: [] as unknown[] };

const electron = fakeElectron();
vi.mock('electron', () => electron.module);
vi.mock('technicals/paths', () => repoResources());

// Claude Code : chaque message reçu par un agent est relevé, son tour finit aussitôt.
vi.mock('technicals/claude', () => ({
  launcher: () => ({ executable: 'claude' }),
  loadSdk: async () => ({
    getSessionInfo: async () => null,
    getSessionMessages: async () => [],
    query: ({ prompt }: { prompt: AsyncIterable<{ message: { content: unknown } }> }) => Object.assign((async function* run() {
      for await (const m of prompt) {
        fake.prompts.push(m.message.content);
        yield { type: 'result', subtype: 'success', is_error: false, result: 'ok' };
      }
    }()), {
      setPermissionMode: async () => {}, setModel: async () => {}, interrupt: async () => {},
      rewindFiles: async () => ({ canRewind: true, filesChanged: [] }),
    }),
  }),
}));

// git rend ici sa sortie rognée.
const git = (cwd: string, ...args: string[]) => rawGit(cwd, ...args).trim();
const until = async (ok: () => boolean | Promise<boolean>, ms = 15000) => {
  for (const end = Date.now() + ms; !await ok() && Date.now() < end;) await settle(50);
};

// Un groupe de trois sous-tâches (la deuxième attend la tâche simple), puis une tâche simple ; des titres et contextes
// qu'on ne trouve nulle part ailleurs. Rangs : 0 le groupe, 1 la première, 2 celle qui attend, 3 la troisième, 4 la tâche.
const GROUP_TITLE = 'TITRE_DU_GROUPE';
const GROUP_CONTEXT = 'CONTEXTE_DU_GROUPE';
const SUB_ONE = 'SOUS_TACHE_UNE';
const SUB_ONE_CONTEXT = 'CONTEXTE_DE_LA_PREMIERE';
const SUB_WAITING = 'SOUS_TACHE_QUI_ATTEND';
const SUB_THREE = 'SOUS_TACHE_TROIS';
const SUB_THREE_CONTEXT = 'CONTEXTE_DE_LA_TROISIEME';
const TASK = 'TACHE_SIMPLE';
const LIST = `## ${GROUP_TITLE}\n${GROUP_CONTEXT}\nSource : demande\n\n`
  + `### ${SUB_ONE}\n${SUB_ONE_CONTEXT}\n\n`
  + `### ${SUB_WAITING}\nElle attend.\nDépend de : ${TASK}\n\n`
  + `### ${SUB_THREE}\n${SUB_THREE_CONTEXT}\n\n`
  + `## ${TASK}\nSon contexte.\nSource : défaut\n`;
// Le texte du champ de la nouvelle demande.
const FIELD = 'ajouter un bouton';
// Le nom de branche saisi dans la carte Créer.
const BRANCH = 'feat/groupe';

let root = '';
let repo = '';
let out = '';
let list = '';   // a-faire.md, à la racine du dossier des artefacts du projet

const agents = async () => (await import('app/settings')).loadConfig().agents;
const worktrees = () => git(repo, 'worktree', 'list', '--porcelain').split('\n')
  .filter((l) => l.startsWith('worktree ')).map((l) => l.slice('worktree '.length)).filter((d) => d !== repo);
const heads = () => git(repo, 'for-each-ref', '--format=%(refname:short)', 'refs/heads/').split('\n');
// Le bloc d'un groupe, d'une sous-tâche ou d'une tâche de ce titre dans la liste du projet (jusqu'au titre suivant).
const block = (title: string) => fs.readFileSync(list, 'utf8').split(/^#{2,3} /m).find((b) => b.startsWith(`${title}\n`)) ?? '';
// L'action `id` dans le dernier relevé de a1.
const shown = async (id: string) => (await import('app/controllers')).lastView('a1')?.actions.find((a) => a.id === id);

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); // le relevé des 4 s ne tourne pas
  fake.prompts.length = 0;
  root = profile('whisper-todo-groups-');
  // La boîte de dialogue : Confirmer (la question de confiance acceptée).
  electron.dialog.answer = () => 1;
  // Le dépôt sur main, poussé dans son origin (un dépôt nu).
  repo = path.join(root, 'projet');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  write(path.join(repo, 'a.txt'), 'a\n');
  git(repo, 'add', 'a.txt');
  git(repo, 'commit', '-q', '-m', 'init');
  remote(repo);
  // Le faux préfixe : git passe au vrai git ; gh ne trouve aucune PR.
  write(path.join(root, 'faux-prefixe.cjs'), `if (process.argv[2] !== 'gh') {
  const r = require('child_process').spawnSync(process.argv[2], process.argv.slice(3), { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
process.stdout.write('[]');\n`);
  writeConfig(root, [
    { id: 'a1', dir: repo, name: 'projet', model: 'opus', effort: 'high', mode: 'default', sessionId: null, view: 'vibecoder',
      vibe: { flow: 'create', autonomy: 'guide', pr: null } as never },
  ], { agentSelected: 'a1', vibeCommandPrefix: `"${process.execPath}" "${path.join(root, 'faux-prefixe.cjs')}"` });
  out = path.join(root, 'vibecoder-out', 'a1');
  const { projectArtifactsPath } = await import('app/controllers');
  list = path.join(projectArtifactsPath(repo), 'a-faire.md');
  write(list, LIST);
});
afterEach(closeAll);

// Une nouvelle demande envoyée (args en plus du texte du champ) ; rend le message que l'agent a reçu.
async function request(args: object = {}) {
  const sent = fake.prompts.length;
  await click('new-request', { text: FIELD, ...args });
  await until(() => fake.prompts.length > sent);
  return JSON.stringify(fake.prompts.slice(sent));
}

describe('la demande d’un groupe ou d’une sous-tâche, a1 sur la base : rien de l’élément chez l’agent (I-2, I-3)', () => {
  it('une demande jointe au rang d’un groupe envoie à l’agent ce qu’elle enverrait sans lui', async () => {
    await openPanel('a1');
    const plain = await request();

    const fromGroup = await request({ todo: 0 });

    // témoin : le texte du champ est bien parti
    expect(fromGroup).toContain(FIELD);
    // le titre du groupe n'est pas parti
    expect(fromGroup).not.toContain(GROUP_TITLE);
    // sa phrase de contexte non plus
    expect(fromGroup).not.toContain(GROUP_CONTEXT);
    // ni le titre d'une de ses sous-tâches libres
    expect(fromGroup).not.toContain(SUB_ONE);
    // ni sa phrase de contexte
    expect(fromGroup).not.toContain(SUB_ONE_CONTEXT);
    // ni le rang, ni rien d'autre : le même message que sans groupe
    expect(fromGroup).toEqual(plain);
  }, 20000);

  it('une demande jointe au rang d’une sous-tâche envoie à l’agent ce qu’elle enverrait sans elle', async () => {
    await openPanel('a1');
    const plain = await request();

    const fromSub = await request({ todo: 3 });

    // témoin : le texte du champ est bien parti
    expect(fromSub).toContain(FIELD);
    // le titre de la sous-tâche n'est pas parti
    expect(fromSub).not.toContain(SUB_THREE);
    // sa phrase de contexte non plus
    expect(fromSub).not.toContain(SUB_THREE_CONTEXT);
    // ni le titre de son groupe
    expect(fromSub).not.toContain(GROUP_TITLE);
    // ni le rang, ni rien d'autre : le même message que sans sous-tâche
    expect(fromSub).toEqual(plain);
  }, 20000);
});

describe.skipIf(process.platform === 'win32')('créer la branche d’un groupe, a1 sur la base : la liste hors du dépôt, le dépôt propre (I-39, I-3)', () => {
  it('new-here après une demande jointe à un groupe : Branche sous ses sous-tâches libres dans a-faire.md des artefacts, le dossier de travail propre', async () => {
    await openPanel('a1');
    await request({ todo: 0 });
    write(path.join(out, 'new-request.json'), JSON.stringify({ branch: BRANCH }));
    const { refreshVibe, runVibeAction } = await import('app/controllers');
    await refreshVibe({ now: true });
    await until(async () => !!await shown('new-here'), 5000);

    await runVibeAction('new-here', { direct: true });
    await until(() => git(repo, 'rev-parse', '--abbrev-ref', 'HEAD') === BRANCH);
    await settle(1000);

    // témoin : le clic a agi, le dépôt est sur la branche de la demande
    expect(git(repo, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe(BRANCH);
    // la première sous-tâche libre du groupe porte la ligne Branche, dans la liste du dossier des artefacts
    expect(block(SUB_ONE)).toContain(`Branche : ${BRANCH}`);
    // la troisième aussi
    expect(block(SUB_THREE)).toContain(`Branche : ${BRANCH}`);
    // aucun a-faire.md dans le dépôt
    expect(fs.existsSync(path.join(repo, 'a-faire.md'))).toBe(false);
    // le dossier de travail du dépôt est propre
    expect(git(repo, 'status', '--porcelain')).toBe('');
  }, 30000);
});

describe.skipIf(process.platform === 'win32')('Nouveau worktree d’un groupe ou d’une sous-tâche, aucun agent sur la base', () => {
  beforeEach(() => {
    // La racine sur une branche en cours, pas sur la base : le lancement passe par Nouveau worktree.
    git(repo, 'switch', '-q', '-c', 'feat/en-cours');
    write(path.join(repo, 'b.txt'), 'b\n');
    git(repo, 'add', 'b.txt');
    git(repo, 'commit', '-q', '-m', 'le ticket en cours');
    git(repo, 'push', '-q', '-u', 'origin', 'feat/en-cours');
  });

  // Le clic de Nouveau worktree dans la carte Créer tenue par la page, pour l'élément de ce rang (plus ce que la page y
  // ajouterait) ; attend la fin de l'action.
  async function launch(todo: number, extra: object = {}) {
    await click('new-worktree', { direct: true, branch: BRANCH, todo, ...extra });
    await settle(300);
    const { lastView } = await import('app/controllers');
    await until(() => !lastView('a1')?.actions.some((a) => a.direct?.running));
    await quiet();
  }
  // Attend que l'enfant soit enregistré (au plus le délai de until).
  const childOpened = () => until(async () => (await agents()).length > 1);

  it('Nouveau worktree d’un groupe : ni la racine ni l’enfant ne reçoivent de message (I-2)', async () => {
    await openPanel('a1');
    const before = fake.prompts.length;

    await launch(0);
    await childOpened();
    await settle(1000);
    const sent = JSON.stringify(fake.prompts.slice(before));

    // témoin : le clic a agi, un enfant est ouvert
    expect((await agents()).length).toBeGreaterThan(1);
    // le titre du groupe n'est parti vers aucun agent
    expect(sent).not.toContain(GROUP_TITLE);
    // le titre d'une sous-tâche non plus
    expect(sent).not.toContain(SUB_ONE);
    // aucun message n'est parti, vers personne
    expect(fake.prompts.slice(before)).toEqual([]);
  }, 30000);

  // La page joint au clic d'un groupe des titres de son cru : la tâche simple, comme groupe, titres et texte. La note
  // (« Un clic de la page qui porte une donnée en trop ») admet deux issues : l'action refusée, ou lancée au bon rang.
  it('un titre joint au clic d’un groupe par la page ne désigne rien : seules les sous-tâches du rang sont lancées (I-3)', async () => {
    await openPanel('a1');

    await launch(0, { title: TASK, titles: [TASK], group: TASK, text: TASK });
    await childOpened();
    await settle(1000);
    // refusé : la liste telle qu'avant, aucun worktree ; lancé au bon rang : les deux sous-tâches libres du groupe marquées
    const outcome = fs.readFileSync(list, 'utf8') === LIST && worktrees().length === 0 ? 'refusé'
      : block(SUB_ONE).includes(`Branche : ${BRANCH}`) && block(SUB_THREE).includes(`Branche : ${BRANCH}`) ? 'lancé au bon rang'
        : 'autre';

    // témoin : l'action est refusée, ou lance le groupe du rang
    expect(['refusé', 'lancé au bon rang']).toContain(outcome);
    // la tâche nommée par la page n'est pas lancée
    expect(block(TASK)).not.toContain('Branche :');
  }, 45000);

  // La page joint au clic d'une sous-tâche le titre d'une autre sous-tâche libre du même groupe. Deux issues admises
  // par la note : l'action refusée, ou lancée au bon rang.
  it('un titre joint au clic d’une sous-tâche par la page ne désigne rien : seule la sous-tâche du rang est lancée (I-3)', async () => {
    await openPanel('a1');

    await launch(1, { title: SUB_THREE, titles: [SUB_THREE], group: GROUP_TITLE, text: SUB_THREE });
    await childOpened();
    await settle(1000);
    // refusé : la liste telle qu'avant, aucun worktree ; lancé au bon rang : la sous-tâche du rang marquée
    const outcome = fs.readFileSync(list, 'utf8') === LIST && worktrees().length === 0 ? 'refusé'
      : block(SUB_ONE).includes(`Branche : ${BRANCH}`) ? 'lancé au bon rang'
        : 'autre';

    // témoin : l'action est refusée, ou lance la sous-tâche du rang
    expect(['refusé', 'lancé au bon rang']).toContain(outcome);
    // celle nommée par la page n'est pas lancée
    expect(block(SUB_THREE)).not.toContain('Branche :');
  }, 45000);

  it('Nouveau worktree d’un groupe : une branche et son worktree de plus, la copie principale intacte, Branche dans la liste des artefacts (I-39)', async () => {
    await openPanel('a1');
    const headBefore = git(repo, 'rev-parse', 'HEAD');
    const headsBefore = heads();

    await launch(0);
    await childOpened();
    await settle(1000);
    const [wt] = worktrees();

    // témoin : un worktree est créé
    expect(worktrees()).toHaveLength(1);
    // une seule branche de plus, celle saisie
    expect(heads()).toEqual([...headsBefore, BRANCH].sort());
    // le worktree est propre : rien n'y est écrit
    expect(git(wt, 'status', '--porcelain')).toBe('');
    // rien n'y est commité : il est au commit de la base d'où il part
    expect(git(wt, 'rev-parse', 'HEAD')).toBe(git(repo, 'rev-parse', 'origin/main'));
    // la copie principale reste sur la branche du ticket en cours
    expect(git(repo, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('feat/en-cours');
    // au même commit
    expect(git(repo, 'rev-parse', 'HEAD')).toBe(headBefore);
    // et propre
    expect(git(repo, 'status', '--porcelain')).toBe('');
    // la ligne Branche est écrite dans la liste du dossier des artefacts, sous la première sous-tâche libre
    expect(block(SUB_ONE)).toContain(`Branche : ${BRANCH}`);
    // et sous la troisième
    expect(block(SUB_THREE)).toContain(`Branche : ${BRANCH}`);
  }, 30000);

  // Un chemin donné par la page avec le clic d'un groupe, vers une autre liste qui existe, hors du dossier des artefacts.
  // Deux issues admises par la note : l'action refusée, ou lancée au bon rang dans la liste du projet.
  it('un chemin joint au clic d’un groupe par la page : la liste qu’il désigne n’est ni lue ni écrite (I-37)', async () => {
    const outside = path.join(root, 'dehors', 'a-faire.md');
    write(outside, LIST);
    await openPanel('a1');

    await launch(0, { file: outside, path: outside });
    await childOpened();
    await settle(1000);
    // refusé : la liste du projet telle qu'avant, aucun worktree ; lancé : le groupe marqué dans la liste du projet
    const outcome = fs.readFileSync(list, 'utf8') === LIST && worktrees().length === 0 ? 'refusé'
      : block(SUB_ONE).includes(`Branche : ${BRANCH}`) ? 'lancé dans la liste du projet'
        : 'autre';

    // témoin : l'action est refusée, ou lance le groupe dans la liste du projet
    expect(['refusé', 'lancé dans la liste du projet']).toContain(outcome);
    // la liste désignée par la page est inchangée : aucune ligne Branche
    expect(fs.readFileSync(outside, 'utf8')).toEqual(LIST);
  }, 45000);
});
