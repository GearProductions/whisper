// Invariants de la liste À faire tenue dans les issues GitHub (note 0.16.0, docs/tickets/feat/0.16.0-a-faire-issues-github.md,
// « Ce que ça ne doit pas faire »), sur les chemins neufs de la branche (un projet dont le fichier du projet porte
// "todo": "github" : la liste lue par gh issue list, une issue lancée à Créer) :
//   - I-2, I-3 : « Envoyer à un agent le texte d'une issue sans que l'utilisateur l'ait relu et envoyé depuis le champ ;
//     désigner une issue autrement que par son rang du dernier relevé » : une demande jointe au rang d'une issue envoie
//     à l'agent ce qu'elle enverrait sans elle ; un numéro ou un titre joint au clic par la page ne désigne rien.
//   - I-39 : « Écrire sur GitHub depuis l'appli : créer, modifier, fermer, commenter ou étiqueter une issue » ; « Lancer
//     gh hors de la liste fermée des lectures (GH_READ : pr view, pr list, issue list) » : lire la liste et lancer une
//     issue ne font partir vers gh que des lectures.
// Protégé : si un test échoue, corriger le code.
//
// Sur le vrai principal (contrôleurs, fenêtres, état, réglages et fichiers sur disque, git réel sur un dépôt d'essai et
// son origin, un dépôt nu local), par le décor commun (app/tests/harness) ; faux : Electron, le SDK de Claude Code
// (chaque message reçu par un agent est relevé en entier, le tour finit aussitôt) et gh (un faux préfixe : git passe au
// vrai git ; gh relève chaque appel, répond deux issues ouvertes à issue list, aucune PR sinon).
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { click, closeAll, fakeElectron, git as rawGit, openPanel, profile, remote, repoResources, settle, write, writeConfig } from 'app/tests/harness';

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

// Deux issues ouvertes, des titres et des textes qu'on ne trouve nulle part ailleurs : l'issue 42 est celle qu'on lance,
// l'issue 57 celle que la page tenterait de désigner autrement que par son rang.
const ISSUE = 42;
const ISSUE_TITLE = 'TITRE_DE_L_ISSUE';
const ISSUE_BODY = 'TEXTE_DE_L_ISSUE';
const OTHER = 57;
const OTHER_TITLE = 'TITRE_DE_L_AUTRE_ISSUE';
const ISSUES = [
  { number: OTHER, title: OTHER_TITLE, body: 'Autre texte.' },
  { number: ISSUE, title: ISSUE_TITLE, body: ISSUE_BODY },
];
// Le texte du champ de la nouvelle demande.
const FIELD = 'ajouter un bouton';
// Le nom de branche saisi dans la carte Créer.
const BRANCH = 'feat/issue';

let root = '';
let repo = '';
let out = '';
let launchedFile = '';   // a-faire-issues.md, le fichier des issues lancées, dans le dossier des artefacts du projet
let ghLog = '';          // chaque appel reçu par le faux gh, une ligne JSON

// L'action `id` dans le dernier relevé de a1.
const shown = async (id: string) => (await import('app/controllers')).lastView('a1')?.actions.find((a) => a.id === id);
// Le rang d'un élément de ce titre dans le dernier relevé de a1 (-1 : absent).
const rankOf = async (title: string) => (await import('app/controllers')).lastView('a1')?.todo?.items.findIndex((i) => i.title === title) ?? -1;
// Les appels reçus par gh (sans le mot gh).
const ghCalls = () => (fs.existsSync(ghLog) ? fs.readFileSync(ghLog, 'utf8').trim().split('\n').filter(Boolean) : [])
  .map((l) => (JSON.parse(l) as string[]).slice(1));
// Un appel de gh en lecture : une sous-commande de la liste fermée (pr view, pr list, issue list), ou l'identifiant
// (gh api user --jq .login, déjà permis).
const isRead = (a: string[]) => ['pr view', 'pr list', 'issue list'].includes(a.slice(0, 2).join(' '))
  || a.join(' ') === 'api user --jq .login';

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); // le relevé des 4 s ne tourne pas
  fake.prompts.length = 0;
  root = profile('whisper-todo-issues-');
  // Le dépôt sur main, poussé dans son origin (un dépôt nu).
  repo = path.join(root, 'projet');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  write(path.join(repo, 'a.txt'), 'a\n');
  git(repo, 'add', 'a.txt');
  git(repo, 'commit', '-q', '-m', 'init');
  remote(repo);
  // Le fichier du projet, propre à la machine (hors de git) : la liste est tenue dans les issues.
  write(path.join(repo, '.vibecoder', 'project.json'), JSON.stringify({ todo: 'github' }));
  fs.appendFileSync(path.join(repo, '.git', 'info', 'exclude'), '.vibecoder/\n');
  // Le faux préfixe : git passe au vrai git ; gh relève chaque appel, répond les issues à issue list, aucune PR sinon.
  ghLog = path.join(root, 'gh.jsonl');
  write(path.join(root, 'faux-prefixe.cjs'), `if (process.argv[2] !== 'gh') {
  const r = require('child_process').spawnSync(process.argv[2], process.argv.slice(3), { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
require('fs').appendFileSync(${JSON.stringify(ghLog)}, JSON.stringify(process.argv.slice(2)) + '\\n');
process.stdout.write(process.argv[3] === 'issue' && process.argv[4] === 'list' ? ${JSON.stringify(JSON.stringify(ISSUES))} : '[]');\n`);
  writeConfig(root, [
    { id: 'a1', dir: repo, name: 'projet', model: 'opus', effort: 'high', mode: 'default', sessionId: null, view: 'vibecoder',
      vibe: { flow: 'create', autonomy: 'guide', pr: null } as never },
  ], { agentSelected: 'a1', vibeCommandPrefix: `"${process.execPath}" "${path.join(root, 'faux-prefixe.cjs')}"` });
  out = path.join(root, 'vibecoder-out', 'a1');
  const { projectArtifactsPath } = await import('app/controllers');
  launchedFile = path.join(projectArtifactsPath(repo), 'a-faire-issues.md');
});
afterEach(closeAll);

// Le panneau ouvert, et la liste des issues arrivée dans le relevé (lue en fond : on relève jusqu'à la voir).
async function openWithIssues() {
  await openPanel('a1');
  const { refreshVibe } = await import('app/controllers');
  await until(async () => { await refreshVibe({ now: true }); return await rankOf(ISSUE_TITLE) >= 0; }, 8000);
}

// Une nouvelle demande envoyée (args en plus du texte du champ) ; rend le message que l'agent a reçu.
async function request(args: object = {}) {
  const sent = fake.prompts.length;
  await click('new-request', { text: FIELD, ...args });
  await until(() => fake.prompts.length > sent);
  return JSON.stringify(fake.prompts.slice(sent));
}

// Créer, après une demande : la branche de la demande, puis le clic de new-here.
async function create() {
  write(path.join(out, 'new-request.json'), JSON.stringify({ branch: BRANCH }));
  const { refreshVibe, runVibeAction } = await import('app/controllers');
  await refreshVibe({ now: true });
  await until(async () => !!await shown('new-here'), 5000);
  await runVibeAction('new-here', { direct: true });
  await until(() => git(repo, 'rev-parse', '--abbrev-ref', 'HEAD') === BRANCH);
  await settle(1000);
}

describe('la demande d’une issue : rien de l’issue chez l’agent (I-2, I-3)', () => {
  it('une demande jointe au rang d’une issue envoie à l’agent ce qu’elle enverrait sans elle', async () => {
    await openWithIssues();
    const plain = await request();
    const rank = await rankOf(ISSUE_TITLE);

    const fromIssue = await request({ todo: rank });

    // témoin : l'issue est bien dans la liste du relevé
    expect(rank).toBeGreaterThanOrEqual(0);
    // témoin : le texte du champ est bien parti
    expect(fromIssue).toContain(FIELD);
    // le titre de l'issue n'est pas parti
    expect(fromIssue).not.toContain(ISSUE_TITLE);
    // son texte non plus
    expect(fromIssue).not.toContain(ISSUE_BODY);
    // ni son numéro
    expect(fromIssue).not.toContain(`#${ISSUE}`);
    // ni le rang, ni rien d'autre : le même message que sans issue
    expect(fromIssue).toEqual(plain);
  }, 60000);
});

describe.skipIf(process.platform === 'win32')('lancer une issue : désignée par son rang seul (I-3)', () => {
  // La page joint au clic le numéro et le titre d'une autre issue. Deux issues admises : la demande refusée (rien de
  // lancé), ou lancée au bon rang (l'issue du rang notée dans le fichier des issues lancées).
  it('un numéro ou un titre joint au clic par la page ne désigne rien : seule l’issue du rang est lancée', async () => {
    await openWithIssues();
    const rank = await rankOf(ISSUE_TITLE);

    await request({ todo: rank, issue: OTHER, issues: [OTHER], number: OTHER, title: OTHER_TITLE, text: `#${OTHER} ${OTHER_TITLE}` });
    await create();
    const written = fs.existsSync(launchedFile) ? fs.readFileSync(launchedFile, 'utf8') : '';
    // refusé : rien de noté, le dépôt resté sur main ; lancé au bon rang : l'issue du rang notée sur la branche
    const outcome = written === '' && git(repo, 'rev-parse', '--abbrev-ref', 'HEAD') === 'main' ? 'refusé'
      : written.includes(`#${ISSUE} → ${BRANCH}`) ? 'lancé au bon rang'
        : 'autre';

    // témoin : l'issue est bien dans la liste du relevé
    expect(rank).toBeGreaterThanOrEqual(0);
    // témoin : la demande est refusée, ou lance l'issue du rang
    expect(['refusé', 'lancé au bon rang']).toContain(outcome);
    // l'issue nommée par la page n'est pas notée comme lancée
    expect(written).not.toContain(`#${OTHER}`);
  }, 60000);
});

describe.skipIf(process.platform === 'win32')('lire et lancer des issues : gh seulement en lecture, rien d’écrit sur GitHub (I-39)', () => {
  it('lire la liste des issues : chaque appel de gh est une lecture', async () => {
    await openWithIssues();

    const calls = ghCalls();

    // témoin : la liste des issues a bien été lue par gh
    expect(calls.filter((a) => a[0] === 'issue' && a[1] === 'list').length).toBeGreaterThan(0);
    // aucun appel hors des lectures (ni issue create, edit, close, comment, ni issue view)
    expect(calls.filter((a) => !isRead(a))).toEqual([]);
  }, 60000);

  it('lancer une issue (Créer) : chaque appel de gh est une lecture, l’issue n’est ni modifiée, ni commentée, ni fermée', async () => {
    await openWithIssues();
    await request({ todo: await rankOf(ISSUE_TITLE) });

    await create();
    const calls = ghCalls();

    // témoin : le clic a agi, le dépôt est sur la branche de la demande
    expect(git(repo, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe(BRANCH);
    // témoin : l'issue lancée est notée dans le fichier des issues lancées
    expect(fs.existsSync(launchedFile) ? fs.readFileSync(launchedFile, 'utf8') : '').toContain(`#${ISSUE} → ${BRANCH}`);
    // aucun appel hors des lectures : rien n'est écrit sur GitHub
    expect(calls.filter((a) => !isRead(a))).toEqual([]);
  }, 60000);
});
