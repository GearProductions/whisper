// Les ids c<rang>/<i> du fichier d'un commit (commitFile) : en Relire seulement,
// le commit et le fichier de ce rang, rien pour un id qui n'en est pas un ; le
// témoin (le chemin) est dans invariants/commit-file.test.ts.
//
// Une fonction pure, appelée sur un relevé écrit à la main.
import { describe, expect, it } from 'vitest';
import type { VibeView } from 'shared/bridge';
import { commitFile } from 'core/vibecoder';

// Un relevé en Relire : la note, un test d'invariant, un module touché (son
// fichier m0/0) et deux commits, chacun ses fichiers (ids c<rang>/<i>).
const file = (id: string, p: string) => ({ id, path: p });
const reviewed: VibeView = {
  agentId: 'a1', lang: 'fr', flow: 'review', autonomy: 'guide',
  agent: { model: 'opus', effort: 'high', mode: 'default' },
  repo: { branch: 'feat/x', base: 'main', changed: 0 }, error: null, steps: [],
  note: { ...file('n1', 'docs/tickets/feat/x.md'), text: '# x', before: null, filled: true, mustNot: [], mark: null, formeMark: null },
  questions: [],
  modules: [{ path: 'src/main/core/x', paths: ['src/main/core/x'], contract: 'expose x', file: file('m1', 'src/main/core/x'), touched: true, commits: ['e83c516'],
    files: [file('m0/0', 'src/main/core/x/index.ts')] }],
  invariants: [{ ...file('t1', 'src/main/core/x/tests/invariants/x.test.ts'), blob: '3b18e512dba79e4c8300dd08aeb37f8e728b8dad', cases: ['cas'], lines: [1], source: '', reading: null, marks: {} }],
  variants: [],
  commits: [
    { hash: 'e83c516', subject: 'x', fixup: false, files: ['src/main/core/x/index.ts', 'src/main/core/x/a.ts'] },
    { hash: '9f2a0d1', subject: 'y', fixup: false, files: ['src/main/core/x/b.ts'] },
  ],
  outputs: {}, checklist: [], actions: [], skills: [], pr: null, prs: null, draft: [], time: 0,
};
// Le même relevé, en Créer.
const created: VibeView = { ...reviewed, flow: 'create' };

describe('commitFile : en Relire seulement, le fichier d’un commit par son id c<rang>/<i> du dernier relevé, jamais par un chemin', () => {
  it('témoin : c0/1, en Relire : le commit de ce rang', () => {
    // l'id mène au hash du commit qui porte ce fichier
    expect(commitFile(reviewed, 'c0/1')?.hash).toBe(reviewed.commits[0].hash);
  });

  it('c1/0, en Relire : le fichier du commit de ce rang, pas d’un autre', () => {
    // le rang choisit le commit
    expect(commitFile(reviewed, 'c1/0')?.hash).toBe(reviewed.commits[1].hash);
  });

  it.each([
    ['c0/0, en Créer : hors de Relire, aucun fichier d\'un commit n\'est suivi', created, 'c0/0'],
    ['un rang de commit inconnu (c9/0) : le relevé n\'a pas de dixième commit', reviewed, 'c9/0'],
    ['un fichier inconnu d’un commit connu (c0/9) : le premier commit n\'a pas de dixième fichier', reviewed, 'c0/9'],
    ['l’id d’un commit seul (c0), sans fichier : un commit n\'est pas un de ses fichiers', reviewed, 'c0'],
    ['l’id d’un fichier de module (m0/0), en Relire : pas le fichier d\'un commit, même au même chemin', reviewed, 'm0/0'],
    ['l’id de la note, en Relire : la note n\'est pas le fichier d\'un commit', reviewed, 'n1'],
  ])('%s : rien', (_, view, id) => {
    expect(commitFile(view, id)).toBeNull();
  });
});
