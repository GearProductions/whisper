// I-65, sur le disque : un journal qui ne se lit pas n'est jamais remplacé (il garde les événements de transcriptions déjà
// effacées) ; rien ne s'écrit à travers un lien posé dans son dossier.
// Sur le vrai principal et le décor commun (app/tests/harness), un ~/.claude d'essai ; faux : Electron, le SDK.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { closeAll, fakeClaude, fakeElectron, profile, repo, repoResources, write, writeConfig } from 'app/tests/harness';

const electron = fakeElectron();
const claude = fakeClaude();
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());

let root = '';
let file = '';
const line = (s: number, text: string) => `${JSON.stringify({ cwd: path.join(root, 'app'), gitBranch: 'feat/x', type: 'user', timestamp: new Date(Date.UTC(2026, 11, 22, 12, 0, s)).toISOString(), message: { content: text } })}\n`;
const transcript = (name: string) => path.join(root, 'claude', 'projects', 'p', name);
const scan = async () => (await import('app/controllers/metrics')).scanMetrics();

beforeEach(async () => {
  vi.resetModules();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  root = profile('whisper-journal-');
  repo(path.join(root, 'app'), { branch: 'feat/x' });
  writeConfig(root, [{ id: 'a1', name: 'app', dir: path.join(root, 'app'), model: '', effort: '', mode: 'default', sessionId: null }], { agentSelected: 'a1' });
  vi.stubEnv('CLAUDE_CONFIG_DIR', path.join(root, 'claude'));
  const { projectArtifactsPath } = await import('app/controllers/artifacts');
  file = path.join(projectArtifactsPath(path.join(root, 'app')), 'journal', 'feat-x.jsonl');
});
afterEach(async () => { vi.restoreAllMocks(); vi.unstubAllEnvs(); await closeAll(); });

it('un journal illisible en ce moment reste tel quel ; relisible, il se complète', async () => {
  write(transcript('effacee.jsonl'), line(0, 'de la conversation effacée'));
  await scan();
  fs.rmSync(transcript('effacee.jsonl'));
  const real = fs.readFileSync;
  const broken = vi.spyOn(fs, 'readFileSync').mockImplementation(((f: string, o: never) => {
    if (f === file) throw Object.assign(new Error('EIO'), { code: 'EIO' });
    return real(f, o);
  }) as typeof fs.readFileSync);
  write(transcript('vivante.jsonl'), line(1, 'de la vivante'));
  await scan();
  broken.mockRestore();
  expect(fs.readFileSync(file, 'utf8')).toContain('de la conversation effacée');
  fs.appendFileSync(transcript('vivante.jsonl'), line(2, 'la suite'));
  await scan();
  for (const text of ['de la conversation effacée', 'de la vivante', 'la suite']) expect(fs.readFileSync(file, 'utf8')).toContain(text);
});

it('un lien posé dans son dossier : ce qu\'il désigne reste intact', async () => {
  const outside = path.join(root, 'dehors.txt');
  write(outside, 'à moi');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.symlinkSync(outside, `${file}.tmp`);
  fs.symlinkSync(outside, file);
  write(transcript('s1.jsonl'), line(0, 'un'));
  await scan();
  expect(fs.readFileSync(outside, 'utf8')).toBe('à moi');
  expect(fs.lstatSync(file).isSymbolicLink()).toBe(false);
  expect(fs.readFileSync(file, 'utf8')).toContain('un');
});
