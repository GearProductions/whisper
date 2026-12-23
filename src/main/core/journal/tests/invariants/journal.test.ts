// I-65 : le journal d'une branche vit plus longtemps que les transcriptions. Aucun secret reconnaissable n'y entre ; les
// événements d'une transcription que Claude Code a effacée y restent.
import { expect, it } from 'vitest';
import { journalReader, readEvents, redact, withEvents } from 'core/journal';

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
  const text = withEvents(null, r.done().get('feat/x')!, 1e6);
  expect(readEvents(text)).toHaveLength(9);
  for (const [name, secret] of Object.entries(SECRETS)) expect(text.includes(secret), name).toBe(false);
});

// Les formes qu'un secret prend d'habitude : le texte, et ce qui ne doit pas en rester.
it.each([
  ['AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG', 'wJalr', 'MDENG'], ['STRIPE_SECRET_KEY=sk_live_abcdefgh', 'sk_live'], ['SECRET_KEY=abcdef', 'abcdef'],
  ['PRIVATE_KEY=0xabcdef', '0xabc'], ['DB_PASS=abricot', 'abricot'], ['MYSQL_PWD=abricot', 'abricot'], ['passphrase=abricot', 'abricot'],
  ['redis://:abricot@h:6379', 'abricot'], ['https://abcdefghijklmnopqrst@h/x', 'abcdefgh'], ['postgres://u:p@ss@h/db', 'p@ss', 'ss@'],
  ['password="correct horse battery"', 'correct', 'horse', 'battery'], ['{"password": "correct horse"}', 'correct', 'horse'],
  ['-d "{\\"password\\": \\"correct horse\\"}"', 'correct', 'horse'], ['PASSWORD=ab&cd', 'ab&', 'cd'], ['login --password abricot', 'abricot'],
  ['curl -u moi:abricot https://h', 'abricot'], ['hf_abcdefghijklmnopqrstuvwxyz', 'abcdefgh'], ['ASIAABCDEFGHIJKLMNOP', 'ABCDEFGH'], ['ya29.a0AfH6SMBx', 'a0AfH6'],
  ['le mot de passe : abricot', 'abricot'], ['Authorization: Basic bW9pOmFicmljb3Q=', 'bW9pOm'], ['secretAccessKey: \'abricot\'', 'abricot'],
  ['le token est là, token abricot42', 'abricot42'], ['PASSWORD=ab\\$cd12', 'ab', 'cd12'], ['password="ab\\"cd ef" x', 'cd', 'ef'],
  ['Authorization: ApiKey abricot12', 'abricot'], ['-H "authorization: Key abricot"', 'abricot'], ['export PASS=abricot', 'abricot'], ['password := "abricot"', 'abricot'],
  ['curl --user=moi:abricot h', 'abricot'], ['curl -umoi:abricot h', 'abricot'], ['curl -u "moi:deux mots" h', 'deux', 'mots'],
  ['sshpass -p abricot ssh h', 'abricot'], ['docker login -u moi -p abricot r.io', 'abricot'], ['mysql -u root -pabricot db', 'abricot'],
])('un secret : %s', (text, ...parts) => {
  for (const p of parts) expect(redact(text)).not.toContain(p);
});

it('une transcription effacée garde ses événements ; une autre, ou une copie de la même conversation, ne remplace que les siens', () => {
  const event = (src: string, s: number, more = {}) => ({ at: at(s), src, who: '', kind: 'ask' as const, text: `${src}${s}`, ...more });
  let text = withEvents(null, [event('effacée', 1), event('effacée', 3)], 1e6);
  text = withEvents(text, [event('vivante', 2)], 1e6);
  text = withEvents(text, [event('vivante', 2, { detail: 'fini' }), event('vivante', 4)], 1e6);
  expect(readEvents(text).map((e) => e.text)).toEqual(['effacée1', 'vivante2', 'effacée3', 'vivante4']);
  expect(readEvents(text)[1].detail).toBe('fini');
  text = withEvents(text, [event('vivante', 2)], 1e6);   // la copie s'arrête plus tôt
  expect(readEvents(text).map((e) => e.text)).toEqual(['effacée1', 'vivante2', 'effacée3', 'vivante4']);
});
