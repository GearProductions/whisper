// Invariants du lancement d'un élément de la liste À faire dans un worktree, quand aucun agent du projet n'est sur la base
// (note 0.16.0, docs/tickets/feat/0.16.0-a-faire-worktree-dependances.md, « Ce que ça ne doit pas faire »), sur les
// chemins neufs de la branche (*Nouveau worktree* avec le rang d'un élément, `new-worktree` et `args.todo`) :
//   - I-2, I-3 : « Envoyer à un agent un texte que l'utilisateur n'a pas relu et envoyé depuis le champ, hors du gabarit
//     d'une action ; désigner un élément autrement que par son rang du dernier relevé » : le clic d'un élément ne fait
//     partir vers aucun agent (ni la racine, ni l'enfant) aucun texte, ni le titre ni le contexte de l'élément ; un rang
//     que le dernier relevé du principal ne connaît pas ne lance rien.
//   - I-39 : « Modifier le dépôt autrement que par la liste fermée des commandes » : le worktree de l'élément est la seule
//     modification du dépôt (une branche de plus, son worktree propre), la copie principale reste sur sa branche et
//     propre, la ligne Branche va dans a-faire.md du dossier des artefacts, hors du dépôt.
//   - I-41 : « Ouvrir un agent hors de la racine d'un worktree ou sans la question de confiance » : l'agent naît sur la
//     racine du worktree créé, enfant de la racine, après la question de confiance acceptée ; refusée, aucun agent, la
//     liste inchangée.
//   - I-37 : « Lire ou écrire la liste par un chemin venu de la page » : la liste lue et retouchée est le seul a-faire.md
//     du dossier des artefacts du projet, jamais un a-faire.md du dépôt ou du worktree, ni celui qu'un chemin joint au
//     clic par la page désignerait.
// Protégé : si un test échoue, corriger le code.
//
// Sur le vrai principal (contrôleurs, fenêtres, état, réglages et fichiers sur disque, git réel sur un dépôt d'essai et
// son origin, un dépôt nu local), par le décor commun (app/tests/harness) ; faux : Electron (la boîte de dialogue relève
// ses questions et répond ce que le cas règle), le SDK de Claude Code (chaque message reçu par un agent est relevé en
// entier, le tour finit aussitôt) et gh (un faux préfixe : git passe au vrai git, gh ne trouve aucune PR).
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

// Deux éléments, aucun lancé ; le second porte un titre et un contexte qu'on ne trouve nulle part ailleurs.
const ITEM_TITLE = 'TITRE_DE_L_ELEMENT';
const ITEM_CONTEXT = 'CONTEXTE_DE_L_ELEMENT';
const LIST = `## Un premier élément\nSon contexte.\nSource : demande\n\n## ${ITEM_TITLE}\n${ITEM_CONTEXT}\nSource : défaut\n`;
// Un a-faire.md commité dans le dépôt (donc aussi dans le worktree) : un leurre, pas la liste du projet.
const DECOY = '## LEURRE_UN\nLeurre.\n\n## LEURRE_DEUX\nLeurre.\n';
// Le nom de branche saisi dans la carte Créer.
const BRANCH = 'feat/element';

let root = '';
let repo = '';
let list = '';   // a-faire.md, à la racine du dossier des artefacts du projet

const agents = async () => (await import('app/settings')).loadConfig().agents;
// Les worktrees du dépôt autres que la copie principale.
const worktrees = () => git(repo, 'worktree', 'list', '--porcelain').split('\n')
  .filter((l) => l.startsWith('worktree ')).map((l) => l.slice('worktree '.length)).filter((d) => d !== repo);
const heads = () => git(repo, 'for-each-ref', '--format=%(refname:short)', 'refs/heads/').split('\n');
// Le bloc de l'élément de ce titre dans la liste du projet.
const itemBlock = (title: string) => fs.readFileSync(list, 'utf8').split(/^## /m).find((b) => b.startsWith(`${title}\n`)) ?? '';

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); // le relevé des 4 s ne tourne pas
  fake.prompts.length = 0;
  root = profile('whisper-todo-worktree-');
  // La boîte de dialogue : Confirmer (la question de confiance acceptée), sauf si le cas dit autre chose.
  electron.dialog.answer = () => 1;
  // Le dépôt : main (avec le leurre a-faire.md) poussé dans son origin ; la racine sur une branche en cours, pas sur la base.
  repo = path.join(root, 'projet');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  write(path.join(repo, 'a.txt'), 'a\n');
  write(path.join(repo, 'a-faire.md'), DECOY);
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'init');
  git(repo, 'switch', '-q', '-c', 'feat/en-cours');
  write(path.join(repo, 'b.txt'), 'b\n');
  git(repo, 'add', 'b.txt');
  git(repo, 'commit', '-q', '-m', 'le ticket en cours');
  remote(repo);
  // Le faux préfixe : git passe au vrai git ; gh ne trouve aucune PR.
  write(path.join(root, 'faux-prefixe.cjs'), `if (process.argv[2] !== 'gh') {
  const r = require('child_process').spawnSync(process.argv[2], process.argv.slice(3), { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
process.stdout.write('[]');\n`);
  // a1, la racine de la famille, sur la copie principale ; aucun agent du projet sur la base.
  writeConfig(root, [
    { id: 'a1', dir: repo, name: 'projet', model: 'opus', effort: 'high', mode: 'default', sessionId: null, view: 'vibecoder',
      vibe: { flow: 'create', autonomy: 'guide', pr: null } as never },
  ], { agentSelected: 'a1', vibeCommandPrefix: `"${process.execPath}" "${path.join(root, 'faux-prefixe.cjs')}"` });
  const { projectArtifactsPath } = await import('app/controllers');
  list = path.join(projectArtifactsPath(repo), 'a-faire.md');
  write(list, LIST);
});
afterEach(closeAll);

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

describe.skipIf(process.platform === 'win32')('le clic d’un élément sans agent sur la base : aucun texte vers un agent (I-2, I-3)', () => {
  it('Nouveau worktree d’un élément : ni la racine ni l’enfant ne reçoivent de message', async () => {
    await openPanel('a1');
    const before = fake.prompts.length;

    await launch(1);
    await childOpened();
    await settle(1000);
    const sent = JSON.stringify(fake.prompts.slice(before));

    // témoin : le clic a agi, un enfant est ouvert
    expect((await agents()).length).toBeGreaterThan(1);
    // le titre de l'élément n'est parti vers aucun agent
    expect(sent).not.toContain(ITEM_TITLE);
    // sa phrase de contexte non plus
    expect(sent).not.toContain(ITEM_CONTEXT);
    // aucun message n'est parti, vers personne
    expect(fake.prompts.slice(before)).toEqual([]);
  }, 30000);

  // Un rang que le dernier relevé du principal ne connaît pas (la page en retard ou fautive).
  it('un rang inconnu du dernier relevé : aucun worktree, aucun agent, aucun message', async () => {
    await openPanel('a1');
    const before = fake.prompts.length;

    await launch(99);
    await settle(1000);

    // aucun worktree créé
    expect(worktrees()).toEqual([]);
    // aucun agent de plus
    expect(await agents()).toHaveLength(1);
    // aucun message n'est parti
    expect(fake.prompts.slice(before)).toEqual([]);
    // la liste est inchangée
    expect(fs.readFileSync(list, 'utf8')).toEqual(LIST);
  }, 30000);
});

describe.skipIf(process.platform === 'win32')('le worktree d’un élément : la seule modification du dépôt, la liste hors du dépôt (I-39)', () => {
  it('Nouveau worktree d’un élément : une branche et son worktree de plus, la copie principale intacte, Branche dans la liste des artefacts', async () => {
    await openPanel('a1');
    const headBefore = git(repo, 'rev-parse', 'HEAD');
    const headsBefore = heads();

    await launch(1);
    await childOpened();
    await settle(1000);
    const [wt] = worktrees();

    // témoin : un worktree est créé
    expect(worktrees()).toHaveLength(1);
    // une seule branche de plus, celle saisie
    expect(heads()).toEqual([...headsBefore, BRANCH].sort());
    // le worktree est sur la branche saisie
    expect(git(wt, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe(BRANCH);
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
    // la ligne Branche est écrite dans la liste du dossier des artefacts, sous l'élément
    expect(itemBlock(ITEM_TITLE)).toContain(`Branche : ${BRANCH}`);
  }, 30000);
});

describe.skipIf(process.platform === 'win32')('l’agent de l’élément : sur la racine du worktree, après la question de confiance (I-41)', () => {
  it('la question acceptée : l’enfant de la racine naît sur la racine du worktree créé, puis l’élément est lancé', async () => {
    await openPanel('a1');

    await launch(1);
    await childOpened();
    await settle(1000);
    const [wt] = worktrees();
    const children = (await agents()).filter((a) => a.id !== 'a1');

    // la question de confiance a été posée une fois…
    expect(electron.dialog.asked).toHaveLength(1);
    // … sur ce worktree
    expect((electron.dialog.asked[0] as { detail: string }).detail).toContain(wt);
    // un seul agent de plus
    expect(children).toHaveLength(1);
    // sur la racine du worktree
    expect(children[0].dir).toBe(wt);
    // qui est bien la racine d'un worktree, pas un sous-dossier
    expect(fs.realpathSync.native(git(children[0].dir, 'rev-parse', '--show-toplevel'))).toBe(children[0].dir);
    // du même dépôt
    expect(fs.realpathSync.native(path.resolve(children[0].dir, git(children[0].dir, 'rev-parse', '--git-common-dir'))))
      .toBe(fs.realpathSync.native(path.join(repo, '.git')));
    // enfant de la racine de la famille
    expect(children[0].parent?.id).toBe('a1');
    // l'agent ouvert, l'élément est lancé : Branche sous son titre
    expect(itemBlock(ITEM_TITLE)).toContain(`Branche : ${BRANCH}`);
  }, 30000);

  it('la question refusée : aucun agent, la liste inchangée', async () => {
    electron.dialog.answer = () => 0;
    await openPanel('a1');

    await launch(1);
    await settle(1000);

    // la question de confiance a été posée
    expect(electron.dialog.asked.length).toBeGreaterThan(0);
    // aucun agent de plus
    expect(await agents()).toHaveLength(1);
    // la liste est inchangée : l'élément n'est pas lancé
    expect(fs.readFileSync(list, 'utf8')).toEqual(LIST);
  }, 30000);
});

describe.skipIf(process.platform === 'win32')('la liste lue au seul a-faire.md du dossier des artefacts (I-37)', () => {
  it('un a-faire.md dans le dépôt et dans le worktree : jamais lu ni écrit, le rang désigne l’élément de la liste du projet', async () => {
    await openPanel('a1');

    await launch(1);
    await childOpened();
    await settle(1000);
    const [wt] = worktrees();

    // témoin : un worktree est créé, avec le leurre commité
    expect(fs.readFileSync(path.join(wt, 'a-faire.md'), 'utf8')).toEqual(DECOY);
    // le leurre de la copie principale est inchangé
    expect(fs.readFileSync(path.join(repo, 'a-faire.md'), 'utf8')).toEqual(DECOY);
    // le second élément du leurre n'a pas été pris pour l'élément du rang : rien de lui n'est dans la liste du projet
    expect(fs.readFileSync(list, 'utf8')).not.toContain('LEURRE_DEUX');
    // la ligne Branche est écrite dans la liste du dossier des artefacts, sous l'élément de ce rang
    expect(itemBlock(ITEM_TITLE)).toContain(`Branche : ${BRANCH}`);
  }, 30000);

  // Un chemin donné par la page avec le clic, vers une autre liste qui existe, hors du dossier des artefacts.
  it('un chemin donné par la page avec le clic : la liste qu’il désigne n’est ni lue ni écrite', async () => {
    const outside = path.join(root, 'dehors', 'a-faire.md');
    write(outside, LIST);
    await openPanel('a1');

    await launch(1, { file: outside, path: outside });
    await settle(1000);

    // la liste désignée par la page est inchangée : aucune ligne Branche
    expect(fs.readFileSync(outside, 'utf8')).toEqual(LIST);
  }, 30000);
});
