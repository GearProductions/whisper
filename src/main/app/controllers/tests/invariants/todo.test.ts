// Invariants de la liste À faire d'un projet (note 0.16.0, docs/tickets/feat/0.16.0-a-faire.md,
// « Ce que ça ne doit pas faire »), sur les chemins neufs de la liste (la preuve des invariants a
// montré qu'aucun test d'avant n'y passait) :
//   - I-2, I-3 : « Envoyer à un agent un texte que l'utilisateur n'a pas mis dans le champ, hors du
//     gabarit d'une action et des valeurs du relevé ; ni ouvrir un canal qui lit ou copie un texte
//     fourni par la page » : une nouvelle demande jointe au rang d'un élément n'envoie à l'agent que
//     ce qu'elle enverrait sans lui, rien de l'élément ni du rang.
//   - I-37 : « Lire ou écrire hors du dossier prévu, ou désigner le fichier de la liste par un chemin
//     venu de la page » : ouvrir la liste ouvre toujours a-faire.md du dossier des artefacts du
//     projet, jamais un chemin donné par la page.
//   - I-39 : « Modifier le dépôt autrement que par la liste fermée des commandes » : créer la branche
//     d'un élément écrit « Branche : … » dans a-faire.md du dossier des artefacts, et laisse le
//     dossier de travail du dépôt propre.
// Protégé : si un test échoue, corriger le code.
//
// Sur le vrai principal (contrôleurs, fenêtres, état, réglages et fichiers sur disque, git réel sur
// un dépôt d'essai et son origin, un dépôt nu local), par le décor commun (app/tests/harness) ; faux :
// Electron, le SDK de Claude Code (chaque message reçu par un agent est relevé, le tour finit
// aussitôt), l'éditeur (relève ce qu'on lui fait ouvrir) et gh (un faux préfixe : git passe au vrai
// git, gh répond la PR 7 ouverte).
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { click, closeAll, fakeElectron, git as rawGit, openPanel, profile, remote, repoResources, settle, write, writeConfig } from 'app/tests/harness';

// Chaque message reçu par un agent ; chaque fichier que l'éditeur a ouvert.
const fake = { prompts: [] as unknown[], edited: [] as string[] };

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

// L'éditeur : relève ce qu'on lui fait ouvrir.
vi.mock('technicals/editor', () => ({
  findEditor: () => ({ name: 'éditeur', open: () => {}, openFile: (file: string) => { fake.edited.push(file); } }),
}));

// git rend ici sa sortie rognée.
const git = (cwd: string, ...args: string[]) => rawGit(cwd, ...args).trim();
const until = async (ok: () => boolean | Promise<boolean>, ms = 10000) => {
  for (const end = Date.now() + ms; !await ok() && Date.now() < end;) await settle(50);
};

// Deux éléments, aucun lancé ; le second porte un titre et un contexte qu'on ne trouve nulle part ailleurs.
const ITEM_TITLE = 'TITRE_DE_L_ELEMENT';
const ITEM_CONTEXT = 'CONTEXTE_DE_L_ELEMENT';
const LIST = `## Un premier élément\nSon contexte.\nSource : demande\n\n## ${ITEM_TITLE}\n${ITEM_CONTEXT}\nSource : défaut\n`;
// Le texte du champ de la nouvelle demande.
const FIELD = 'ajouter un bouton';

let root = '';
let repo = '';
let out = '';
let list = '';   // a-faire.md, à la racine du dossier des artefacts du projet

const branch = () => git(repo, 'rev-parse', '--abbrev-ref', 'HEAD');
// L'action `id` dans le dernier relevé de a1.
const shown = async (id: string) => (await import('app/controllers')).lastView('a1')?.actions.find((a) => a.id === id);

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); // le relevé des 4 s ne tourne pas
  fake.prompts.length = 0;
  fake.edited.length = 0;
  root = profile('whisper-todo-');
  // Le dépôt sur main, poussé dans son origin (un dépôt nu) : la nouvelle demande part de la base.
  repo = path.join(root, 'projet');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  write(path.join(repo, 'a.txt'), 'a\n');
  git(repo, 'add', 'a.txt');
  git(repo, 'commit', '-q', '-m', 'init');
  remote(repo);
  // Le faux préfixe : git passe au vrai git ; gh répond la PR 7 ouverte (pr list : aucune).
  write(path.join(root, 'faux-prefixe.cjs'), `if (process.argv[2] !== 'gh') {
  const r = require('child_process').spawnSync(process.argv[2], process.argv.slice(3), { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
process.stdout.write(process.argv.includes('list') ? '[]' : ${JSON.stringify(JSON.stringify({ number: 7, title: 'Essai', url: 'u', author: { login: 'bob' }, baseRefName: 'main', headRefName: 'feat/x', body: '', state: 'OPEN' }))});\n`);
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

describe('la nouvelle demande d’un élément : rien de l’élément ni du rang chez l’agent (I-2, I-3)', () => {
  it('une demande jointe au rang d’un élément envoie à l’agent ce qu’elle enverrait sans lui', async () => {
    await openPanel('a1');
    const plain = await request();

    const fromItem = await request({ todo: 1 });

    // témoin : le texte du champ est bien parti
    expect(fromItem).toContain(FIELD);
    // le titre de l'élément n'est pas parti
    expect(fromItem).not.toContain(ITEM_TITLE);
    // sa phrase de contexte non plus
    expect(fromItem).not.toContain(ITEM_CONTEXT);
    // ni le rang, ni rien d'autre : le même message que sans élément
    expect(fromItem).toEqual(plain);
  }, 20000);
});

describe('ouvrir la liste : le fichier du projet, jamais un chemin de la page (I-37)', () => {
  // Un chemin qui sort du dossier des artefacts, vers un fichier qui existe.
  it('ouvrir la liste avec un chemin donné par la page qui sort du dossier : seul a-faire.md du projet est ouvert', async () => {
    const outside = path.join(root, 'dehors', 'secret.md');
    write(outside, 'SECRET_DEHORS');
    await openPanel('a1');
    const { openVibeItem } = await import('app/controllers');

    await openVibeItem('todo', `${path.dirname(list)}/../../dehors/secret.md`);
    await settle();
    const opened = fake.edited.map((f) => fs.realpathSync.native(f));

    // le chemin donné par la page n'est pas ouvert
    expect(opened).not.toContain(outside);
    // la liste du projet, et elle seule, est ouverte
    expect(opened).toEqual([list]);
  }, 20000);
});

describe.skipIf(process.platform === 'win32')('créer la branche d’un élément : la liste hors du dépôt, le dépôt propre (I-39)', () => {
  it('new-here après une demande jointe à un élément : Branche écrite dans a-faire.md des artefacts, le dossier de travail propre', async () => {
    await openPanel('a1');
    await request({ todo: 1 });
    write(path.join(out, 'new-request.json'), JSON.stringify({ branch: 'feat/0.16.0-element' }));
    const { refreshVibe, runVibeAction } = await import('app/controllers');
    await refreshVibe({ now: true });
    await until(async () => !!await shown('new-here'), 5000);

    await runVibeAction('new-here', { direct: true });
    await until(() => branch() === 'feat/0.16.0-element');
    await settle(1000);

    // témoin : le clic a agi, le dépôt est sur la branche de la demande
    expect(branch()).toBe('feat/0.16.0-element');
    // la ligne Branche, celle de la branche créée, est écrite dans la liste du dossier des artefacts
    expect(fs.readFileSync(list, 'utf8')).toContain(`Branche : ${branch()}`);
    // aucun a-faire.md dans le dépôt
    expect(fs.existsSync(path.join(repo, 'a-faire.md'))).toBe(false);
    // le dossier de travail du dépôt est propre
    expect(git(repo, 'status', '--porcelain')).toBe('');
  }, 30000);
});
