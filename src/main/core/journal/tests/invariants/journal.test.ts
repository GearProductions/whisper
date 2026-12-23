// I-65 : le journal d'une branche vit plus longtemps que les transcriptions. Aucun secret reconnaissable n'y entre ; les
// événements d'une transcription que Claude Code a effacée y restent.
import { expect, it } from 'vitest';
import { journalReader, readEvents, withEvents } from 'core/journal';

const at = (s: number) => new Date(Date.UTC(2026, 11, 22, 12, 0, s)).toISOString();
const base = { cwd: '/p', gitBranch: 'feat/x' };
const SECRETS = {
  github: 'ghp_a1B2c3D4e5F6g7H8i9J0', anthropic: 'sk-ant-api03-AbCdEf123456', aws: 'AKIAABCDEFGHIJ234567', slack: 'xoxb-123456789012-abc',
  bearer: 'abcdef0123456789zz', assigned: 'hunter2hunter2', flag: 's3cr3t-v4lue', url: 'motdepasse99', jwt: 'eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.SflKxwRJSMeKKF2QT4',
};
const said = [`mon jeton ${SECRETS.github} et ${SECRETS.jwt}`, `GITHUB_TOKEN=${SECRETS.assigned}`, `"api_key": "${SECRETS.anthropic}"`].join(' ; ');
const command = [`curl -H "Authorization: Bearer ${SECRETS.bearer}" x`, `login --password ${SECRETS.flag}`, `git clone https://moi:${SECRETS.url}@h/x`, `aws ${SECRETS.aws}`, SECRETS.slack].join('; ');

it('un secret reconnaissable ne s\'écrit pas dans le journal, où qu\'il soit dit', () => {
  const r = journalReader('s', '', (f) => f);
  const lines = [
    { type: 'user', timestamp: at(0), message: { content: said } },
    { type: 'attachment', timestamp: at(1), attachment: { type: 'queued_command', commandMode: 'prompt', prompt: command } },
    { type: 'assistant', timestamp: at(2), message: { content: [
      { type: 'text', text: said },
      { type: 'tool_use', id: 't', name: 'Bash', input: { command } },
      { type: 'tool_use', id: 'k', name: 'Bash', input: { command: 'cat clé', description: said } },
      { type: 'tool_use', id: 'q', name: 'AskUserQuestion', input: { questions: [{ question: said }] } },
      { type: 'tool_use', id: 'a', name: 'Agent', input: { description: command } },
      { type: 'tool_use', id: 's', name: 'Skill', input: { skill: 'x', args: command } },
      { type: 'tool_use', id: 'w', name: 'WebFetch', input: { url: command } }] } },
    { type: 'user', timestamp: at(3), message: { content: [{ type: 'tool_result', tool_use_id: 't', is_error: true, content: said }] } },
    { type: 'user', timestamp: at(4), message: { content: [{ type: 'tool_result', tool_use_id: 'q', content: 'ok' }] }, toolUseResult: { answers: { x: command } } },
  ];
  for (const l of lines) r.line(JSON.stringify({ ...base, ...l }));
  const text = withEvents(null, 's', r.done().get('feat/x')!, 1e6);
  expect(readEvents(text)).toHaveLength(9);
  for (const [name, secret] of Object.entries(SECRETS)) expect(text.includes(secret), name).toBe(false);
});

it('une transcription effacée garde ses événements ; une autre relue ne remplace que les siens', () => {
  const event = (src: string, s: number) => ({ at: at(s), src, who: '', kind: 'ask' as const, text: `${src}${s}` });
  let text = withEvents(null, 'effacée', [event('effacée', 1), event('effacée', 3)], 1e6);
  text = withEvents(text, 'vivante', [event('vivante', 2)], 1e6);
  text = withEvents(text, 'vivante', [event('vivante', 2), event('vivante', 4)], 1e6);
  expect(readEvents(text).map((e) => e.text)).toEqual(['effacée1', 'vivante2', 'effacée3', 'vivante4']);
});
