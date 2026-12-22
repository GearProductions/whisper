// Invariants des ponts (SPEC I-20) : la page n'a que ses canaux, et le
// principal n'écoute la fenêtre que sur les siens, en contrôlant l'expéditeur.
// Protégé : si ce test échoue, corriger le code. Un canal ajouté se décide
// (SPEC.md, note du ticket) avant d'entrer dans ces listes.
//
// Les règles de structure (qui écoute les pages, sur quels canaux : lecture du
// code) sont dans tests/structure/bridges.test.ts.
//
// Le reste du contrat est vérifié par le typage : la table de gestionnaires de
// chaque fenêtre (HandlerTable) couvre exactement ses canaux.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PANEL_CHANNELS } from '../../src/shared/bridge/channels';

// Un faux `electron` pour les ponts : relève le nom exposé et les canaux empruntés.
const fake = vi.hoisted(() => ({
  exposed: {} as Record<string, Record<string, (...a: unknown[]) => unknown>>,
  used: [] as [string, string, unknown[]][],
}));
vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: (name: string, api: Record<string, (...a: unknown[]) => unknown>) => { fake.exposed[name] = api; } },
  ipcRenderer: {
    send: (ch: string, ...a: unknown[]) => { fake.used.push(['send', ch, a]); },
    invoke: (ch: string, ...a: unknown[]) => { fake.used.push(['invoke', ch, a]); return Promise.resolve(); },
    on: (ch: string) => { fake.used.push(['events', ch, []]); },
  },
  webUtils: { getPathForFile: () => '' },
}));

beforeEach(() => { fake.exposed = {}; fake.used = []; });

async function bridge(file: string) {
  vi.resetModules();
  await import(`../../src/preload/${file}`);
  const names = Object.keys(fake.exposed);
  expect(names).toHaveLength(1);
  for (const fn of Object.values(fake.exposed[names[0]])) fn(() => {}, 0);
  const by = (kind: string) => [...new Set(fake.used.filter(([k]) => k === kind).map(([, ch]) => ch))].sort();
  return { name: names[0], send: by('send'), invoke: by('invoke'), events: by('events') };
}
const sorted = (l: readonly string[]) => [...l].sort();

describe('pont du panneau', () => {
  it('le panneau : ses canaux, et seulement eux', async () => {
    const b = await bridge('panel');

    // Le pont s'expose sous le nom attendu par la page.
    expect(b.name).toBe('conv');
    // Il n'emprunte que les canaux du panneau, et tous.
    expect(b.send).toEqual(sorted(PANEL_CHANNELS.send));
    expect(b.invoke).toEqual(sorted(PANEL_CHANNELS.invoke));
    expect(b.events).toEqual(sorted(PANEL_CHANNELS.events));
  });
});
