// Les processus enfants en cours, comptés pour les tests du principal (setupFiles) : execFile et spawn de
// node:child_process sont enveloppés, un compteur global monte à leur départ et descend à leur fin. Le décor des tests
// (app/tests/harness, quiet) attend qu'il retombe à zéro au lieu d'attendre un délai fixe (T-38, T-45).
// Ne connaît pas : l'appli, les tests eux-mêmes. Rien n'est changé du comportement d'execFile ni de spawn.
// Utilisé par : vitest.config.mts (setupFiles du principal), app/tests/harness (quiet).
import cp from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';

type Tracked = typeof globalThis & { __pendingChildren?: number; __childrenTracked?: boolean };
const g = globalThis as Tracked;

if (!g.__childrenTracked) {
  g.__childrenTracked = true;
  g.__pendingChildren = 0;
  const follow = <T extends cp.ChildProcess>(child: T): T => {
    g.__pendingChildren! += 1;
    let done = false;
    const end = () => { if (!done) { done = true; g.__pendingChildren! -= 1; } };
    child.once('close', end);
    child.once('error', end);
    return child;
  };
  const execFile = cp.execFile;
  const spawn = cp.spawn;
  (cp as { execFile: unknown }).execFile = function (this: unknown, ...args: unknown[]) {
    return follow((execFile as (...a: unknown[]) => cp.ChildProcess).apply(this, args));
  };
  (cp as { spawn: unknown }).spawn = function (this: unknown, ...args: unknown[]) {
    return follow((spawn as (...a: unknown[]) => cp.ChildProcess).apply(this, args));
  };
  syncBuiltinESMExports();   // les imports nommés (import { execFile } from 'node:child_process') suivent
}
