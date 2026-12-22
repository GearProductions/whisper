// Le principal réel démarré sans fenêtre : les canaux de la page ouverts comme au lancement, le panneau ouvert, une opération
// de l'écran, l'attente du relevé, la fermeture.
// Ne connaît pas : ce que vérifient les tests (aucun expect, aucun témoin).
// Utilisé par : le barrel (harness). Les imports de l'appli sont dynamiques : après vi.resetModules() du cas.
import { vi } from 'vitest';
import type { SendResult, VibeView } from 'shared/bridge';
import { slow } from 'app/controllers/tests/slow';
import { windows, type FakeWin } from './electron';

// Le délai du relevé (git, fs.watch, le SDK factice), triplé sur la CI Windows (slow).
export const settle = (ms = 300): Promise<void> => new Promise((r) => setTimeout(r, slow(ms)));

// Le vrai setTimeout, pris au chargement : quiet attend même sous une horloge simulée.
const realSetTimeout = globalThis.setTimeout;
const pending = () => (globalThis as { __pendingChildren?: number }).__pendingChildren ?? 0;
// Attendre que l'appli se taise, au lieu d'un délai fixe : plus aucun processus enfant en cours (git :
// tests/track-children.ts), sur deux coups d'œil de suite à 15 ms d'écart ; au plus max ms, puis on rend la main :
// l'assertion qui suit dira ce qui manque.
export async function quiet(max = 1500): Promise<void> {
  const deadline = Date.now() + slow(max);
  let calm = 0;
  while (Date.now() < deadline && calm < 2) {
    await new Promise((r) => realSetTimeout(r, 15));
    calm = pending() === 0 ? calm + 1 : 0;
  }
}

// Le panneau ouvert sur l'agent, son premier relevé reçu.
export async function openPanel(agentId: string): Promise<FakeWin> {
  const { openConversation } = await import('app/windows');
  const { panelReady } = await import('app/controllers');
  (await import('app/ipc')).registerIpc();
  openConversation(agentId);
  const panel = windows().at(-1)!;
  panel.emit('ready-to-show');
  await panelReady();
  await quiet();
  return panel;
}

// Une opération de l'écran, comme la page l'envoie (conv:vibeRun).
export async function click(id: string, args: object = {}): Promise<SendResult> {
  return (await import('app/controllers')).runVibe(id, args);
}

// Le dernier relevé reçu par la page.
export const viewOf = (panel: FakeWin) => panel.sent.filter(([ch]) => ch === 'conv:vibe').at(-1)?.[1] as VibeView;

// À appeler après chaque cas (afterEach) : les minuteries rendues, et un dernier relevé attendu, qui remplace celui que
// l'appli aurait fait plus tard — il tomberait pendant le cas suivant et lirait ses fichiers.
export async function closeAll(): Promise<void> {
  vi.useRealTimers();
  // un fichier qui remplace les contrôleurs (vi.mock) n'a pas de relevé
  try { await (await import('app/controllers')).refreshVibe?.({ now: true }); } catch { /* contrôleurs factices */ }
}
