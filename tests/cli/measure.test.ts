// Variants du script du skill mesure (note 0.16.0, docs/tickets/feat/0.16.0-mode-mesure.md) :
// plugin/bin/measure.mjs lancé par node (sans shell) sur de vrais fichiers d'un dossier d'essai
// qui tient le home, le dépôt et le dossier d'artefacts.
// Les invariants (rien écrit hors rapport/gains.html, aucun texte de conversation, aucun
// programme ni appel réseau) : tests/invariants/measure-confined.test.ts.
// Utilisés par npm test.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const MEASURE = path.resolve(__dirname, '../../resources/vibecoder/plugin/bin/measure.mjs');

function tree() {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'measure-var-')));
  const home = path.join(root, 'home');
  const repo = path.join(root, 'repo');
  const artifacts = path.join(root, 'artifacts');
  const repoDir = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'));
  for (const dir of [repo, path.join(artifacts, 'rapport'), repoDir]) fs.mkdirSync(dir, { recursive: true });
  return { home, repo, artifacts, repoDir, gains: path.join(artifacts, 'rapport', 'gains.html') };
}

const jsonl = (...lines: object[]) => lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
const usage = { input_tokens: 1_000_000, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
const reply = (branch: string, at: string, id: string, session = 's1') => ({ type: 'assistant', sessionId: session, gitBranch: branch, timestamp: at, requestId: `r-${id}`,
  message: { id: `m-${id}`, model: 'claude-opus-5-5', content: [{ type: 'text', text: 'x' }], usage } });

function run(t: ReturnType<typeof tree>, args: string[] = [t.repo, t.artifacts]) {
  const env = { PATH: process.env.PATH ?? '', HOME: t.home, USERPROFILE: t.home, CLAUDE_CONFIG_DIR: path.join(t.home, '.claude') };
  return new Promise<{ code: number | null; stderr: string }>((done) => {
    execFile(process.execPath, [MEASURE, ...args], { cwd: t.repo, env, timeout: 20_000 }, (err, _out, stderr) => done({ code: err ? (err as { code?: number }).code ?? 1 : 0, stderr }));
  });
}

describe('measure.mjs', () => {
  it('arguments manquants : usage, code 2, rien d’écrit', async () => {
    const t = tree();
    for (const args of [[], [t.repo], [t.repo, t.artifacts, '--depuis', 'hier']]) {
      const out = await run(t, args);
      expect(out.code).toBe(2);
      expect(out.stderr).toContain('Usage');
    }
    expect(fs.existsSync(t.gains)).toBe(false);
  });

  it('les sous-agents, les worktrees et le coût d’une branche sont dans la page', async () => {
    const t = tree();
    fs.mkdirSync(path.join(t.repoDir, 's1', 'subagents'), { recursive: true });
    fs.writeFileSync(path.join(t.repoDir, 's1.jsonl'), jsonl(reply('feat/a', '2026-12-01T10:00:00.000Z', '1')));
    fs.writeFileSync(path.join(t.repoDir, 's1', 'subagents', 'agent-x.jsonl'), jsonl(reply('feat/a', '2026-12-01T10:01:00.000Z', '2')));
    const worktree = `${t.repoDir}-worktrees-feat-b`;
    fs.mkdirSync(worktree);
    fs.writeFileSync(path.join(worktree, 's2.jsonl'), jsonl(reply('feat/b', '2026-12-02T10:00:00.000Z', '3', 's2')));
    // un autre projet, dont le nom commence pareil : pas lu
    fs.mkdirSync(`${t.repoDir}-2`);
    fs.writeFileSync(path.join(`${t.repoDir}-2`, 's3.jsonl'), jsonl(reply('feat/autre', '2026-12-02T10:00:00.000Z', '4', 's3')));

    expect(await run(t)).toMatchObject({ code: 0 });
    const html = fs.readFileSync(t.gains, 'utf8');
    // feat/a : deux réponses (la sienne et celle du sous-agent), 8,00 $
    expect(html).toContain('feat/a');
    expect(html).toContain('8,00 $');
    expect(html).toContain('feat/b');
    expect(html).not.toContain('feat/autre');
  });

  it('--depuis : les messages plus anciens sont écartés', async () => {
    const t = tree();
    fs.writeFileSync(path.join(t.repoDir, 's1.jsonl'), jsonl(reply('feat/vieille', '2026-11-01T10:00:00.000Z', '1'), reply('feat/neuve', '2026-12-05T10:00:00.000Z', '2', 's2')));

    await run(t, [t.repo, t.artifacts, '--depuis', '2026-12-01']);

    const html = fs.readFileSync(t.gains, 'utf8');
    expect(html).toContain('feat/neuve');
    expect(html).not.toContain('feat/vieille');
  });

  it('sans rapport/references.txt : la page sans écart ; avec : une colonne d’écart', async () => {
    const t = tree();
    fs.writeFileSync(path.join(t.repoDir, 's1.jsonl'), jsonl(reply('feat/a', '2026-12-01T10:00:00.000Z', '1'), reply('feat/b', '2026-12-02T10:00:00.000Z', '2', 's2'), reply('feat/b', '2026-12-02T10:01:00.000Z', '3', 's2')));

    await run(t);
    expect(fs.readFileSync(t.gains, 'utf8')).not.toMatch(/Écart/);

    fs.writeFileSync(path.join(t.artifacts, 'rapport', 'references.txt'), 'feat/a\n');
    await run(t);
    // feat/b coûte 8 $ pour une référence à 4 $ : +100 %
    expect(fs.readFileSync(t.gains, 'utf8')).toContain('+100 %');
    expect(fs.readFileSync(path.join(t.artifacts, 'rapport', 'references.txt'), 'utf8')).toBe('feat/a\n');
  });

  it('relancé : réécrit le même rapport/gains.html', async () => {
    const t = tree();
    fs.writeFileSync(path.join(t.repoDir, 's1.jsonl'), jsonl(reply('feat/a', '2026-12-01T10:00:00.000Z', '1')));
    await run(t);
    const first = fs.readFileSync(t.gains, 'utf8');
    fs.writeFileSync(t.gains, 'à écraser');

    await run(t);

    expect(fs.readFileSync(t.gains, 'utf8')).toBe(first);
    expect(fs.readdirSync(path.join(t.artifacts, 'rapport'))).toEqual(['gains.html']);
  });

  it('une ligne illisible est sautée ; aucun dossier de transcriptions : une page vide', async () => {
    const t = tree();
    fs.writeFileSync(path.join(t.repoDir, 's1.jsonl'), `pas du json\n${jsonl(reply('feat/a', '2026-12-01T10:00:00.000Z', '1'))}{"coupée`);
    expect(await run(t)).toMatchObject({ code: 0 });
    expect(fs.readFileSync(t.gains, 'utf8')).toContain('feat/a');

    fs.rmSync(path.join(t.home, '.claude'), { recursive: true });
    expect(await run(t)).toMatchObject({ code: 0 });
    expect(fs.readFileSync(t.gains, 'utf8')).toContain('Aucune branche');
  });
});
