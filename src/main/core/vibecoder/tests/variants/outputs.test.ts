import { describe, expect, it } from 'vitest';
import {
  ciState, isOutputName, newRequestCard, parseChecklist, parseProof, parseQuestions, parseReading, proofOf, proofPasses, questionsRule, returnTags,
  stayedGreen, toiCount, worktreeCard,
} from 'core/vibecoder';

const READING_FR = `# src/main/core/x/tests/invariants/x.test.ts

## un chemin hors du dossier : refusé

\`\`\`pseudo
it("refuse un chemin qui sort du dossier", () => {
  // étant donné : un dossier et un fichier à côté
  // quand : on demande ../secret
  // alors : rien
  expect(safePath(dir, "../secret")).toBeNull()
})
\`\`\`

Cas limites :
- a/../../secret
- un lien qui sort
Garantit : I-34, la page ne fait pas lire un autre fichier
Attention : le realpath est simulé

## un chemin simple : accepté

\`\`\`pseudo
it("accepte", () => {})
\`\`\`

Garantit : la note, « Lire un fichier qu'une page désigne »
`;

describe('parseReading : un fichier de test lu en pseudo-code', () => {
  const cases = parseReading(READING_FR);

  it('un cas par titre ##, tel que dans le test', () => {
    expect(cases.map((c) => c.title)).toEqual(['un chemin hors du dossier : refusé', 'un chemin simple : accepté']);
  });

  it('le pseudo-code est le bloc du cas, sans ses clôtures', () => {
    expect(cases[1].pseudo).toBe('it("accepte", () => {})');
  });

  it('les cas limites sont la liste qui suit « Cas limites : »', () => {
    expect(cases[0].edges).toEqual(['a/../../secret', 'un lien qui sort']);
  });

  it.each<[string, () => unknown, unknown]>([
    ['« Garantit : » donne ce qu\'il garantit', () => cases[0].guarantees, 'I-34, la page ne fait pas lire un autre fichier'],
    ['« Attention : » donne le point d\'attention', () => cases[0].warning, 'le realpath est simulé'],
    ['sans « Attention : », pas de point d\'attention', () => cases[1].warning, null],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toBe(expected);
  });

  it('un ## dans le bloc de pseudo-code n\'ouvre pas de cas', () => {
    expect(parseReading('## a\n```pseudo\n## pas un cas\n```\n').map((c) => c.title)).toEqual(['a']);
  });

  it('en anglais : Edge cases, Guarantees, Warning', () => {
    expect(parseReading('## a case\n\nEdge cases:\n- empty\nGuarantees: nothing leaks\nWarning: a mock\n')).toEqual([
      { title: 'a case', pseudo: '', edges: ['empty'], guarantees: 'nothing leaks', warning: 'a mock' },
    ]);
  });
});

describe('parseQuestions : questions.md', () => {
  it('`## n. question` puis ses réponses proposées', () => {
    expect(parseQuestions('## 1. Combien de PR à la fois ?\n- Une\n- Plusieurs\n')).toEqual([
      { n: 1, text: 'Combien de PR à la fois ?', title: 'Combien de PR à la fois ?', options: ['Une', 'Plusieurs'] },
    ]);
  });

  it('le texte sous le titre complète la question', () => {
    expect(parseQuestions('## 2. Quel modèle ?\nLe banc n\'a pas tranché.\n- Sonnet\n')[0].text).toBe('Quel modèle ? Le banc n\'a pas tranché.');
  });

  it('une question sans réponse proposée', () => {
    expect(parseQuestions('## 1. Pourquoi ?\n')[0].options).toEqual([]);
  });

  it('fichier vide : plus de question', () => {
    expect(parseQuestions('')).toEqual([]);
  });

  it('`## 1. [important] Quoi ?` : n 1, level important, text sans le crochet', () => {
    expect(parseQuestions('## 1. [important] Quoi ?\n- Ça\n')).toEqual([
      { n: 1, text: 'Quoi ?', title: 'Quoi ?', options: ['Ça'], level: 'important' },
    ]);
  });

  it('`## 2. [secondaire] …` : level secondary', () => {
    const [q] = parseQuestions('## 2. [secondaire] Quel nom ?\n');
    expect([q.n, q.level, q.text]).toEqual([2, 'secondary', 'Quel nom ?']);
  });

  it('sans niveau, `[toi]` ou `[x]` en tête : pas de level, text entier', () => {
    const qs = parseQuestions('## 1. Quoi ?\n## 2. [toi] Quoi ?\n## 3. [x] Quoi ?\n');
    expect(qs.map((q) => [q.text, 'level' in q])).toEqual([['Quoi ?', false], ['[toi] Quoi ?', false], ['[x] Quoi ?', false]]);
  });

  it('le niveau plus loin dans le titre : pas de level', () => {
    const [q] = parseQuestions('## 1. Quoi [important] ?\n');
    expect([q.text, 'level' in q]).toEqual(['Quoi [important] ?', false]);
  });

  it('un questionnaire d\'avant : numéros, ordre et réponses inchangés, mêlé à des niveaux', () => {
    const qs = parseQuestions('## 3. Trois ?\n- a\n- b\n## [secondaire] Sans numéro ?\n## 7) [important] Sept ?\n1. oui\n');
    expect(qs.map((q) => [q.n, q.text, q.options, q.level])).toEqual([
      [3, 'Trois ?', ['a', 'b'], undefined],
      [2, 'Sans numéro ?', [], 'secondary'],
      [7, 'Sept ?', ['oui'], 'important'],
    ]);
  });

  it('le niveau seul, sans question : text vide, level posé ; la ligne suivante complète le texte', () => {
    expect(parseQuestions('## 1. [important]\nQuoi ?\n')[0]).toEqual({ n: 1, text: 'Quoi ?', title: '', context: 'Quoi ?', options: [], level: 'important' });
  });

  // La réponse recommandée (Express+, note 0.16.0-express-plus).
  it('une réponse « (recommandé: raison) » : son rang, son texte intact', () => {
    const [q] = parseQuestions('## 1. Où ?\n- Dans le projet\n- Dans les données (recommandé: rien dans le projet)\n');
    expect(q.recommended).toBe(1);
    expect(q.options[1]).toBe('Dans les données (recommandé: rien dans le projet)');
  });

  it.each<[string, () => unknown, unknown]>([
    ['« (recommended: reason) » en anglais : son rang', () => parseQuestions('## 1. Where?\n- Here (recommended: simpler)\n- There\n')[0].recommended, 0],
    ['aucune réponse marquée : pas de recommended', () => 'recommended' in parseQuestions('## 1. Où ?\n- a\n- b\n')[0], false],
    ['deux réponses marquées : pas de recommended', () => 'recommended' in parseQuestions('## 1. Où ?\n- a (recommandé: x)\n- b (recommended: y)\n')[0], false],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toBe(expected);
  });

  it('un « Accepter » marqué avant l\'endroit : son rang', () => {
    const md = '## 1. Dire où ?\n- **Accepter** (recommandé: la doc le dit) — *Ce que ça fait, puce 2* : « - il vit ici »\n- **Refuser**\n';
    expect(parseQuestions(md)[0].recommended).toBe(0);
  });

  it('« (recommandé » seulement dans le texte cité « … » : pas de recommended', () => {
    const md = '## 1. Dire où ?\n- **Accepter** — *Ce que ça fait, puce 2* : « - il vit ici (recommandé: la doc) »\n- **Refuser**\n';
    expect('recommended' in parseQuestions(md)[0]).toBe(false);
  });

  it.each<[string, () => unknown, unknown]>([
    ['la marque dans le texte cité ne compte pas, celle d\'une autre réponse oui', () => parseQuestions('## 1. Q ?\n- a : « (recommended » x\n- b (recommandé: y)\n')[0].recommended, 1],
    ['un guillemet « jamais fermé : le reste de la ligne est cité', () => 'recommended' in parseQuestions('## 1. Q ?\n- a : « (recommandé: y)\n')[0], false],
    ['la marque est lue sans égard à la casse', () => parseQuestions('## 1. Q ?\n- a\n- b (Recommandé : y)\n')[0].recommended, 1],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toBe(expected);
  });

  // Le titre et le contexte (note 0.16.0-interface-lecture).
  it('un titre, deux lignes de contexte, trois réponses : title, context joint', () => {
    const [q] = parseQuestions('## 1. Où le ranger ?\nPremière ligne.\nSeconde ligne.\n- a\n- b\n- c\n');
    expect([q.title, q.context, q.options]).toEqual(['Où le ranger ?', 'Première ligne. Seconde ligne.', ['a', 'b', 'c']]);
  });

  it('sans contexte : pas de context, title égal à text', () => {
    const [q] = parseQuestions('## 1. Où ?\n- a\n');
    expect(['context' in q, q.title]).toEqual([false, q.text]);
  });

  it('numéro et [important] retirés de title comme de text', () => {
    const [q] = parseQuestions('## 4. [important] Quoi ?\nPourquoi.\n- a\n');
    expect([q.title, q.text, q.level]).toEqual(['Quoi ?', 'Quoi ? Pourquoi.', 'important']);
  });

  it('text reste « titre contexte » : la clé des réponses en cours', () => {
    expect(parseQuestions('## 1. Quoi ?\nUn.\nDeux.\n- a\n')[0].text).toBe('Quoi ? Un. Deux.');
  });

  it('les lignes vides du contexte sont sautées, les blancs rognés', () => {
    expect(parseQuestions('## 1. Q ?\n\n  Un.  \n\nDeux.\n\n- a\n')[0].context).toBe('Un. Deux.');
  });

  it('une question sans réponse : son contexte quand même', () => {
    const [q] = parseQuestions('## 1. Q ?\nPourquoi.\n');
    expect([q.title, q.context, q.options]).toEqual(['Q ?', 'Pourquoi.', []]);
  });

  it('un texte après la première réponse n\'est pas du contexte', () => {
    const [q] = parseQuestions('## 1. Q ?\nUn.\n- a\nTrop tard.\n');
    expect([q.context, q.text]).toEqual(['Un.', 'Q ? Un.']);
  });

  it('un fichier CRLF : titre et contexte sans retour chariot', () => {
    const [q] = parseQuestions('## 1. Q ?\r\nUn.\r\n- a\r\n');
    expect([q.title, q.context, q.options]).toEqual(['Q ?', 'Un.', ['a']]);
  });

  it('chaque question a son titre et son contexte', () => {
    const qs = parseQuestions('## 1. A ?\nUn.\n- x\n## 2. B ?\n- y\n');
    expect(qs.map((q) => [q.title, q.context])).toEqual([['A ?', 'Un.'], ['B ?', undefined]]);
  });

  it('chaque question a son propre rang', () => {
    const qs = parseQuestions('## 1. A ?\n- x\n- y (recommandé: r)\n## 2. B ?\n- p (recommandé: r)\n- q\n');
    expect(qs.map((q) => q.recommended)).toEqual([1, 0]);
  });

  it('les niveaux [important] et [secondaire] lus comme avant, avec une réponse recommandée', () => {
    const qs = parseQuestions('## 1. [important] A ?\n- x (recommandé: r)\n## 2. [secondaire] B ?\n- p\n');
    expect(qs.map((q) => [q.n, q.text, q.level, q.recommended])).toEqual([[1, 'A ?', 'important', 0], [2, 'B ?', 'secondary', undefined]]);
  });
});

describe('parseChecklist : les cases d\'une liste', () => {
  it('cochées ou non, les autres lignes ignorées', () => {
    expect(parseChecklist('# Plan\n- [ ] Ouvrir le panneau\n- [x] Dicter\n* [X] Envoyer\n- pas une case\n')).toEqual([
      { text: 'Ouvrir le panneau', done: false }, { text: 'Dicter', done: true }, { text: 'Envoyer', done: true },
    ]);
  });
});

describe('isOutputName : les sorties d\'une PR', () => {
  it('pr-12.json : lu', () => {
    expect(isOutputName('pr-12.json')).toBe(true);
  });

  it('ecran.md : lu (une sortie de branche) ; pr-12-ecran.md : refusé (avant la 0.13.0)', () => {
    expect([isOutputName('ecran.md'), isOutputName('pr-12-ecran.md')]).toEqual([true, false]);
  });

  it('pr-0.json : refusé (pas de PR 0)', () => {
    expect(isOutputName('pr-0.json')).toBe(false);
  });

  it('pr-12-autre.md : refusé', () => {
    expect(isOutputName('pr-12-autre.md')).toBe(false);
  });
});

describe('worktreeCard : la fiche du worktree d’une PR (F-110)', () => {
  it('pr-12-worktree.json : un nom de sortie connu', () => {
    expect(isOutputName('pr-12-worktree.json')).toBe(true);
  });

  it('le dossier, chemin absolu, et la branche', () => {
    expect(worktreeCard(JSON.stringify({ dir: '/p-worktrees/pr-12', branch: 'pr-12' }))).toEqual({ dir: '/p-worktrees/pr-12', branch: 'pr-12' });
    expect(worktreeCard(JSON.stringify({ dir: '/p' }))).toEqual({ dir: '/p', branch: '' });
  });

  it('refusée : chemin relatif, caractère de contrôle, pas un texte, illisible', () => {
    for (const dir of ['p-worktrees/pr-12', '/p\n-x', 12, '']) expect(worktreeCard(JSON.stringify({ dir }))).toBeNull();
    expect(worktreeCard('{ pas du json')).toBeNull();
    expect(worktreeCard(null)).toBeNull();
  });
});

describe('newRequestCard : la branche d’une nouvelle demande', () => {
  it('new-request.json : un nom de sortie connu ; new-worktree.json : plus lu', () => {
    expect(isOutputName('new-request.json')).toBe(true);
    expect(isOutputName('new-worktree.json')).toBe(false);
  });

  it('la branche, un ref sûr', () => {
    expect(newRequestCard(JSON.stringify({ branch: 'feat/G2-3-bouton' }))).toEqual({ branch: 'feat/G2-3-bouton' });
  });

  it('refusée : une option, « .. », un espace, un caractère de contrôle, pas un texte, illisible', () => {
    for (const branch of ['-x', 'feat/../x', 'feat/a b', 'feat/x\n', 12, '']) expect(newRequestCard(JSON.stringify({ branch }))).toBeNull();
    expect(newRequestCard('{ pas du json')).toBeNull();
    expect(newRequestCard(null)).toBeNull();
  });
});

describe('questionsRule : la ligne de la consigne', () => {
  it('nomme questions.md dans le dossier de sorties, tel quel (espaces compris)', () => {
    const line = questionsRule('/home/x/vibecoder-out/mon agent');
    expect(line).toContain('/home/x/vibecoder-out/mon agent/questions.md');
    expect(line).toContain('note');
    expect(line.split('\n')).toHaveLength(1);
  });
});

// La preuve des invariants par mutation (note 0.16.0) : preuve.md.
const L1 = 'Lire un autre fichier. → invariant';
const L2 = 'Écrire hors du dossier. → invariant';

describe('preuve.md : une sortie connue', () => {
  it('preuve.md est un nom connu ; pr-1-preuve.md non', () => {
    expect([isOutputName('preuve.md'), isOutputName('pr-1-preuve.md')]).toEqual([true, false]);
  });

  it('liens.md (quel test garde quelle ligne, écrit par l\'alignement) est un nom connu', () => {
    expect([isOutputName('liens.md'), isOutputName('pr-1-liens.md')]).toEqual([true, false]);
  });
});

describe('parseProof : les rubriques de preuve.md', () => {
  it('[prouvé] : la ligne, prouvée, son mutant en détail', () => {
    expect(parseProof(`## [prouvé] ${L1}\n\nMutant : lit /etc/passwd.\nLe test échoue.\n`)).toEqual([
      { line: L1, proved: true, detail: 'Mutant : lit /etc/passwd.\nLe test échoue.' },
    ]);
  });

  it.each<[string, () => unknown, unknown]>([
    ['[proved], en anglais : de même', () => parseProof(`## [proved] ${L1}\nMutant: reads it.\n`), [{ line: L1, proved: true, detail: 'Mutant: reads it.' }]],
    ['[toi] : la ligne, pas prouvée, sa raison en détail', () => parseProof(`## [toi] ${L1}\n\nLe test reste vert.\n`), [{ line: L1, proved: false, detail: 'Le test reste vert.' }]],
    ['une étiquette inconnue, ou aucune : pas prouvée', () => parseProof(`## [vert] ${L1}\nx\n## ${L2}\ny\n`).map((r) => [r.line, r.proved]), [[L1, false], [L2, false]]],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toEqual(expected);
  });

  it('les rubriques dans l’ordre ; le texte avant la première est ignoré ; sans rubrique : rien', () => {
    expect(parseProof(`Intro\n## [prouvé] ${L1}\na\n## [toi] ${L2}\nb\n`).map((r) => r.line)).toEqual([L1, L2]);
    expect(parseProof('Rien à prouver.\n')).toEqual([]);
    expect(parseProof('')).toEqual([]);
  });

  it('fins de ligne Windows, espaces en bout de titre', () => {
    expect(parseProof(`## [prouvé] ${L1}  \r\nmutant\r\n`)).toEqual([{ line: L1, proved: true, detail: 'mutant' }]);
  });
});

describe('proofOf : l’état de la preuve pour les lignes de la note', () => {
  const proved = (l: string) => `## [prouvé] ${l}\n\nMutant.\n`;
  const toi = (l: string) => `## [toi] ${l}\n\nRaison.\n`;

  it('la note sans ligne « → invariant » : rien à prouver, avec ou sans fichier', () => {
    expect(proofOf('Rien à prouver.\n', [])).toEqual({ state: 'none', lines: [] });
    expect(proofOf(null, [])).toEqual({ state: 'none', lines: [] });
  });

  it('des lignes dans la note, pas de fichier : la preuve manque', () => {
    expect(proofOf(null, [L1])).toEqual({ state: 'missing', lines: [{ line: L1, proved: false, detail: '', found: false }] });
  });

  it('une ligne de la note sans rubrique : la preuve manque', () => {
    const p = proofOf(proved(L1), [L1, L2]);
    expect(p.state).toBe('missing');
    expect(p.lines.map((l) => [l.line, l.proved, l.found])).toEqual([[L1, true, true], [L2, false, false]]);
  });

  it('une rubrique [toi] : la preuve est bloquée', () => {
    expect(proofOf(toi(L1), [L1])).toEqual({ state: 'blocked', lines: [{ line: L1, proved: false, detail: 'Raison.', found: true }] });
  });

  it.each<[string, () => unknown, unknown]>([
    ['chaque ligne de la note prouvée : la preuve passe', () => proofOf(proved(L1) + proved(L2), [L1, L2]).state, 'ok'],
    ['une ligne manquante l’emporte sur une ligne [toi]', () => proofOf(toi(L1), [L1, L2]).state, 'missing'],
    ['une rubrique d’une ligne qui n’est pas dans la note : ignorée', () => proofOf(proved(L1) + proved('Autre. → invariant'), [L1]).state, 'ok'],
    ['la ligne se compare à l’espace près', () => proofOf(proved(`  Lire   un autre fichier. → invariant `), [L1]).state, 'ok'],
    ['deux rubriques pour la même ligne, une [toi] : pas prouvée', () => proofOf(proved(L1) + toi(L1), [L1]).state, 'blocked'],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toBe(expected);
  });
});

describe('toiCount : les rubriques [toi] d’un fichier de retour', () => {
  it('« Aligné. » : aucune', () => {
    expect(toiCount('Aligné.\n')).toBe(0);
    expect(toiCount('')).toBe(0);
  });

  it('deux [toi] et une [agent] : deux', () => {
    expect(toiCount('## [toi] a\nx\n## [agent] b\ny\n## [toi] c\nz\n')).toBe(2);
  });

  it('[toi] ailleurs qu’en titre : pas compté', () => {
    expect(toiCount('Voir [toi]\n### [toi] a\n## a [toi]\n')).toBe(0);
  });
});

describe('proofPasses : la porte de la preuve des modules', () => {
  const proved = (l: string) => `## [prouvé] ${l}\n\nMutant.\n`;
  const toi = (l: string) => `## [toi] ${l}\n\nRaison.\n`;

  it('tout prouvé, ou rien à prouver : vrai, Express+ ou non', () => {
    for (const plus of [false, true]) {
      expect(proofPasses(proved(L1) + proved(L2), [L1, L2], plus)).toBe(true);
      expect(proofPasses('Rien à prouver.\n', [], plus)).toBe(true);
      expect(proofPasses(null, [], plus)).toBe(true);
    }
  });

  it('une rubrique [toi] : vrai en Express+, faux en express ou au rythme par défaut', () => {
    expect(proofPasses(proved(L1) + toi(L2), [L1, L2], true)).toBe(true);
    expect(proofPasses(proved(L1) + toi(L2), [L1, L2], false)).toBe(false);
  });

  it('une ligne sans rubrique, ou pas de preuve.md, Express+ : faux', () => {
    expect(proofPasses(toi(L1), [L1, L2], true)).toBe(false);
    expect(proofPasses(null, [L1], true)).toBe(false);
  });

  it('une étiquette inconnue, ou sans étiquette, Express+ : faux', () => {
    expect(proofPasses(`## [vert] ${L1}\nx\n`, [L1], true)).toBe(false);
    expect(proofPasses(`## ${L1}\nx\n`, [L1], true)).toBe(false);
    expect(proofPasses(`## [] ${L1}\nx\n`, [L1], true)).toBe(false);
  });

  it('deux rubriques pour la même ligne : toutes doivent avoir une étiquette connue', () => {
    expect(proofPasses(proved(L1) + toi(L1), [L1], true)).toBe(true);
    expect(proofPasses(proved(L1) + `## [vert] ${L1}\nx\n`, [L1], true)).toBe(false);
  });

  it('[proved] en anglais, la ligne à l\'espace près, la rubrique d\'une autre ligne ignorée', () => {
    expect(proofPasses(`## [proved] ${L1}\nm\n` + toi('Autre. → invariant'), [`  Lire   un autre fichier. → invariant `], true)).toBe(true);
  });
});

describe('proofOf et proofPasses : la ligne retrouvée sous sa décision, la porte et les tests créés', () => {
  const DECIDED = `${L1}\n  Décision : accepté non prouvé, décidé seul (Express+).`;
  const proved = (l: string) => `## [prouvé] ${l}\n\nMutant.\n`;
  const green = (...files: string[]) => `## [toi] ${L1}\n\nRaison.\n${files.join('\n')}\n`;

  it('une décision écrite sous la ligne : la rubrique est retrouvée, la preuve ok', () => {
    expect(proofOf(proved(L1), [DECIDED]).state).toBe('ok');
    expect(proofPasses(proved(L1), [DECIDED], false)).toBe(true);
    // et l'inverse : le titre de la rubrique porte la décision
    expect(proofOf(proved(`${L1} Décision : x`), [L1]).state).toBe('ok');
  });

  it('Express+, [toi] « vert : » sur un test créé par la branche : passe', () => {
    expect(proofPasses(green('vert : a/tests/invariants/x.test.ts'), [L1], true, ['a/tests/invariants/x.test.ts'])).toBe(true);
  });

  it('Express+, [toi] « vert : » sur un autre fichier, ou created absent : ne passe pas', () => {
    expect(proofPasses(green('vert : a/tests/invariants/x.test.ts'), [L1], true, ['b/tests/invariants/y.test.ts'])).toBe(false);
    expect(proofPasses(green('vert : a/tests/invariants/x.test.ts'), [L1], true)).toBe(false);
  });

  it('Express+, [toi] sans ligne « vert : » : passe, comme avant', () => {
    expect(proofPasses(green(), [L1], true)).toBe(true);
    expect(proofPasses(green(), [L1], true, [])).toBe(true);
  });

  it('hors Express+ : created ne change rien', () => {
    const md = green('vert : a/tests/invariants/x.test.ts');
    for (const created of [undefined, [], ['a/tests/invariants/x.test.ts']]) expect(proofPasses(md, [L1], false, created)).toBe(false);
    expect(proofPasses(proved(L1), [L1], false, [])).toBe(true);
  });

  it('plusieurs lignes « vert : », un fichier d’avant parmi des créés : ne passe pas', () => {
    const md = green('vert : a.test.ts', 'vert : b.test.ts');
    expect(proofPasses(md, [L1], true, ['a.test.ts', 'b.test.ts'])).toBe(true);
    expect(proofPasses(md, [L1], true, ['a.test.ts'])).toBe(false);
  });

  it('`green:` en anglais, le chemin entre accents graves', () => {
    expect(proofPasses(green('green: `a.test.ts`'), [L1], true, ['a.test.ts'])).toBe(true);
    expect(proofPasses(green('green: `a.test.ts`'), [L1], true, [])).toBe(false);
    expect(proofPasses(green('vert : `a.test.ts`'), [L1], true, ['a.test.ts'])).toBe(true);
  });

  it('une rubrique [prouvé] qui cite « vert : » : created ne la regarde pas', () => {
    expect(proofPasses(`## [prouvé] ${L1}\n\nMutant.\nvert : a.test.ts\n`, [L1], true, [])).toBe(true);
  });

  it('une rubrique [toi] d’une autre ligne que celles de la note : ignorée', () => {
    const md = proved(L1) + `## [toi] Autre. → invariant\n\nR.\nvert : a.test.ts\n`;
    expect(proofPasses(md, [L1], true, [])).toBe(true);
  });

  it('une rubrique [toi] sous la décision, le test d’avant la branche : ne passe pas', () => {
    const md = green('vert : a.test.ts');
    expect(proofPasses(md, [DECIDED], true, [])).toBe(false);
    expect(proofPasses(md, [DECIDED], true, ['a.test.ts'])).toBe(true);
  });
});

describe('returnTags : les points [toi] et [agent] d’un fichier de retour', () => {
  const NONE = { toi: 0, agent: 0 };

  it('align.md, deux ## [toi] et un ## [agent] : 2 et 1', () => {
    expect(returnTags('align.md', '## [toi] a\nx\n## [agent] b\ny\n## [toi] c\nz\n')).toEqual({ toi: 2, agent: 1 });
  });

  it('« Aligné. » seul : 0 et 0', () => {
    expect(returnTags('align.md', 'Aligné.\n')).toEqual(NONE);
  });

  it('ponytail.md, des remarques en liste : comptées, l’adresse avant l’étiquette comprise', () => {
    const md = '- [agent] a\n* [toi] b\n1. [agent] c\n- src/x.ts:L12 [agent] — delete: d — e\n- src/y.ts:L3 [toi] — note: f\n\nnet: -4 lines possible.\n';
    expect(returnTags('ponytail.md', md)).toEqual({ toi: 2, agent: 3 });
    expect(returnTags('ponytail.md', 'Déjà sobre. On livre.\n')).toEqual(NONE);
  });

  it('preuve.md et review.md : leurs titres ##, un [prouvé] n’est ni l’un ni l’autre', () => {
    expect(returnTags('preuve.md', '## [prouvé] a\nx\n## [toi] b\ny\n')).toEqual({ toi: 1, agent: 0 });
    expect(returnTags('review.md', '## [agent] a\nx\n')).toEqual({ toi: 0, agent: 1 });
  });

  it('une étiquette ailleurs qu’en début de point : pas comptée', () => {
    expect(returnTags('align.md', 'Voir [toi]\n### [toi] a\n## a [toi]\n- a [agent]\n')).toEqual(NONE);
  });

  it('checks.json, un ok [agent] et une erreur [toi] : toi 1, agent 0', () => {
    const items = [
      { name: 'a', ok: true, level: 'ok', detail: '[agent] Tout passe.' },
      { name: 'b', ok: false, level: 'error', detail: '[toi] Un test échoue.' },
      { name: 'c', ok: true, level: 'warning', detail: '[agent] Un avertissement.' },
    ];
    expect(returnTags('checks.json', JSON.stringify({ items, time: 1 }))).toEqual({ toi: 1, agent: 0 });
  });

  it('checks.json, une erreur [agent], ou sans level (ok faux) : comptée', () => {
    const items = [{ name: 'a', ok: false, level: 'error', detail: '[agent] x' }, { name: 'b', ok: false, detail: '[agent] y' }];
    expect(returnTags('checks.json', JSON.stringify({ items }))).toEqual({ toi: 0, agent: 2 });
  });

  it('checks.json illisible, sans items, ou un nom inconnu : 0 et 0', () => {
    expect(returnTags('checks.json', 'pas du json')).toEqual(NONE);
    expect(returnTags('checks.json', '{"items":3}')).toEqual(NONE);
    expect(returnTags('checks.json', JSON.stringify({ items: [null, { name: 'a', level: 'error' }] }))).toEqual(NONE);
    expect(returnTags('inconnu.md', '## [toi] a\n')).toEqual(NONE);
  });

  it('ci.md : la première ligne [agent] ✓ : 0 et 0 ; deux ## [agent] : 2', () => {
    expect(returnTags('ci.md', '[agent] ✓ 3/3 checks\n')).toEqual(NONE);
    expect(returnTags('ci.md', '[agent] ✗ 1/3 checks\n\n## [agent] a\ncause\n\n## [agent] b\ncause\n')).toEqual({ toi: 0, agent: 2 });
  });

  it('ci.md : les listes ne comptent pas, seulement les ##', () => {
    expect(returnTags('ci.md', '✗ 1/2\n- [toi] a\n## [toi] b\n')).toEqual({ toi: 1, agent: 0 });
  });
});

describe('stayedGreen : un test resté vert dans un fichier que la branche crée', () => {
  const LINE = 'Lire un autre fichier. → invariant';
  const FILE = 'src/core/tests/invariants/hello.test.ts';
  const green = (label: string, line = LINE, file = FILE) => `## [${label}] ${line}\n\nLe test reste vert sur le mutant.\nvert : ${file}\n`;

  it('un [toi] avec « vert : » sur un fichier créé : sa ligne', () => {
    expect(stayedGreen(green('toi'), [FILE])).toEqual([LINE]);
  });

  it('le même sur un fichier d’avant la branche : rien', () => {
    expect(stayedGreen(green('toi'), ['src/autre.test.ts'])).toEqual([]);
    expect(stayedGreen(green('toi'), [])).toEqual([]);
  });

  it.each<[string, () => unknown, unknown]>([
    ['un [toi] sans ligne « vert : » (pas de test, aucun mutant) : rien', () => stayedGreen(`## [toi] ${LINE}\n\nAucun mutant ne compte.\n`, [FILE]), []],
    ['« green: » en anglais : reconnu', () => stayedGreen(green('toi').replace('vert :', 'green:'), [FILE]), [LINE]],
    ['un [prouvé] avec cette ligne : rien (seule une rubrique [toi] compte)', () => stayedGreen(green('prouvé'), [FILE]), []],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toEqual(expected);
  });

  it('le fichier entre accents graves, plusieurs lignes dont une seule verte', () => {
    const md = `## [toi] A → invariant\n\nvert : \`${FILE}\`\n\n## [toi] B → invariant\n\nvert : src/ancien.test.ts\n`;
    expect(stayedGreen(md, [FILE])).toEqual(['A → invariant']);
  });

  it('« vert : » au milieu d’une phrase : pas la ligne fixe', () => {
    expect(stayedGreen(`## [toi] ${LINE}\n\nIl est vert : ${FILE}\n`, [FILE])).toEqual([]);
  });
});

describe('ciState : l’état de la première ligne de ci.md', () => {
  it('✓ ok, ✗ ko, ⏳ pending, après l’étiquette', () => {
    expect(ciState('[agent] ✓ 3/3 checks\n')).toBe('ok');
    expect(ciState('[agent] ✗ 1/3 checks\n\n## [agent] a\n')).toBe('ko');
    expect(ciState('[agent] ⏳ 2 en cours\n')).toBe('pending');
    expect(ciState('✓ 1/1\n')).toBe('ok');
  });

  it('une autre première ligne, ou vide : null', () => {
    expect(ciState('')).toBeNull();
    expect(ciState('Tout va bien\n')).toBeNull();
    expect(ciState('\n[agent] voir plus bas ✓\n')).toBeNull();
  });
});
