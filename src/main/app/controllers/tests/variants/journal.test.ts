// Le relevé des transcriptions (controllers/metrics) et le journal qu'il tient (controllers/journal) : lequel des projets,
// quelle branche, où il s'écrit ; une conversation en cours reprise où l'on s'était arrêté ; un relevé d'avant le journal ;
// ce qu'en lisent un panneau et l'outil de l'agent.
// Sur le vrai principal et le décor commun (app/tests/harness), un ~/.claude d'essai (CLAUDE_CONFIG_DIR) ; faux : Electron, le SDK.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { closeAll, fakeClaude, fakeElectron, openPanel, profile, repo, repoResources, write, writeConfig } from 'app/tests/harness';

const electron = fakeElectron();
const claude = fakeClaude();
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());

const at = (s: number) => new Date(Date.UTC(2026, 11, 22, 12, 0, s)).toISOString();
let root = '';
let dir = '';
let ask: (s: number, text: string, more?: object) => string;
let call: (s: number, id: string) => string;

beforeEach(() => {
  vi.resetModules();
  root = profile('whisper-journal-');
  dir = path.join(root, 'app');
  repo(dir, { branch: 'feat/x' });
  writeConfig(root, [{ id: 'a1', name: 'app', dir, model: '', effort: '', mode: 'default', sessionId: null }], { agentSelected: 'a1' });
  vi.stubEnv('CLAUDE_CONFIG_DIR', path.join(root, 'claude'));
  const base = { cwd: dir, gitBranch: 'feat/x' };
  ask = (s, text, more = {}) => `${JSON.stringify({ ...base, type: 'user', timestamp: at(s), message: { content: text }, ...more })}\n`;
  call = (s, id) => `${JSON.stringify({ ...base, type: 'assistant', timestamp: at(s), requestId: id, message: { id, model: 'claude-opus-5-6', usage: { output_tokens: 1000 }, content: [{ type: 'text', text: `dit ${id}` }] } })}\n`;
});
afterEach(async () => { vi.unstubAllEnvs(); await closeAll(); });

const transcript = (name: string) => path.join(root, 'claude', 'projects', name);
const scan = async () => (await import('app/controllers/metrics')).scanMetrics();
const journal = async (branch = 'feat-x') => {
  const { projectArtifactsPath } = await import('app/controllers/artifacts');
  try { return fs.readFileSync(path.join(projectArtifactsPath(dir), 'journal', `${branch}.jsonl`), 'utf8').trim().split('\n').map((l) => JSON.parse(l)); } catch { return null; }
};
const texts = async (branch?: string) => (await journal(branch))?.map((e) => e.text) ?? null;

it('les projets de l\'appli seulement, un worktree rangé à côté compris, une branche par fichier ; un sous-agent par son nom', async () => {
  write(transcript('p/s1.jsonl'), ask(0, 'un quota') + call(1, 'a') + ask(2, 'sur une autre', { gitBranch: 'fix/y' }));
  write(transcript('p/s1/subagents/agent-1.jsonl'), call(3, 'b'));
  write(transcript('p/s1/subagents/agent-1.meta.json'), JSON.stringify({ agentType: 'relecteur' }));
  write(transcript('w/s2.jsonl'), ask(4, 'dans le worktree', { cwd: `${dir}-worktrees/feat/x` }));   // supprimé depuis
  write(transcript('q/s3.jsonl'), ask(5, 'un autre projet', { cwd: path.join(root, 'ailleurs') }));
  await scan();
  expect(await texts()).toEqual(['un quota', 'dit a', 'dit b', 'dans le worktree']);
  expect((await journal())!.map((e) => e.who)).toEqual(['', '', 'relecteur', '']);
  expect(await texts('fix-y')).toEqual(['sur une autre']);
});

it('une conversation en cours : la suite se lit à partir d\'où on s\'était arrêté, les coûts restent justes', async () => {
  const file = transcript('p/s1.jsonl');
  write(file, ask(0, 'un') + call(1, 'a') + call(2, 'b').slice(0, 40));   // une ligne à moitié écrite
  await scan();
  expect(await texts()).toEqual(['un', 'dit a']);
  const opened = vi.spyOn(fs, 'createReadStream');
  fs.appendFileSync(file, call(2, 'b').slice(40) + ask(3, 'deux'));
  await scan();
  expect(opened.mock.calls.map(([f, o]) => [f, (o as { start: number }).start])).toEqual([[file, Buffer.byteLength(ask(0, 'un') + call(1, 'a'))]]);
  expect(await texts()).toEqual(['un', 'dit a', 'dit b', 'deux']);
  const { metricsText } = await import('app/controllers/metrics');
  const [kept] = JSON.parse(await metricsText()).files;
  expect(kept.rows).toHaveLength(1);
  expect(kept.rows[0]).toMatchObject({ calls: 2, models: { opus: 0.04 } });
  opened.mockRestore();
});

it('un relevé d\'avant le journal : relu une fois pour lui, sans perdre un coût ; une transcription effacée garde les siens', async () => {
  const file = transcript('p/s1.jsonl');
  write(file, ask(0, 'un') + call(1, 'a'));
  const { size, mtimeMs } = fs.statSync(file);
  const old = { project: 'app', title: 'gardé', rows: [{ day: '2026-12-22', branch: 'feat/x', work: 'conversation', models: { opus: 7 }, calls: 1, actions: {} }], size, time: mtimeMs, session: 's1', agent: null };
  write(path.join(root, 'metrics', 'metrics.json'), JSON.stringify({ version: 1, made: 1, files: { 'p/s1.jsonl': old } }));
  await scan();
  expect(await texts()).toEqual(['un', 'dit a']);
  const files = () => JSON.parse(fs.readFileSync(path.join(root, 'metrics', 'metrics.json'), 'utf8')).files;
  expect(files()).toEqual({ 'p/s1.jsonl': { ...old, journal: true } });
  fs.rmSync(file);
  write(transcript('p/s2.jsonl'), ask(5, 'deux'));
  await scan();
  expect(await texts()).toEqual(['un', 'dit a', 'deux']);
  expect(files()['p/s1.jsonl'].rows[0].models.opus).toBe(7);
});

const costs = async () => {
  const { metricsText } = await import('app/controllers/metrics');
  return JSON.parse(await metricsText()).files.map((f: { rows: { calls: number }[] }) => f.rows.reduce((n, r) => n + r.calls, 0));
};
const folder = async () => path.join((await import('app/controllers/artifacts')).projectArtifactsPath(dir), 'journal');

it('un journal qui ne peut pas s\'écrire ne coûte rien au relevé, et se retente quand la conversation continue', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const file = transcript('p/s1.jsonl');
  write(file, ask(0, 'un') + call(1, 'a'));
  const at = await folder();
  fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.writeFileSync(at, 'un fichier, là où va le dossier');
  await scan();
  expect(await costs()).toEqual([1]);
  fs.rmSync(at);
  fs.appendFileSync(file, call(2, 'b'));
  await scan();
  expect(await texts()).toEqual(['un', 'dit a', 'dit b']);
});

it('une branche dont le journal est abîmé n\'arrête pas les autres', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  fs.mkdirSync(path.join(await folder(), 'feat-x.jsonl'), { recursive: true });
  write(transcript('p/s1.jsonl'), ask(0, 'un') + ask(1, 'deux', { gitBranch: 'fix/y' }));
  await scan();
  expect(await texts('fix-y')).toEqual(['deux']);
});

it('une transcription dont le début a été réécrit se relit en entier, même plus longue', async () => {
  const file = transcript('p/s1.jsonl');
  write(file, ask(0, 'un') + call(1, 'retiré'));
  await scan();
  write(file, ask(0, 'un') + call(2, 'b') + call(3, 'c') + call(4, 'd'));
  await scan();
  expect(await costs()).toEqual([3]);
  expect(await texts()).toEqual(['un', 'dit retiré', 'dit b', 'dit c', 'dit d']);
});

it('une copie de la même conversation, et deux branches au même nom de fichier, ne s\'effacent pas', async () => {
  write(transcript('p/s1.jsonl'), ask(0, 'un') + ask(1, 'deux') + ask(2, 'trois', { gitBranch: 'feat-x' }));
  await scan();
  write(transcript('q/s1.jsonl'), ask(0, 'un') + ask(3, 'quatre'));
  await scan();
  expect(await texts()).toEqual(['un', 'deux', 'trois', 'quatre']);
});

it('un projet ajouté à l\'appli retrouve ses conversations d\'avant', async () => {
  const other = path.join(root, 'autre');
  repo(other, { branch: 'fix/z' });
  write(transcript('q/s2.jsonl'), ask(0, 'avant', { cwd: other, gitBranch: 'fix/z' }));
  await scan();
  const opened = vi.spyOn(fs, 'createReadStream');
  await scan();
  expect(opened).not.toHaveBeenCalled();
  opened.mockRestore();
  const agent = (id: string, at: string) => ({ id, name: id, dir: at, model: '', effort: '', mode: 'default', sessionId: null });
  writeConfig(root, [agent('a1', dir), agent('a2', other)], { agentSelected: 'a1' });
  await scan();
  const { projectArtifactsPath } = await import('app/controllers/artifacts');
  expect(fs.readFileSync(path.join(projectArtifactsPath(other), 'journal', 'fix-z.jsonl'), 'utf8')).toContain('avant');
});

it('le panneau lit celui de la branche affichée, l\'agent son résumé ; il n\'est pas un artefact', async () => {
  await openPanel('a1');
  const { readPanel } = await import('app/controllers');
  expect(await readPanel('journal', 'app:journal')).toEqual({ ok: true, text: '' });
  vi.resetModules();
  write(transcript('p/s1.jsonl'), ask(0, 'un quota') + call(1, 'a'));
  await openPanel('a1');
  const again = await import('app/controllers');
  expect(await again.readPanel('journal', 'app:journal')).toMatchObject({ ok: true, text: expect.stringContaining('un quota') });
  const { journalDigest } = await import('app/controllers/journal');
  const cfg = (await import('app/settings')).loadConfig();
  expect(journalDigest(cfg.agents[0])).toContain('The user: un quota');
  const { projectArtifactsPath, listArtifacts } = await import('app/controllers/artifacts');
  expect(listArtifacts('a1', projectArtifactsPath(dir), 1000)).toEqual({ artifacts: [], dirs: [] });
});
