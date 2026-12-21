import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { branchNoteKey, findNote, invariantLine, locateNote, noteDesign, noteKey, parseNote } from 'core/vibecoder';

// Une vraie note du dépôt (0.7.0) : sa Forme est un bloc de code « chemin  contrat ».
const ROOT = path.resolve(__dirname, '../../../../../..');
const real = parseNote(fs.readFileSync(path.join(ROOT, 'docs/tickets/feat/0.7.0-taches-en-arriere-plan.md'), 'utf8'));

describe('parseNote sur une vraie note (0.7.0)', () => {
  it('son titre est le premier titre #', () => {
    expect(real.title).toBe('0.7.0 — Ce que l\'agent surveille et lance en arrière-plan, visible');
  });

  it('« Ce que ça fait » est rédigée', () => {
    expect(real.filled).toBe(true);
  });

  it('ses rubriques sont ses titres ##, dans l\'ordre', () => {
    expect(real.sections.map((s) => s.name)).toEqual(
      ['Ce que ça fait', 'Ce que ça ne doit pas faire', 'Ce que ça touche', 'Forme', 'Pistes pour plus tard']);
  });

  it('chaque ligne « ne doit pas » porte sa marque', () => {
    expect(real.mustNot.map((l) => l.mark)).toEqual(['invariant', 'invariant', 'structure', 'review', 'variant']);
  });

  it('une ligne « ne doit pas » réunit ses lignes de suite', () => {
    expect(real.mustNot[3].text).toBe('Montrer les tâches d\'un autre agent ou d\'une autre session que celle affichée (I-22). → vu en review');
  });

  it('les modules de la Forme sont les lignes du bloc qui commencent par un chemin', () => {
    expect(real.modules.map((m) => m.path)).toEqual([
      'shared/bridge/types.ts', 'main/core/agents/tasks.ts', 'main/core/agents/runtime.ts', 'main/core/conversation/tasks-view.ts',
      'main/helpers/text.ts', 'main/app/controllers/conversation.ts', 'renderer/app/panel/components/header.tsx',
      'renderer/app/panel/components/tasks-pane.tsx', 'renderer/app/panel/panel-app.tsx', 'renderer/app/icon/',
    ]);
  });

  it('le contrat d\'un module est la fin de sa ligne', () => {
    expect(real.modules.find((m) => m.path === 'main/helpers/text.ts')?.contract).toBe('tail(text, lines, maxChars) (pur)');
  });

  it('le contrat d\'un module réunit ses lignes de suite, plus indentées, une par ligne (contractParts recolle les phrases)', () => {
    expect(real.modules.find((m) => m.path === 'main/core/agents/tasks.ts')?.contract).toBe(
      'Task, TaskLog { tasks, tools } ; EMPTY_LOG ;\napplyTaskEvent(log, m, now) → log (pur, même\nréférence si rien ne change) ; runningTasks(log)'
      + '\n· ne connaît pas : le runtime, le disque\n· utilisé par : core/agents (runtime),\ncore/conversation');
  });

  it('la Forme est aussi rendue telle quelle', () => {
    expect(real.forme.startsWith('La source n\'est pas la transcription')).toBe(true);
  });
});

// Le style de la note 0.8.0 : un dossier, puis ses fichiers indentés.
const GROUPS = `# 0.8.0 — x

## Forme

\`\`\`
main/technicals/git/        gitRun(dir) : git en execFile
                            · ne connaît pas : VibeCoder
main/core/vibecoder/        pur ; disque et git injectés
  note.ts                   parseNote(md) → NoteFacts ;
                            noteKey(branch, version)
  test-files.ts             isTest, caseTitles(src)
resources/vibecoder/        README.md, actions.fr.json,
                            plugin/.claude-plugin/plugin.json
package.json                extraResources
\`\`\`
`;

describe('parseNote : modules en dossiers (style 0.8.0)', () => {
  const { modules } = parseNote(GROUPS);

  it('les fichiers indentés sous un dossier deviennent dossier/fichier', () => {
    expect(modules.map((m) => m.path)).toContain('main/core/vibecoder/note.ts');
  });

  it('un dossier qui a des fichiers n\'est plus un module lui-même', () => {
    expect(modules.map((m) => m.path)).not.toContain('main/core/vibecoder/');
  });

  it.each<[string, () => unknown, unknown]>([
    ['le contrat d\'un fichier du dossier réunit ses lignes de suite', () => modules.find((m) => m.path === 'main/core/vibecoder/note.ts')?.contract, 'parseNote(md) → NoteFacts ;\nnoteKey(branch, version)'],
    ['un dossier sans fichiers indentés reste un module, avec son contrat', () => modules.find((m) => m.path === 'main/technicals/git/')?.contract, 'gitRun(dir) : git en execFile\n· ne connaît pas : VibeCoder'],
    ['un chemin aligné sur le contrat du dossier en est la suite, pas un fichier', () => modules.find((m) => m.path === 'resources/vibecoder/')?.contract, 'README.md, actions.fr.json,\nplugin/.claude-plugin/plugin.json'],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toBe(expected);
  });

  it('un fichier sans dossier (package.json) est un module', () => {
    expect(modules.map((m) => m.path)).toEqual([
      'main/technicals/git/', 'main/core/vibecoder/note.ts', 'main/core/vibecoder/test-files.ts', 'resources/vibecoder/', 'package.json',
    ]);
  });
});

// Le style de gt-plugins (G2-6752) : un titre ### par module, Expose / Ne connaît pas / Utilisé par.
const HEADINGS = `# G2-6752 — add 3d-picker — note de ticket

## Forme

### core/parser/helpers/input-preparers.ts

Expose : \`registerInputPreparer(workflowName, preparer)\`
Ne connaît pas : les pickers, la 3D
Utilisé par : \`useProcess\`

### core/ui/components/model-viewer-3d/helpers/convert-to-glb.ts, load-model.ts

Expose : \`convertToGlb(file)\`, \`loadModel(file)\`

### core/parser/node-components/

#### save-glb

Expose : \`SaveGLB\`

### Décisions de forme

Rien d'autre.
`;

// Une Forme dont les modules nomment leurs variants (skill forme, note 0.15.0-variants-tdd).
const WITH_VARIANTS = `# x

## Forme

\`\`\`
main/core/a.ts              a(x) → y
                            variants : main/core/tests/variants/a.test.ts
                              - un cas, puis un autre
main/core/b/                le dossier b
  c.ts                      c() → z
                            variants : main/core/b/tests/variants/c.test.ts (à créer)
                              - c rend z
\`\`\`
`;

describe('parseNote : la ligne variants d’un module (Forme)', () => {
  it('une ligne variants : et ses cas restent dans le contrat du module, sous un fichier comme sous un dossier', () => {
    expect(parseNote(WITH_VARIANTS).modules).toMatchObject([
      { path: 'main/core/a.ts', contract: 'a(x) → y\nvariants : main/core/tests/variants/a.test.ts\n- un cas, puis un autre' },
      { path: 'main/core/b/c.ts', contract: 'c() → z\nvariants : main/core/b/tests/variants/c.test.ts (à créer)\n- c rend z' },
    ]);
  });
});

describe('parseNote : une Forme aérée en bloc de code', () => {
  it('les lignes de suite d’une entrée restent des lignes (le panneau Forme les montre une à une)', () => {
    const md = '# x\n\n## Forme\n\n```\nmain/core/a.ts  a(x) → y\n    ne connaît pas : Electron\n    variants : main/core/tests/variants/a.test.ts\n      - un cas\n```\n';
    expect(parseNote(md).modules[0].contract).toBe('a(x) → y\nne connaît pas : Electron\nvariants : main/core/tests/variants/a.test.ts\n- un cas');
  });

  it('une phrase coupée sur deux lignes reste deux lignes : seul contractParts (le panneau) dit laquelle continue', () => {
    const md = '# x\n\n## Forme\n\n```\nmain/core/a.ts  a(x) → y ;\n    b() → z\n    ne connaît pas : Electron\n```\n';
    expect(parseNote(md).modules[0].contract).toBe('a(x) → y ;\nb() → z\nne connaît pas : Electron');
  });
});

describe('parseNote : modules en titres ### (style G2-6752)', () => {
  const { modules } = parseNote(HEADINGS);

  it('chaque titre ### qui est un chemin est un module', () => {
    expect(modules[0].path).toBe('core/parser/helpers/input-preparers.ts');
  });

  it('ses lignes forment le contrat, jointes par « · »', () => {
    expect(modules[0].contract).toBe('Expose : `registerInputPreparer(workflowName, preparer)` · Ne connaît pas : les pickers, la 3D · Utilisé par : `useProcess`');
  });

  it('un titre qui nomme deux fichiers : le premier est le chemin, le reste ouvre le contrat', () => {
    expect(modules[1]).toMatchObject({
      path: 'core/ui/components/model-viewer-3d/helpers/convert-to-glb.ts', contract: 'load-model.ts · Expose : `convertToGlb(file)`, `loadModel(file)`',
    });
  });

  it('un ### qui finit par / est un dossier : ses #### sont ses modules', () => {
    expect(modules[2]).toMatchObject({ path: 'core/parser/node-components/save-glb', contract: 'Expose : `SaveGLB`' });
  });

  it('un titre qui n\'est pas un chemin clôt le module précédent', () => {
    expect(modules).toHaveLength(3);
  });
});

describe('parseNote : modules en liste ou en texte', () => {
  it('une puce « `chemin` : contrat » donne le chemin et le contrat', () => {
    expect(parseNote('## Forme\n- `core/x.ts` : expose a\n').modules).toMatchObject([{ path: 'core/x.ts', contract: 'expose a' }]);
  });

  it('le gabarit <chemin> n\'est pas un module', () => {
    expect(parseNote('## Forme\n<chemin>   expose … · ne connaît pas …\n').modules).toMatchObject([]);
  });

  it('une phrase qui commence par un chemin suivi d\'une virgule n\'est pas un module', () => {
    expect(parseNote('## Forme\n`main/core/x.ts`, `main/core/y.ts` sont à part.\n').modules).toMatchObject([]);
  });

  it('une ligne de texte non indentée clôt le contrat du module précédent', () => {
    expect(parseNote('## Forme\nlib/a.ts  pur\nLe reste est de la colle.\n').modules).toMatchObject([{ path: 'lib/a.ts', contract: 'pur' }]);
  });

  it('la suite d\'un paragraphe qui commence par un chemin n\'est pas un module', () => {
    const forme = '## Forme\n**Relire.** Les fixtures de a.test.ts et\nmodule-code.test.ts qui écrivent une référence restent.\n\n**Canaux.** `src/preload/` et\n`shared/bridge/channels.ts` inchangés.\n\n```\nlib/a.ts  pur\n```\n';
    expect(parseNote(forme).modules).toMatchObject([{ path: 'lib/a.ts', contract: 'pur' }]);
  });

  it('avec un bloc de code et sans titre ###, une ligne de prose avant le bloc n\'est pas un module', () => {
    const forme = '## Forme\n- Le fichier `journey.ts` porte 7 et 10, donc `actions.ts` le précède.\n\njourney.ts porte 7 et 10.\n\n```\nlib/a.ts  pur\n```\n';
    expect(parseNote(forme).modules).toMatchObject([{ path: 'lib/a.ts', contract: 'pur' }]);
  });

  it('sans bloc de code, la Forme garde ses modules (ancienne note)', () => {
    expect(parseNote('## Forme\nLe fichier x.\n\njourney.ts porte 7 et 10.\n').modules).toMatchObject([{ path: 'journey.ts', contract: 'porte 7 et 10.' }]);
  });

  it('un titre ### avec un exemple de code dans son contrat garde ses modules', () => {
    const forme = '## Forme\n### lib/a.ts\nExpose : a\n```\nlib/b.ts  exemple\n```\n### lib/c.ts\nExpose : c\n';
    expect(parseNote(forme).modules.map((m) => m.path)).toMatchObject(['lib/a.ts', 'lib/c.ts']);
  });

  it('une rubrique « Shape » (anglais) est la Forme', () => {
    expect(parseNote('## Shape\nlib/a.ts  pure\n').modules).toMatchObject([{ path: 'lib/a.ts', contract: 'pure' }]);
  });
});

// Une note minimale, « Ce que ça ne doit pas faire » remplie de `lines`.
const mustNot = (...lines: string[]) => parseNote(`# x\n\n## Ce que ça ne doit pas faire\n${lines.join('\n')}\n`).mustNot;

describe('parseNote : la marque des lignes « ne doit pas »', () => {
  it.each<[string, () => unknown, unknown]>([
    ['→ invariant', () => mustNot('- Lire un fichier désigné. → invariant')[0].mark, 'invariant'],
    ['→ variant suffit', () => mustNot('- Bloquer le fil. → variant suffit')[0].mark, 'variant'],
    ['→ vu en review', () => mustNot('- Changer la vue. → vu en review')[0].mark, 'review'],
    ['→ structure', () => mustNot('- Un shell pour git. → structure')[0].mark, 'structure'],
    ['sans marque : null', () => mustNot('- Planter.')[0].mark, null],
    ['plusieurs marques : la première après la flèche', () => mustNot('- Faire travailler l\'agent en douce. → variant suffit (le message), structure (sendToAgent)')[0].mark, 'variant'],
    ['une flèche dans le texte : la marque suit la dernière', () => mustNot('- Changer A → B sans le dire. → invariant')[0].mark, 'invariant'],
    ['la marque sur une ligne de suite (guide § 7.1)', () => mustNot('- Monter toutes les vignettes.', '                                         → vérifié en review')[0].mark, 'review'],
    ['une marque en préfixe entre crochets : [structure]', () => mustNot('- [structure] Le picker ne connaît pas ComfyUI.')[0].mark, 'structure'],
    ['une marque en préfixe entre parenthèses : (review, sans test)', () => mustNot('- (review, sans test) La capture montre l\'angle affiché.')[0].mark, 'review'],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toBe(expected);
  });

  it('une ligne en attente « (…) » du modèle de note est écartée', () => {
    expect(mustNot('- (marquer → invariant les seules lignes critiques et invisibles à l\'écran)')).toEqual([]);
  });

  it('une rubrique « What it must not do » (anglais) est lue aussi', () => {
    expect(parseNote('## What it must not do\n- Leak a token. → invariant\n').mustNot).toEqual([{ text: 'Leak a token. → invariant', mark: 'invariant' }]);
  });
});

describe('parseNote : « Ce que ça fait » rédigée ou non', () => {
  it.each<[string, () => unknown, unknown]>([
    ['rubrique absente : non rédigée', () => parseNote('# x\n\n## Forme\nlib/a.ts  pur\n').filled, false],
    ['rubrique vide : non rédigée', () => parseNote('# x\n\n## Ce que ça fait\n\n## Forme\n').filled, false],
    ['rubrique qui ne contient qu\'un « (…) » : non rédigée', () => parseNote('# x\n\n## Ce que ça fait\n- (à rédiger)\n').filled, false],
    ['« What it does » (anglais) avec du texte : rédigée', () => parseNote('# x\n\n## What it does\nA button.\n').filled, true],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toBe(expected);
  });

  it('un ## dans un bloc de code n\'ouvre pas de rubrique', () => {
    expect(parseNote('# x\n\n## Ce que ça fait\n```\n## pas un titre\n```\n').sections.map((s) => s.name)).toEqual(['Ce que ça fait']);
  });
});

describe('noteKey : la clé de la note d\'après la branche', () => {
  it.each<[string, () => unknown, unknown]>([
    ['un ticket G2-6675', () => noteKey('feat/G2-6675-add-picker', '1.0.0'), 'G2-6675'],
    ['un ticket WT-14', () => noteKey('WT-14-release-builder', null), 'WT-14'],
    ['une version portée par la branche (0.8.0), « vibecoder-1 » n\'étant pas un ticket', () => noteKey('feat/0.8.0-vibecoder-1-socle', '0.7.0'), '0.8.0'],
    ['le ticket avant la version', () => noteKey('feat/G2-6675-v1.2.3', null), 'G2-6675'],
    ['ni ticket ni version dans la branche : la version donnée', () => noteKey('feat/vibecoder', '0.7.0'), '0.7.0'],
    ['rien du tout : null', () => noteKey('main', null), null],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toBe(expected);
  });
});

describe('findNote : le .md de docs/tickets/ qui nomme la clé', () => {
  it.each<[string, () => unknown, unknown]>([
    ['le fichier dont le nom contient la clé', () => findNote(['README.md', 'docs/tickets/feat/G2-6675-add-picker.md'], 'G2-6675'), 'docs/tickets/feat/G2-6675-add-picker.md'],
    ['sans tenir compte de la casse', () => findNote(['docs/tickets/feat/g2-6675-x.md'], 'G2-6675'), 'docs/tickets/feat/g2-6675-x.md'],
    ['en mot entier : g2-66751 n\'est pas g2-6675', () => findNote(['docs/tickets/feat/g2-66751-x.md'], 'G2-6675'), null],
    ['en mot entier : 10.8.0 n\'est pas 0.8.0', () => findNote(['docs/tickets/feat/10.8.0-x.md', 'docs/tickets/feat/0.8.0-vibecoder.md'], '0.8.0'), 'docs/tickets/feat/0.8.0-vibecoder.md'],
    ['seulement un .md sous docs/tickets/', () => findNote(['notes/G2-6675.md', 'docs/tickets/feat/G2-6675.txt'], 'G2-6675'), null],
    ['plusieurs : le premier dans l\'ordre des chemins', () => findNote(['docs/tickets/refactor/0.7.0-processus.md', 'docs/tickets/feat/0.7.0-taches.md'], '0.7.0'), 'docs/tickets/feat/0.7.0-taches.md'],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toBe(expected);
  });

  it('plusieurs, dont celle nommée comme la branche : celle-là, même si une autre vient avant', () => {
    const paths = ['docs/tickets/feat/0.12.0-worktrees.md', 'docs/tickets/refactor/0.12.0-creer-relire.md'];
    expect(findNote(paths, '0.12.0', 'refactor/0.12.0-creer-relire')).toBe('docs/tickets/refactor/0.12.0-creer-relire.md');
    expect(findNote(paths, '0.12.0', 'refactor/0.12.0-autre')).toBe('docs/tickets/feat/0.12.0-worktrees.md');
  });
});

describe('locateNote : la note parmi les fichiers changés et ceux que git ignore', () => {
  const kept = 'docs/tickets/feat/0.16.0-autre.md';
  const own = 'docs/tickets/feat/0.16.0-notes-hors-projet.md';

  it('aucun fichier ignoré : le résultat de findNote, ignored false', () => {
    const changed = ['README.md', kept, own];
    expect(locateNote(changed, [], '0.16.0', 'feat/0.16.0-notes-hors-projet')).toEqual({ path: findNote(changed, '0.16.0', 'feat/0.16.0-notes-hors-projet'), ignored: false });
    expect(locateNote(changed, [], '0.16.0')).toEqual({ path: kept, ignored: false });
  });

  it('la note nommée comme la branche, ignorée, une autre note de la version changée : la note ignorée', () => {
    expect(locateNote([kept], [own], '0.16.0', 'feat/0.16.0-notes-hors-projet')).toEqual({ path: own, ignored: true });
  });

  it('seule une note ignorée nommée comme la branche compte : elle, ignored true', () => {
    expect(locateNote(['README.md', 'docs/tickets/feat/0.15.0-x.md'], [own], '0.16.0', 'feat/0.16.0-notes-hors-projet')).toEqual({ path: own, ignored: true });
  });

  it('une note ignorée qui porte la clé sans être nommée comme la branche (celle d\'une branche passée) : null', () => {
    expect(locateNote([], ['docs/tickets/feat/0.16.0-a.md'], '0.16.0', 'feat/0.16.0-b')).toBeNull();
    expect(locateNote([], [own], '0.16.0')).toBeNull();
  });

  it('rien sous docs/tickets/ qui porte la clé : null', () => {
    expect(locateNote(['README.md'], ['docs/tickets/feat/0.15.0-x.md', 'notes/0.16.0.md'], '0.16.0')).toBeNull();
    expect(locateNote([], [], '0.16.0')).toBeNull();
  });

  it('la note changée nommée comme la branche l\'emporte sur une ignorée qui vient avant', () => {
    expect(locateNote([own], ['docs/tickets/feat/0.16.0-a.md'], '0.16.0', 'feat/0.16.0-notes-hors-projet')).toEqual({ path: own, ignored: false });
  });
});

// Une entrée à plusieurs chemins (T-15) : des fichiers qui ne compilent qu'ensemble, un seul module.
const MULTI = `# x

## Forme

\`\`\`
main/core/a.ts + main/core/b.ts + main/helpers/  expose a, b
                            · ne connaît pas : le disque
  main/core/c.ts            ne doit pas être un module du dossier
main/core/reads.ts  + artifactsOf(x) → liste
SPEC.md + README.md  doc
main/core/solo.ts           un seul chemin
\`\`\`
`;

describe('parseNote : une entrée à plusieurs chemins (T-15)', () => {
  const { modules } = parseNote(MULTI);

  it('deux chemins et un dossier sur une ligne : un module, ses trois chemins, son contrat', () => {
    expect(modules[0]).toEqual({
      path: 'main/core/a.ts + main/core/b.ts + main/helpers/',
      paths: ['main/core/a.ts', 'main/core/b.ts', 'main/helpers/'],
      contract: 'expose a, b\n· ne connaît pas : le disque\nmain/core/c.ts            ne doit pas être un module du dossier',
    });
    expect(modules).toHaveLength(4);
  });

  it.each<[string, () => unknown, unknown]>([
    ['un contrat qui commence par « + » après deux espaces : pas de chemin de plus', () => modules[1], { path: 'main/core/reads.ts', paths: ['main/core/reads.ts'], contract: '+ artifactsOf(x) → liste' }],
    ['« SPEC.md + README.md  doc » : un module, deux chemins', () => modules[2], { path: 'SPEC.md + README.md', paths: ['SPEC.md', 'README.md'], contract: 'doc' }],
    ['une entrée à un chemin : inchangée, paths d\'un élément', () => modules[3], { path: 'main/core/solo.ts', paths: ['main/core/solo.ts'], contract: 'un seul chemin' }],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toEqual(expected);
  });
});

describe('noteDesign : la conception de la note, sans la Forme', () => {
  const note = [
    '# Titre du ticket', '', 'Un mot avant.', '',
    '## Contexte', '', 'Avant « Ce que ça fait ».', '',
    '## Ce que ça fait', '', '- Une chose.', '',
    '## Ce que ça ne doit pas faire', '', '- Rien. → variant', '',
    '## Forme', '', '```', 'a.ts  contrat', '## pas un titre', '```', '',
    '## Pistes pour plus tard', '', 'Plus tard.', '',
  ].join('\n');

  it('une note entière : la Forme absente, les autres rubriques avec leur titre', () => {
    expect(noteDesign(note)).toBe([
      '## Ce que ça fait', '', '- Une chose.', '',
      '## Ce que ça ne doit pas faire', '', '- Rien. → variant', '',
      '## Pistes pour plus tard', '', 'Plus tard.',
    ].join('\n'));
  });

  it('un bloc de code de la Forme qui contient « ## » : ignoré avec elle', () => {
    const out = noteDesign(note);
    expect(out).not.toContain('pas un titre');
    expect(out).not.toContain('a.ts');
    expect(out).toContain('## Pistes pour plus tard');
  });

  it('le titre # et ce qui précède « Ce que ça fait » : absents', () => {
    const out = noteDesign(note);
    expect(out).not.toContain('Titre du ticket');
    expect(out).not.toContain('Un mot avant');
    expect(out).not.toContain('Contexte');
  });

  it('sans rubrique : \'\'', () => {
    expect(noteDesign('')).toBe('');
    expect(noteDesign('# Titre\n\nDu texte, aucune rubrique.\n')).toBe('');
  });

  it('sans « Ce que ça fait » : toutes les rubriques hors Forme', () => {
    expect(noteDesign('# T\n\n## Contexte\n\nUn.\n\n## Forme\n\nx\n\n## Fin\n\nDeux.\n'))
      .toBe('## Contexte\n\nUn.\n\n## Fin\n\nDeux.');
  });

  it('un bloc de code d\'une autre rubrique qui contient « ## » ne la coupe pas', () => {
    const md = '## Ce que ça fait\n\n```md\n## dedans\n```\n\n## Forme\n\nx\n';
    expect(noteDesign(md)).toBe('## Ce que ça fait\n\n```md\n## dedans\n```');
  });

  it('CRLF : lu comme LF', () => {
    expect(noteDesign('# T\r\n\r\n## Ce que ça fait\r\n\r\nUne.\r\n\r\n## Forme\r\n\r\nx\r\n')).toBe('## Ce que ça fait\n\nUne.');
  });

  it('la Forme se reconnaît à son titre : « Forme », « Shape », casse ignorée', () => {
    for (const h of ['Forme', 'forme', 'Shape', 'Form']) {
      expect(noteDesign(`## Ce que ça fait\n\nUne.\n\n## ${h}\n\nsecret\n`)).toBe('## Ce que ça fait\n\nUne.');
    }
  });

  it('une rubrique vide garde son titre', () => {
    expect(noteDesign('## Ce que ça fait\n\n## Fin\n\nx\n')).toBe('## Ce que ça fait\n\n## Fin\n\nx');
  });
});

describe('branchNoteKey : la clé de la note pour le relevé', () => {
  it('le ticket, sinon la version, sinon le nom de la branche sans son type', () => {
    expect([branchNoteKey('feat/G2-6799-imagine'), branchNoteKey('feat/0.16.0-notes'), branchNoteKey('feat/teams-admins')]).toEqual(['G2-6799', '0.16.0', 'teams-admins']);
  });
  it('une branche sans ticket ni version trouve sa note ignorée par git, nommée comme elle', () => {
    const ignored = ['docs/tickets/chore/project-layout.md', 'docs/tickets/feat/teams-admins.md', 'docs/tickets/feat/test-portal.md'];
    expect(locateNote([], ignored, branchNoteKey('feat/teams-admins'), 'feat/teams-admins')).toEqual({ path: 'docs/tickets/feat/teams-admins.md', ignored: true });
  });
  it('une branche sans ticket ni version : seulement la note de nom exact, jamais celle qui contient le mot', () => {
    const changed = ['docs/tickets/fix/teams-admins.md'];
    expect(locateNote(changed, ['docs/tickets/fix/teams-admins.md'], branchNoteKey('fix/teams'), 'fix/teams')).toBeNull();
    expect(findNote(changed, branchNoteKey('fix/teams'), 'fix/teams')).toBeNull();
    expect(findNote([...changed, 'docs/tickets/chore/teams.md'], branchNoteKey('fix/teams'), 'fix/teams')).toBe('docs/tickets/chore/teams.md');
  });
});

describe('invariantLine : la ligne d\'une règle, sans ce qui suit « → invariant »', () => {
  const rule = 'Perdre la preuve d\'une ligne. → invariant';

  it('une décision collée après « → invariant » est retirée', () => {
    expect(invariantLine(`${rule} Décision : on garde le test X.`)).toBe(rule);
  });

  it('« → invariant » seul en fin de ligne : la ligne entière', () => {
    expect(invariantLine(rule)).toBe(rule);
  });

  it('« → variant suffit » : la ligne telle quelle', () => {
    const line = 'Perdre une ligne. → variant suffit Décision : rien.';
    expect(invariantLine(line)).toBe(line);
  });

  it('la flèche ASCII « -> invariant » est coupée de même', () => {
    expect(invariantLine('Perdre une ligne. -> invariant Décision : X.')).toBe('Perdre une ligne. -> invariant');
  });

  it('sans marque : telle quelle ; un pluriel « invariants » garde son mot entier', () => {
    expect(invariantLine('Une règle sans marque.')).toBe('Une règle sans marque.');
    expect(invariantLine('Règle. → invariants Décision : X.')).toBe('Règle. → invariants');
  });

  it('parseNote garde la décision collée à la ligne : invariantLine la retire', () => {
    const { mustNot } = parseNote('# T\n\n## Ce que ça ne doit pas faire\n\n- Règle. → invariant\n  Décision : X.\n');
    expect(mustNot[0].text).toBe('Règle. → invariant Décision : X.');
    expect(invariantLine(mustNot[0].text)).toBe('Règle. → invariant');
  });
});
