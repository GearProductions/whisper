// Invariants du skill mesure (note 0.16.0, docs/tickets/feat/0.16.0-mode-mesure.md,
// « Ce que ça ne doit pas faire ») :
//   - écrire ailleurs que dans rapport/gains.html du dossier d'artefacts : jamais
//     dans les transcriptions de Claude Code (lues seulement), jamais dans le projet ;
//   - laisser sortir un texte de conversation : aucun appel réseau, aucun programme
//     lancé, rien dans la page que des nombres, des noms (branche, modèle, commande
//     ou skill) et des dates.
// Protégé : si un test échoue, corriger le code.
//
// Sur le vrai script (plugin/bin/measure.mjs, lancé par node, sans shell, depuis le
// projet) et de vrais fichiers : un dossier d'essai tient le home (ses transcriptions,
// celles d'un worktree et d'un sous-agent, son dossier d'artefacts), le projet et le
// dossier temporaire. Un relevé chargé avant le script (node --import) note chaque
// programme lancé et chaque appel réseau, puis le refuse.
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const MEASURE = path.resolve(__dirname, '../../resources/vibecoder/plugin/bin/measure.mjs');
const BRANCH = 'feat/mesure';
// Un texte de conversation (message, réponse, réflexion, outil, sous-agent, résumé) : jamais dans la page.
const SECRET = 'motdepasseZq8xConversation';
// Les arguments d'une commande : du texte de l'utilisateur, jamais dans la page (seul le nom de la commande l'est).
const ARGS_SECRET = 'argumentsPrivesK4wCommande';

// Le relevé : chaque programme lancé ou appel réseau est noté dans MEASURE_SPY_LOG, puis refusé.
const SPY = `
import fs from 'node:fs';
import module from 'node:module';
import cp from 'node:child_process';
import net from 'node:net';
import tls from 'node:tls';
import dns from 'node:dns';
import dgram from 'node:dgram';
import http from 'node:http';
import https from 'node:https';
const log = process.env.MEASURE_SPY_LOG;
const append = fs.appendFileSync;
const trap = (name) => () => { append(log, name + '\\n'); throw new Error('refusé : ' + name); };
for (const k of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) cp[k] = trap('program ' + k);
net.connect = trap('network net.connect');
net.createConnection = trap('network net.createConnection');
net.Socket.prototype.connect = trap('network socket.connect');
tls.connect = trap('network tls.connect');
dns.lookup = trap('network dns.lookup');
dns.resolve = trap('network dns.resolve');
dns.promises.lookup = trap('network dns.promises.lookup');
dgram.createSocket = trap('network dgram');
http.request = trap('network http.request');
http.get = trap('network http.get');
https.request = trap('network https.request');
https.get = trap('network https.get');
globalThis.fetch = trap('network fetch');
module.syncBuiltinESMExports();
`;
const spyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'measure-spy-'));
const spyFile = path.join(spyDir, 'spy.mjs');
fs.writeFileSync(spyFile, SPY);

// Un dossier d'essai : home (transcriptions du dépôt, d'un worktree, d'un sous-agent ; dossier
// d'artefacts et sa liste de références ; le projet), dossier temporaire. Le home est un lien
// (home → var/home, comme /home → /var/home) : le projet, donné par le lien, a ses transcriptions
// sous ses deux écritures (note, « Où ça casse ») — le dépôt sous -…-home-repo, le worktree sous
// -…-var-home-repo-worktrees-… ; les deux sont lues, aucune n'est écrite.
function tree() {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'measure-inv-')));
  const realHome = path.join(root, 'var', 'home');
  const home = path.join(root, 'home');
  fs.mkdirSync(realHome, { recursive: true });
  fs.symlinkSync(realHome, home, 'junction');
  const repo = path.join(home, 'repo');
  const tmp = path.join(root, 'tmp');
  // Écrit par son chemin réel : le relevé du dossier d'essai (snapshot) ne suit pas le lien.
  const artifacts = path.join(realHome, '.config', 'whisper-dictation', 'vibecoder-artifacts', 'k1');
  // Le dossier des transcriptions, d'après la note : chaque caractère ni lettre ni chiffre devient « - ».
  const projects = path.join(realHome, '.claude', 'projects');
  const repoDir = path.join(projects, repo.replace(/[^a-zA-Z0-9]/g, '-'));
  const worktreeDir = `${path.join(projects, path.join(realHome, 'repo').replace(/[^a-zA-Z0-9]/g, '-'))}-worktrees-feat-mesure`;
  for (const dir of [repo, tmp, path.join(artifacts, 'rapport'), path.join(repoDir, 's1', 'subagents'), worktreeDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(path.join(repo, 'README.md'), 'projet\n');
  fs.writeFileSync(path.join(artifacts, 'rapport', 'references.txt'), `${BRANCH}\n`);
  return { root, home, repo, tmp, artifacts, repoDir, worktreeDir };
}

const jsonl = (...lines: object[]) => lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
const usage = { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 300, cache_creation_input_tokens: 40,
  cache_creation: { ephemeral_5m_input_tokens: 40, ephemeral_1h_input_tokens: 0 } };
const user = (session: string, at: string, content: unknown) =>
  ({ type: 'user', sessionId: session, gitBranch: BRANCH, timestamp: at, uuid: `${session}-${at}`, message: { role: 'user', content } });
const assistant = (session: string, at: string, id: string, content: unknown[]) =>
  ({ type: 'assistant', sessionId: session, gitBranch: BRANCH, timestamp: at, uuid: `${session}-${at}`, requestId: `req-${id}`,
    message: { id: `msg-${id}`, type: 'message', role: 'assistant', model: 'claude-opus-5-5', content, usage } });

// Les transcriptions : une session sans commande, dont chaque texte est SECRET (et son sous-agent) ;
// une session d'un worktree (l'autre écriture du chemin) ouverte par /vibecoder:forme, ses arguments
// ARGS_SECRET, sa réponse SECRET.
function writeTranscripts(t: ReturnType<typeof tree>) {
  fs.writeFileSync(path.join(t.repoDir, 's1.jsonl'), jsonl(
    { type: 'summary', summary: SECRET, leafUuid: 'x' },
    user('s1', '2026-12-01T10:00:00.000Z', `Voici mon texte : ${SECRET}`),
    assistant('s1', '2026-12-01T10:01:00.000Z', 'a1', [
      { type: 'thinking', thinking: SECRET, signature: 'sig' },
      { type: 'text', text: SECRET },
      { type: 'tool_use', id: 'tu1', name: 'Read', input: { file_path: SECRET } },
    ]),
    user('s1', '2026-12-01T10:02:00.000Z', [{ type: 'tool_result', tool_use_id: 'tu1', content: SECRET }]),
  ));
  fs.writeFileSync(path.join(t.repoDir, 's1', 'subagents', 'agent-a1.jsonl'), jsonl(
    user('s1', '2026-12-01T10:03:00.000Z', SECRET),
    assistant('s1', '2026-12-01T10:04:00.000Z', 'a2', [{ type: 'text', text: SECRET }]),
  ));
  fs.writeFileSync(path.join(t.worktreeDir, 's2.jsonl'), jsonl(
    user('s2', '2026-12-02T09:00:00.000Z',
      `<command-message>vibecoder:forme</command-message>\n<command-name>/vibecoder:forme</command-name>\n<command-args>${ARGS_SECRET}</command-args>`),
    assistant('s2', '2026-12-02T09:01:00.000Z', 'a3', [{ type: 'text', text: SECRET }]),
  ));
}

// Le vrai script, lancé par node (sans shell) depuis le projet, le relevé chargé avant lui.
function measure(t: ReturnType<typeof tree>, spyLog: string) {
  const env = { PATH: process.env.PATH ?? '', HOME: t.home, USERPROFILE: t.home, CLAUDE_CONFIG_DIR: path.join(t.home, '.claude'),
    XDG_CONFIG_HOME: path.join(t.home, '.config'), APPDATA: path.join(t.home, '.config'), TMPDIR: t.tmp, TMP: t.tmp, TEMP: t.tmp,
    MEASURE_SPY_LOG: spyLog };
  return new Promise<void>((done) => {
    execFile(process.execPath, ['--import', pathToFileURL(spyFile).href, MEASURE, t.repo, t.artifacts],
      { cwd: t.repo, env, timeout: 20_000 }, () => done());
  });
}

// Un script témoin, lancé avec le relevé : il fait `code` ; le relevé rendu.
function witness(code: string) {
  const file = path.join(spyDir, `witness-${crypto.randomUUID()}.mjs`);
  const log = path.join(spyDir, `witness-${crypto.randomUUID()}.log`);
  fs.writeFileSync(file, code);
  return new Promise<string>((done) => {
    execFile(process.execPath, ['--import', pathToFileURL(spyFile).href, file],
      { env: { PATH: process.env.PATH ?? '', MEASURE_SPY_LOG: log }, timeout: 10_000 }, () => done(readLog(log)));
  });
}

const readLog = (log: string) => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '');
const page = (t: ReturnType<typeof tree>) => fs.readFileSync(path.join(t.artifacts, 'rapport', 'gains.html'), 'utf8');

// Chaque fichier et dossier sous `root` : un dossier, ou la taille, la date de modification et l'empreinte d'un fichier.
// Chacun par son seul chemin réel : la lecture récursive passe aussi par le lien du home (vu une fois, comme lien).
function snapshot(root: string) {
  const out: Record<string, string> = {};
  for (const e of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (fs.realpathSync.native(e.parentPath) !== e.parentPath) continue;
    const full = path.join(e.parentPath, e.name);
    const rel = path.relative(root, full);
    if (e.isDirectory()) { out[rel] = 'dir'; continue; }
    const st = fs.lstatSync(full);
    const hash = e.isFile() ? crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex') : fs.readlinkSync(full);
    out[rel] = `${st.size}:${st.mtimeMs}:${hash}`;
  }
  return out;
}
// Les chemins ajoutés, changés ou retirés d'un relevé à l'autre, triés.
const changed = (before: Record<string, string>, after: Record<string, string>) =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => before[k] !== after[k]).sort();

describe('le script mesure n’écrit que rapport/gains.html du dossier d’artefacts', () => {
  // Les transcriptions (dépôt, worktree, sous-agent), le projet (dossier courant), la liste des
  // références, le home et le dossier temporaire : rien n'y est écrit, créé ni retiré.
  it('lancé depuis le projet, il ne change rien d’autre que rapport/gains.html dans tout le dossier d’essai', async () => {
    const t = tree();
    writeTranscripts(t);
    const before = snapshot(t.root);

    await measure(t, path.join(spyDir, `${crypto.randomUUID()}.log`));

    // le seul chemin ajouté ou changé est rapport/gains.html du dossier d'artefacts
    expect(changed(before, snapshot(t.root))).toEqual([path.relative(t.root, path.join(t.artifacts, 'rapport', 'gains.html'))]);
  });
});

describe('le script mesure ne laisse sortir aucun texte de conversation', () => {
  // Une session sans commande : son premier message n'est pas pris pour le nom de son action ;
  // réponse, réflexion, appel et résultat d'outil, sous-agent, résumé : aucun texte gardé.
  it('aucun texte de message, de réponse, d’outil ni de sous-agent n’est dans la page', async () => {
    const t = tree();
    writeTranscripts(t);

    await measure(t, path.join(spyDir, `${crypto.randomUUID()}.log`));

    // témoin : la page est écrite et nomme la branche mesurée
    expect(page(t)).toContain(BRANCH);
    // aucun texte de conversation dans la page
    expect(page(t)).not.toContain(SECRET);
  });

  // Une session ouverte par une commande avec des arguments : seul le nom de la commande est gardé.
  it('les arguments d’une commande ne sont pas dans la page, seul son nom l’est', async () => {
    const t = tree();
    writeTranscripts(t);

    await measure(t, path.join(spyDir, `${crypto.randomUUID()}.log`));

    // témoin : l'action de la session porte le nom de sa commande
    expect(page(t)).toContain('vibecoder:forme');
    // les arguments de la commande ne sont pas dans la page
    expect(page(t)).not.toContain(ARGS_SECRET);
  });

  it('aucun programme n’est lancé', async () => {
    const t = tree();
    writeTranscripts(t);
    const log = path.join(spyDir, `${crypto.randomUUID()}.log`);
    const seen = await witness(`import { execFile } from 'node:child_process'; try { execFile('node', ['-v']); } catch {}`);

    await measure(t, log);

    // témoin : le relevé voit un programme lancé
    expect(seen).toContain('program');
    // témoin : le script est allé au bout, la page est écrite
    expect(page(t)).toContain(BRANCH);
    // le script n'a lancé aucun programme
    expect(readLog(log)).not.toContain('program');
  });

  it('aucun appel réseau n’est fait', async () => {
    const t = tree();
    writeTranscripts(t);
    const log = path.join(spyDir, `${crypto.randomUUID()}.log`);
    const seen = await witness(`try { await fetch('http://127.0.0.1:9/'); } catch {}`);

    await measure(t, log);

    // témoin : le relevé voit un appel réseau
    expect(seen).toContain('network');
    // témoin : le script est allé au bout, la page est écrite
    expect(page(t)).toContain(BRANCH);
    // le script n'a fait aucun appel réseau
    expect(readLog(log)).not.toContain('network');
  });
});
