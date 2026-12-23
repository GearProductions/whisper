// Le journal d'une transcription (ce que devient chaque ligne), sa taille bornée, et son résumé pour l'agent.
import { describe, expect, it } from 'vitest';
import { digest, journalReader, readEvents, redact, withEvents, type JournalEvent } from 'core/journal';

const at = (s: number) => new Date(Date.UTC(2026, 11, 22, 12, 0, s)).toISOString();
const base = { cwd: '/p', gitBranch: 'feat/x' };
const user = (s: number, content: unknown, more = {}) => ({ ...base, type: 'user', timestamp: at(s), message: { content }, ...more });
const uses = (s: number, ...content: object[]) => ({ ...base, type: 'assistant', timestamp: at(s), message: { content } });
const tool = (id: string, name: string, input = {}) => ({ type: 'tool_use', id, name, input });
const result = (s: number, id: string, more = {}, toolUseResult: unknown = undefined) =>
  user(s, [{ type: 'tool_result', tool_use_id: id, content: 'ok', ...more }], { toolUseResult });
const read = (lines: object[], who = '') => {
  const r = journalReader('src', who, (f) => f.replace('/p/', ''));
  for (const l of lines) r.line(JSON.stringify(l));
  return Object.fromEntries([...r.done()].map(([branch, events]) => [branch, events.map(({ at: _at, src: _src, who: _who, ...e }) => e)]));
};

describe('journalReader', () => {
  it('une demande et ce qui la suit : étape, question répondue, commande, fichiers, échec, sous-agent', () => {
    expect(read([
      user(0, '<command-name>/vibecoder:note</command-name><command-args>un quota</command-args>'),
      uses(1, { type: 'text', text: 'Je lis.\n\n<audio>Je lis.</audio>' }, tool('r', 'Read', { file_path: '/p/a.ts' })), result(2, 'r'),
      uses(3, tool('q', 'AskUserQuestion', { questions: [{ question: 'Quelle taille ?' }] })), result(4, 'q', {}, { answers: { 'Quelle taille ?': '10 Mo' } }),
      uses(5, tool('b', 'Bash', { command: 'npm test', description: 'Run the tests' })),
      result(17, 'b', { is_error: true, content: '<tool_use_error>Exit code 1</tool_use_error>' }),
      uses(18, tool('e', 'Edit', { file_path: '/p/b.ts' }), tool('s', 'Bash', { command: 'sed -i x b.ts' })),
      result(19, 'e'), result(19, 's', {}, { bashEditDiff: { changedFiles: ['/p/b.ts'] } }),
      uses(20, tool('g', 'Bash', { command: 'cd /p && git switch main' })), result(21, 'g', {}, { bashEditDiff: { changedFiles: ['/p/c.ts'] } }),
      uses(22, tool('a', 'Agent', { description: 'Relire', subagent_type: 'relecteur' }), tool('k', 'Skill', { skill: 'revue' }), tool('m', 'mcp__vibecoder__guide', {})),
    ])).toEqual({ 'feat/x': [
      { kind: 'ask', text: '/vibecoder:note un quota' },
      { kind: 'say', text: 'Je lis.' },
      { kind: 'read', text: 'a.ts', files: ['a.ts'] },
      { kind: 'question', text: 'Quelle taille ?', detail: '10 Mo' },
      { kind: 'run', text: 'Run the tests', detail: 'npm test', secs: 12, failed: 'Exit code 1' },
      { kind: 'edit', text: 'b.ts', files: ['b.ts'] },
      { kind: 'run', text: 'sed -i x b.ts', detail: 'sed -i x b.ts', secs: 1, files: ['b.ts'] },
      { kind: 'run', text: 'cd /p && git switch main', detail: 'cd /p && git switch main', secs: 1 },
      { kind: 'agent', text: 'Relire', detail: 'relecteur' }, { kind: 'skill', text: '/revue' }, { kind: 'tool', text: 'vibecoder · guide' },
    ] });
  });

  it('ce qui n\'est pas une demande de l\'utilisateur n\'en est pas une ; un message pendant un tour en est une', () => {
    expect(read([
      user(0, 'un rappel', { isMeta: true }), user(1, 'le résumé', { isCompactSummary: true }), user(2, 'une tâche est finie', { origin: { kind: 'task-notification' } }),
      user(3, '<local-command-stdout>fait</local-command-stdout>'), user(4, '[Request interrupted by user]'),
      { ...base, type: 'system', subtype: 'compact_boundary', timestamp: at(5) },
      { ...base, type: 'attachment', timestamp: at(6), attachment: { type: 'queued_command', commandMode: 'prompt', prompt: [{ type: 'text', text: 'et la doc' }] } },
      { ...base, type: 'attachment', timestamp: at(7), attachment: { type: 'queued_command', commandMode: 'task-notification', prompt: 'x' } },
      { ...base, type: 'attachment', timestamp: at(8), attachment: { type: 'queued_command', commandMode: 'prompt', prompt: 'mon rapport', origin: { kind: 'peer' } } },
    ])['feat/x']).toEqual([{ kind: 'stop', text: '' }, { kind: 'compact', text: '' }, { kind: 'ask', text: 'et la doc' }]);
    expect(read([user(0, 'la consigne de son parent'), uses(1, { type: 'text', text: 'Rien à dire.' })], 'relecteur')).toEqual({ 'feat/x': [{ kind: 'say', text: 'Rien à dire.' }] });
  });

  it('un refus de l\'utilisateur n\'est pas un échec', () => {
    const refused = { is_error: true, content: 'Refusé par l\'utilisateur.' };
    expect(read([uses(0, tool('b', 'Bash', { command: 'rm x' }), tool('q', 'AskUserQuestion', { questions: [{ question: 'Où ?' }] })), result(0, 'b', refused), result(0, 'q', refused)])['feat/x'])
      .toEqual([{ kind: 'run', text: 'rm x', detail: 'rm x', refused: true }, { kind: 'question', text: 'Où ?', refused: true }]);
  });

  it('un appel mal formé ne casse pas la lecture', () => {
    expect(read([uses(0, tool('q', 'AskUserQuestion', { questions: 'Où ?' }), tool('b', 'Bash', { command: 'ls' }))])['feat/x'].map((e) => e.kind)).toEqual(['question', 'run']);
  });

  it('chaque branche a ses événements', () => {
    expect(Object.entries(read([user(0, 'un'), { ...user(1, 'deux'), gitBranch: 'feat/y' }])).map(([b, e]) => [b, e[0].text])).toEqual([['feat/x', 'un'], ['feat/y', 'deux']]);
  });
});

it.each([
  'rg -n token src/main/core/x2.ts', 'git log --grep=token --since=2026-01-01', 'if (password === other) {}', 'const f = (token) => 1', 'output_token_count: 345, token_count=12, tokenCount: 3',
  'first-pass: ok', 'use jsonwebtoken::decode', 'docker run -u 1000:1000 x', 'hf_hub_download(repo)', 'npm_config_registry=https://h', 'date -u +%H:%M', 'echo $PASS', 'tmux -p 30; mkdir -p a/b',
  'npm test : 12 tokens, max_tokens=1000, input_tokens: 3400', 'cd "$PWD" && export GITHUB_TOKEN=$TOKEN', 'curl -H "Authorization: Bearer $TOKEN" https://h/x', 'git clone git@github.com:moi/x.git',
  'ssh://git@h/x', 'https://exemple.fr/a@b', 'le mot de passe est trop court', 'une passe de tests: 12', 'secretary: Anne', 'ls -u moi', 'une basic understanding', 'PASSWORD="$(cat clé)"',
])('ce qui n\'est pas un secret se lit : %s', (text) => { expect(redact(text)).toBe(text); });

it('un long texte d\'un seul tenant se lit vite', () => {
  const started = performance.now();
  for (const c of ['a', '-', 'A9_', 'token', 'secret_key', '"', '\\"', 'pass_']) redact(c.repeat(200_000 / c.length));
  expect(performance.now() - started).toBeLessThan(2000);
});

it('trop long : les lectures partent d\'abord, puis les plus anciens', () => {
  const event = (kind: JournalEvent['kind'], s: number): JournalEvent => ({ at: at(s), src: 's', who: '', kind, text: `${s}`.padEnd(100, '.') });
  const all = [event('ask', 0), event('read', 1), event('edit', 2), event('ask', 3)];
  const kinds = (max: number) => readEvents(withEvents(null, all, max)).map((e) => e.kind);
  expect(kinds(1000)).toEqual(['ask', 'read', 'edit', 'ask']);
  expect(kinds(600)).toEqual(['ask', 'edit', 'ask']);
  expect(kinds(400)).toEqual(['edit', 'ask']);
});

it('le résumé pour l\'agent : par demande, ce qui a changé, échoué, été décidé ; où lire le reste', () => {
  const event = (kind: JournalEvent['kind'], s: number, text: string, more = {}): JournalEvent => ({ at: at(s), src: 's', who: '', kind, text, ...more });
  const text = digest([
    event('ask', 0, 'un quota'), event('question', 1, 'Quelle taille ?', { detail: '10 Mo' }), event('edit', 2, 'a.ts', { files: ['a.ts'] }), event('edit', 3, 'a.ts', { files: ['a.ts'] }),
    event('run', 4, 'npm test', { failed: 'Exit code 1' }), event('run', 5, 'lire', { src: 'agent-1', who: 'relecteur' }), event('edit', 5, 'b.ts', { files: ['b.ts'], refused: true }), event('say', 6, 'Fini.'), event('ask', 7, 'livre'),
  ], '/j/feat-x.jsonl');
  expect(text).toMatch(/^9 events from .+, 2 requests, 1 subagents\./);
  for (const part of ['/j/feat-x.jsonl', 'The user: un quota', '- asked: Quelle taille ? → 10 Mo', '- changed: a.ts ×2\n', '- refused by the user: b.ts', '- 2 commands, 1 failed', '  - failed: npm test — Exit code 1', '- the agent\'s last word: Fini.', 'The user: livre']) expect(text).toContain(part);
  const long = digest(Array.from({ length: 300 }, (_, i) => event('ask', i, `${i} `.padEnd(380, 'x'))), '/j');
  expect(long.length).toBeLessThan(45_000);
  expect(long).toMatch(/The \d+ oldest requests are only in the file\./);
  expect(digest([], '/j')).toContain('Nothing recorded');
});
