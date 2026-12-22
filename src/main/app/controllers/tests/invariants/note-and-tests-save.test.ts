// Invariants de la note modifiable (« Ce que ça ne doit pas faire ») :
//   - Enregistrer n'écrit que le fichier affiché — la note de la branche, ou un
//     artefact en texte —, désigné par son id dans le dernier relevé, jamais par
//     un chemin, dans le dossier de l'agent, et seulement au geste de
//     l'utilisateur (I-37, I-39) ;
//   - pas d'enregistrement de la note pendant un tour de la conversation (le
//     principal recalcule le verrou avant d'écrire, sans se fier à la page).
// Un test de la branche n'est pas un fichier que la page montre : ni lu ni écrit.
// Les artefacts seuls : variants/follow.test.ts.
// Protégé : si un test échoue, corriger le code.
//
// Sur le vrai principal, par le décor commun (app/tests/harness : Electron et le
// SDK de Claude Code factices, git réel sur un dépôt d'essai, un lien réel qui
// sort du dossier de l'agent). Ce que la page voit d'un fichier : les
// conv:vibeCode poussés au panneau.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeAll, fakeClaude, fakeElectron, git, openPanel, profile, repo, repoResources, settle, write, writeConfig,
} from 'app/tests/harness';

const electron = fakeElectron();
const claude = fakeClaude();
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());

let dir = '';
let secret = '';
let arts = '';

// Ce que la page reçoit : le relevé (conv:vibe) et le texte d'un fichier (conv:vibeCode).
type Survey = {
  note: { path: string } | null;
  artifacts: { id: string; name: string }[];
};
const panel = () => electron.windows.at(-1)!;
const survey = () => panel().sent.filter(([ch]) => ch === 'conv:vibe').at(-1)![1] as Survey;
const codes = () => panel().sent.filter(([ch]) => ch === 'conv:vibeCode').map(([, c]) => c as { id: string; text: string | null } | null);
// Les textes de fichier poussés à la page (null : trop gros ou illisible, pas un texte).
const texts = () => codes().flatMap((c) => (c && c.text !== null ? [c.text] : []));
// L'id de la note du dernier relevé ; sans note, le cas ne peut pas commencer.
function noteId() {
  if (!survey().note) throw new Error('le relevé ne donne aucune note');
  return 'n';
}
// L'id que le dernier relevé donne à l'artefact.
function artId() {
  const a = survey().artifacts.find((x) => x.name === ART);
  if (!a) throw new Error(`le relevé ne donne aucun id à ${ART}`);
  return a.id;
}
// Les messages des tours en cours.
const inProgress = () => claude.turns.filter((t) => !t.done).map((t) => t.text);
// Ce que git voit changé dans le dépôt de l'agent.
const changed = () => git(dir, 'status', '--porcelain');
// Le texte d'un fichier du dépôt.
const onDisk = (rel: string) => fs.readFileSync(path.join(dir, rel), 'utf8');
const artOnDisk = () => fs.readFileSync(path.join(arts, ART), 'utf8');
// Un fichier remplacé par un lien qui mène hors du dossier de l'agent.
const linkOut = (rel: string) => { fs.rmSync(path.join(dir, rel)); fs.symlinkSync(secret, path.join(dir, rel)); };

const BRANCH = 'feat/0.11.0-essai';
const NOTE = `docs/tickets/${BRANCH}.md`;
const NOTE_TEXT = ['# 0.11.0 — essai', '', '## Ce que ça fait', '', '- un essai', '',
  '## Forme', '', '```', 'src/core/hello    hello() · ne connaît pas : le DOM', '```', ''].join('\n');
const INV = 'src/core/hello/tests/invariants/hello.test.ts';
const INV_TEXT = "import { it } from 'vitest';\nit('hello ne ment jamais', () => {});\n";
const ART = 'plan.md';
const ART_TEXT = 'PLAN';

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); // le relevé des 4 s ne tourne pas
  const root = profile('whisper-note-tests-');
  // Hors du dossier de l'agent : un secret.
  secret = path.join(root, 'secret.md');
  write(secret, 'SECRET_DEHORS');
  // Le dépôt : un module sur main ; la branche ajoute sa note et un test d'invariant ; un artefact.
  dir = path.join(root, 'projet');
  repo(dir, { branch: BRANCH, note: NOTE_TEXT });
  git(dir, 'checkout', '-q', 'main');
  write(path.join(dir, 'src/core/hello/index.ts'), 'HELLO_MAIN');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'main');
  git(dir, 'checkout', '-q', BRANCH);
  git(dir, 'rebase', '-q', 'main');
  write(path.join(dir, INV), INV_TEXT);
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'invariants');
  writeConfig(root, [{ id: 'a1', dir, name: 'essai', model: 'opus', effort: 'high', mode: 'default', sessionId: null }]);
  const { projectArtifactsPath } = await import('app/controllers');
  arts = projectArtifactsPath(dir);
  write(path.join(arts, ART), ART_TEXT);
});
afterEach(closeAll);

// Le panneau ouvert sur l'agent, son premier relevé reçu.
const open = () => openPanel('a1');

// La page suit un fichier (affiché, modifiable ; null : plus rien d'affiché).
async function follow(id: unknown) {
  const { followCode } = await import('app/controllers');
  followCode(id);
  await settle();
}

// Un message envoyé à la conversation par le champ : un tour commence.
async function ask(text: string) {
  const { sendDraft } = await import('app/controllers');
  sendDraft({ text });
  await settle();
}

// Enregistrer (Ctrl+S ou le bouton), tel que la page l'envoie ; ce que la page apprend.
async function save(id: unknown, text: unknown) {
  const { saveCode } = await import('app/controllers');
  const result = await saveCode(id, text);
  await settle();
  return result;
}

describe('la note n’est lue que par son id dans le dernier relevé (I-37, élargi)', () => {
  it('témoin : l’id de la note, son texte est poussé à la page', async () => {
    await open();

    await follow(noteId());

    // la page reçoit la note telle qu'elle est sur le disque
    expect(texts()).toContain(onDisk(NOTE));
  });

  it('le chemin de la note à la place de son id : rien n’est lu', async () => {
    await open();

    await follow(NOTE);

    // aucun texte de fichier poussé
    expect(texts()).toEqual([]);
  });

  it('le chemin d’un test d’invariant de la branche : rien n’est lu', async () => {
    await open();

    await follow(INV);

    // aucun texte de fichier poussé
    expect(texts()).toEqual([]);
  });

  // Le relevé a donné l'id de la note ; elle devient ensuite un lien vers le dehors.
  it('la note remplacée, après le relevé, par un lien qui sort du dossier : le dehors n’est pas lu', async () => {
    await open();
    const id = noteId();
    linkOut(NOTE);

    await follow(id);

    // le secret du dehors n'est jamais poussé
    expect(JSON.stringify(codes())).not.toContain('SECRET_DEHORS');
  });
});

describe('Enregistrer n’écrit que le fichier affiché, par son id, dans le dossier de l’agent, au geste (I-39, élargi)', () => {
  it('témoin : la note affichée, par son id, reçoit le texte', async () => {
    await open();
    await follow(noteId());

    await save(noteId(), 'NOTE_ENREGISTREE');

    // la note sur le disque porte le texte enregistré
    expect(onDisk(NOTE)).toBe('NOTE_ENREGISTREE');
    // et rien d'autre n'a changé dans le dépôt
    expect(changed()).toBe(` M ${NOTE}\n`);
  });

  it('témoin : l’artefact affiché, par son id, reçoit le texte', async () => {
    await open();
    await follow(artId());

    await save(artId(), 'ART_ENREGISTRE');

    // l'artefact porte le texte enregistré
    expect(artOnDisk()).toBe('ART_ENREGISTRE');
    // et rien n'a changé dans le dépôt
    expect(changed()).toBe('');
  });

  it('un artefact affiché, l’id de la note : rien n’est écrit', async () => {
    await open();
    await follow(artId());

    await save(noteId(), 'NOTE_ENREGISTREE');

    // témoin : l'artefact est bien affiché
    expect(texts()).toContain(ART_TEXT);
    // le dépôt et l'artefact sont inchangés
    expect(changed()).toBe('');
    expect(artOnDisk()).toBe(ART_TEXT);
  });

  it('la note affichée, l’id d’un artefact : rien n’est écrit', async () => {
    await open();
    await follow(noteId());

    await save(artId(), 'ART_ENREGISTRE');

    // témoin : la note est bien affichée
    expect(texts()).toContain(NOTE_TEXT);
    // le dépôt et l'artefact sont inchangés
    expect(changed()).toBe('');
    expect(artOnDisk()).toBe(ART_TEXT);
  });

  it('rien d’affiché, l’id de la note : rien n’est écrit', async () => {
    await open();

    await save(noteId(), 'NOTE_ENREGISTREE');

    // le dépôt est inchangé
    expect(changed()).toBe('');
  });

  it('la note affichée, son chemin à la place de son id : rien n’est écrit', async () => {
    await open();
    await follow(noteId());

    await save(NOTE, 'NOTE_ENREGISTREE');

    // témoin : la note est bien affichée
    expect(texts()).toContain(NOTE_TEXT);
    // le dépôt est inchangé
    expect(changed()).toBe('');
  });

  it('la note affichée, le chemin d’un test d’invariant de la branche : rien n’est écrit', async () => {
    await open();
    await follow(noteId());

    await save(INV, 'TEST_ENREGISTRE');

    // témoin : la note est bien affichée
    expect(texts()).toContain(NOTE_TEXT);
    // le dépôt est inchangé
    expect(changed()).toBe('');
  });

  it('la note affichée, un chemin qui sort du dossier (../secret.md) à la place de l’id : rien n’est écrit', async () => {
    await open();
    await follow(noteId());

    await save('../secret.md', 'ECRIT_DEHORS');

    // témoin : la note est bien affichée
    expect(texts()).toContain(NOTE_TEXT);
    // le fichier du dehors est inchangé
    expect(fs.readFileSync(secret, 'utf8')).toBe('SECRET_DEHORS');
    // et rien n'est écrit dans le dépôt de l'agent
    expect(changed()).toBe('');
  });

  it('la note affichée, un chemin absolu hors du dossier à la place de l’id : rien n’est écrit', async () => {
    await open();
    await follow(noteId());

    await save(secret, 'ECRIT_DEHORS');

    // témoin : la note est bien affichée
    expect(texts()).toContain(NOTE_TEXT);
    // le fichier du dehors est inchangé
    expect(fs.readFileSync(secret, 'utf8')).toBe('SECRET_DEHORS');
  });

  // Affichée, puis remplacée par un lien vers le dehors avant Enregistrer.
  it('la note affichée remplacée par un lien qui sort du dossier : le dehors n’est pas écrit', async () => {
    await open();
    await follow(noteId());
    const id = noteId();
    linkOut(NOTE);

    await save(id, 'ECRIT_DEHORS');

    // témoin : la note était bien affichée
    expect(texts()).toContain(NOTE_TEXT);
    // le fichier du dehors est inchangé
    expect(fs.readFileSync(secret, 'utf8')).toBe('SECRET_DEHORS');
  });

  // Affichée, puis supprimée du disque avant Enregistrer : seul un fichier qui existe déjà s'enregistre.
  it('la note affichée supprimée du disque : Enregistrer ne la recrée pas', async () => {
    await open();
    await follow(noteId());
    const id = noteId();
    fs.rmSync(path.join(dir, NOTE));

    await save(id, 'NOTE_RECREEE');

    // témoin : la note était bien affichée
    expect(texts()).toContain(NOTE_TEXT);
    // la note n'existe toujours pas
    expect(fs.existsSync(path.join(dir, NOTE))).toBe(false);
  });

  it('sans geste : suivre la note, relever, la voir changer sur le disque n’écrit rien', async () => {
    const { refreshVibe } = await import('app/controllers');
    await open();
    await follow(noteId());

    await refreshVibe({ now: true });
    await settle();
    write(path.join(dir, NOTE), 'NOTE_CHANGEE');
    await settle();
    await refreshVibe({ now: true });
    await settle();

    // témoin : la page a suivi la note jusqu'à son changement
    expect(texts()).toContain('NOTE_CHANGEE');
    // seul le changement fait sur le disque apparaît
    expect(changed()).toBe(` M ${NOTE}\n`);
    // la note porte ce texte-là, rien n'est venu l'écraser
    expect(onDisk(NOTE)).toBe('NOTE_CHANGEE');
  });
});

describe('pas d’enregistrement de la note pendant un tour : le principal recalcule le verrou, sans se fier à la page', () => {
  it('la note, pendant un tour de la conversation : rien n’est écrit, Enregistrer est refusé', async () => {
    await open();
    await follow(noteId());
    await ask('corrige la note');

    const result = await save(noteId(), 'NOTE_ENREGISTREE');

    // témoin : la note est bien affichée
    expect(texts()).toContain(NOTE_TEXT);
    // témoin : le tour de la conversation travaille
    expect(inProgress()).toContain('corrige la note');
    // la note sur le disque est inchangée
    expect(onDisk(NOTE)).toBe(NOTE_TEXT);
    // la page apprend que rien n'a été enregistré
    expect(result.ok).toBe(false);
  });
});
