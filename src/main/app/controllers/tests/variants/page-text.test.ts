// Variants de la dictée et des pièces jointes, côté principal : ce qui a quitté
// invariants/page-text.test.ts au critère de la 0.15.0 (une refonte peut les changer).
//   - le texte rendu à la page est celui que whisper vient de rendre ;
//   - pas de whisper sur du silence ni sur un enregistrement trop court.
// Ne connaît pas : le reste du principal que par ses contrôleurs ; whisper-cli et le SDK sont faux.
// Sur le vrai principal et le décor commun (app/tests/harness) ; faux : Electron (le décodeur
// d'images ne lit rien), le SDK de Claude Code (chaque message est relevé),
// whisper-cli (ce qu'on lui donne est relevé).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeElectron, profile, repoResources, writeConfig } from 'app/tests/harness';

// Ce que whisper rend, la taille de chaque audio qu'il a reçu, chaque message reçu par un agent.
const fake = { whisperSays: '', whisperRuns: [] as number[], prompts: [] as unknown[] };

const electron = fakeElectron({
  // Le décodeur d'images d'Electron ne lit rien : un GIF part tel quel, un PNG est refusé.
  nativeImage: { createFromBuffer: () => ({ isEmpty: () => true }) },
});
vi.mock('electron', () => electron.module);

// Claude Code : chaque message reçu par un agent est relevé.
vi.mock('technicals/claude', () => ({
  launcher: () => ({ executable: 'claude' }),
  loadSdk: async () => ({
    getSessionInfo: async () => null,
    getSessionMessages: async () => [],
    query: ({ prompt }: { prompt: AsyncIterable<{ message: { content: unknown } }> }) => Object.assign((async function* run() {
      for await (const m of prompt) {
        fake.prompts.push(m.message.content);
        yield { type: 'result', subtype: 'success', is_error: false };
      }
    }()), { setPermissionMode: async () => {}, setModel: async () => {}, interrupt: async () => {} }),
  }),
}));

// whisper : installé, il rend `whisperSays` et relève l'audio reçu.
vi.mock('technicals/whisper-cli', async (original) => ({
  ...await original<typeof import('technicals/whisper-cli')>(),
  locateWhisper: () => ({ cli: '/whisper/whisper-cli', model: '/whisper/ggml-base.bin' }),
  runWhisper: async (_dirs: string[], pcm: Buffer) => { fake.whisperRuns.push(pcm.length); return fake.whisperSays; },
}));

// Le plugin livré.
vi.mock('technicals/paths', () => repoResources());

const RATE = 16000;
// Une seconde de parole : un signal franc, bien au-dessus du seuil du silence.
const speech = () => new Int16Array(RATE).fill(0.2 * 0x7fff).buffer;
// Une seconde muette.
const mute = () => new Int16Array(RATE).buffer;
// Une parole trop courte : un dixième de seconde.
const tooShort = () => new Int16Array(RATE / 10).fill(0.2 * 0x7fff).buffer;

let root = '';

beforeEach(() => {
  vi.resetModules();
  fake.whisperSays = '';
  fake.whisperRuns.length = 0;
  fake.prompts.length = 0;
  root = profile('whisper-page-text-');
  // Un agent affiché : une dictée aurait à qui partir (agentReview: false, le pire cas d'avant).
  writeConfig(root, [{ id: 'a1', dir: root, name: 'essai', model: '', effort: '', mode: 'default', sessionId: null }],
    { agentSelected: 'a1', autoPaste: false, agentReview: false });
});

describe('la transcription est rendue à la page, telle que whisper l’a rendue', () => {
  it('le texte rendu à la page est celui que whisper vient de rendre', async () => {
    fake.whisperSays = 'bonjour le monde';
    const { transcribe } = await import('app/controllers');

    const result = await transcribe(speech());

    // Le texte rendu est exactement la sortie de whisper.
    expect(result.text).toBe(fake.whisperSays);
  });
});

describe('pas de whisper sur du silence', () => {
  it.each([
    ['muet', mute],
    ['trop court', tooShort],
  ])('un enregistrement %s n’est pas donné à whisper', async (_name, audio) => {
    fake.whisperSays = 'texte inventé sur du silence';
    const { transcribe } = await import('app/controllers');

    await transcribe(audio());

    // whisper n'a reçu aucun audio.
    expect(fake.whisperRuns).toEqual([]);
  });
});
