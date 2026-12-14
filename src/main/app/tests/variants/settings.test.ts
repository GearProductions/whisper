// Variantes de app/settings : ensureVibeFiles (le script vibecoder exécutable ; le ménage des fichiers retirés ; le détail
// des cas est dans tests/invariants/vibe-files-retired.test.ts), vibeCommands (la table livrée).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({ userData: '' }));
vi.mock('electron', () => ({ app: { getPath: () => fake.userData } }));
vi.mock('technicals/paths', async (original) => ({
  ...await original<typeof import('technicals/paths')>(),
  resourcePath: (name: string) => `${fake.userData}/livre/${name}`,
}));

const write = (file: string, content: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); };
const shipped = (rel: string) => path.join(fake.userData, 'livre', 'vibecoder', rel);
const installed = (rel: string) => path.join(fake.userData, 'vibecoder', rel);
const settings = async () => import('app/settings');
const start = async () => (await import('app/settings')).ensureVibeFiles();

beforeEach(() => { vi.resetModules(); fake.userData = fs.mkdtempSync(path.join(os.tmpdir(), 'whisper-settings-')); });
afterEach(() => { fs.rmSync(fake.userData, { recursive: true, force: true }); });

describe('ensureVibeFiles : la commande', () => {
  // Windows n'a pas de bit d'exécution : le lien de ~/.local/bin n'y existe pas.
  it.skipIf(process.platform === 'win32')('plugin/bin/vibecoder.mjs est exécutable une fois posé', async () => {
    write(shipped('plugin/bin/vibecoder.mjs'), '#!/usr/bin/env node\n');
    fs.chmodSync(shipped('plugin/bin/vibecoder.mjs'), 0o644);

    await start();

    expect(fs.statSync(installed('plugin/bin/vibecoder.mjs')).mode & 0o111).toBe(0o111);
  });
});

describe('vibeCommands', () => {
  const table = fs.readFileSync(path.resolve('resources/vibecoder/commands.json'), 'utf8');

  it('rend la table livrée, parsée', async () => {
    write(shipped('commands.json'), table);
    const { parseCommands } = await import('core/commands');
    expect((await settings()).vibeCommands()).toEqual(parseCommands(table));
  });

  it("ignore une copie de l'utilisateur : c'est le contrat, pas un réglage", async () => {
    write(shipped('commands.json'), table);
    write(installed('commands.json'), '{ pas une table');
    expect((await settings()).vibeCommands().commands.length).toBeGreaterThan(0);
  });

  it('lève devant une table fautive', async () => {
    write(shipped('commands.json'), '{ pas une table');
    expect((await settings()).vibeCommands).toThrow(/illisible/);
  });
});

describe('liveFile', () => {
  it("live.json, dans le dossier de l'appli", async () => {
    expect((await settings()).liveFile()).toBe(path.join(fake.userData, 'live.json'));
  });
});
