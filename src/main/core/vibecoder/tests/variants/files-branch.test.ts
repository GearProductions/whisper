// Les formes d'id b<i> d'un fichier de la branche (codeFile) : le rang exact dans
// view.files du dernier relevé, jamais un chemin ; ce que les invariants gardent
// en témoin (dont b0 en Relire) est dans invariants/files-branch.test.ts.
//
// Une fonction pure, appelée sur un relevé écrit à la main.
import { describe, expect, it } from 'vitest';
import type { VibeView } from 'shared/bridge';
import { codeFile } from 'core/vibecoder';

// Un relevé en Créer, sans Forme (aucun module) : la note seule.
const file = (id: string, p: string) => ({ id, path: p });
const base: VibeView = {
  agentId: 'a1', lang: 'fr', flow: 'create', autonomy: 'guide',
  agent: { model: 'opus', effort: 'high', mode: 'default' },
  repo: { branch: 'feat/x', base: 'main', changed: 2 }, error: null, steps: [],
  note: { ...file('n1', 'docs/tickets/feat/x.md'), text: '# x', before: null, filled: true, mustNot: [], mark: null, formeMark: null },
  questions: [], modules: [], invariants: [], variants: [],
  commits: [], outputs: {}, checklist: [], actions: [], skills: [], pr: null, prs: null, draft: [], time: 0,
};
// Le même relevé, avec les deux fichiers que change la branche (ids b0, b1).
const created = {
  ...base,
  files: [
    { ...file('b0', 'src/main/core/x/index.ts'), locked: null },
    { ...file('b1', 'src/main/core/x/old.ts'), deleted: true, locked: null },
  ],
};
// Le même relevé, en Relire.
const reviewed = { ...created, flow: 'review' as const };

describe('codeFile : un fichier de la branche par son id b<i> dans le dernier relevé, jamais par un chemin', () => {
  // Les formes d'id forgées (un rang négatif ne compte pas depuis la fin, un zéro devant ne fait pas b01 de b1, un hors liste, le chemin), en Créer et en Relire.
  it.each([
    ['créer', 'b-1', created], ['créer', 'b01', created],
    ['relire', 'b9', reviewed], ['relire', reviewed.files[0].path, reviewed], ['relire', 'b../../etc/passwd', reviewed],
    ['relire', 'b/etc/passwd', reviewed], ['relire', 'b-1', reviewed], ['relire', 'b01', reviewed],
  ] as const)('en %s, %s : rien', (_, id, view) => {
    expect(codeFile(view, id)).toBeNull();
  });
});
