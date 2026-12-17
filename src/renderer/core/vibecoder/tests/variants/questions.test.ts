import { describe, expect, it } from 'vitest';
import { answersOf, answerText, optionLabel, optionParts, plusAnswers } from 'core/vibecoder';

const q = { n: 1, text: 'Quelle taille par défaut ?', options: ['1280 × 820', '1440 × 900'] };

describe('answerText', () => {
  it('une réponse proposée : son texte', () => {
    expect(answerText(q, { choice: 1, free: '' }, 'fr')).toBe('1440 × 900');
  });

  it('réponse proposée et précision : jointes par « — », sur une ligne', () => {
    expect(answerText(q, { choice: 0, free: ' redimensionnable\n  et retenue ' }, 'fr')).toBe('1280 × 820 — redimensionnable et retenue');
  });

  it('Conseille-moi, Je te laisse trancher : dans la langue de l\'écran', () => {
    expect(answerText(q, { choice: 'advise', free: '' }, 'fr')).toBe('Conseille-moi : que recommandes-tu, et pourquoi ?');
    expect(answerText(q, { choice: 'decide', free: '' }, 'en')).toBe('Your call.');
    expect(answerText(q, { choice: 'decide', free: 'mais pas plus de 1440' }, 'fr')).toBe('Je te laisse trancher. — mais pas plus de 1440');
  });

  it('précision seule : elle', () => {
    expect(answerText(q, { choice: null, free: 'plein écran' }, 'fr')).toBe('plein écran');
  });

  it('rien, ou un rang hors des réponses : vide (le principal écrit « (pas de réponse) »)', () => {
    expect(answerText(q, undefined, 'fr')).toBe('');
    expect(answerText(q, { choice: null, free: '  ' }, 'fr')).toBe('');
    expect(answerText(q, { choice: 7, free: '' }, 'fr')).toBe('');
  });
});

describe('answersOf', () => {
  it('une réponse par question, dans leur ordre, par texte de question', () => {
    const q2 = { n: 2, text: 'constructor', options: [] };
    expect(answersOf([q, q2], { [q.text]: { choice: 0, free: '' } }, 'fr')).toEqual(['1280 × 820', '']);
  });
});

describe('optionParts', () => {
  const line = '**Accepter** — *« Ce que ça fait », puce 2* : « ajouter X »';

  it('trois parties : le choix, l\'où, le texte cité', () => {
    expect(optionParts(line)).toEqual({ choice: 'Accepter', where: '« Ce que ça fait », puce 2', quote: '« ajouter X »' });
  });

  it('séparateur « · », « : », ou aucun, blancs en trop', () => {
    const want = { choice: 'Refuser', where: 'Rubrique, puce 1', quote: '« x »' };
    expect(optionParts('**Refuser** · *Rubrique, puce 1* · « x »')).toEqual(want);
    expect(optionParts('**Refuser**: *Rubrique, puce 1*: « x »')).toEqual(want);
    expect(optionParts('**Refuser** *Rubrique, puce 1* « x »')).toEqual(want);
    expect(optionParts('  **Refuser**   —   *Rubrique, puce 1*   «\u00a0x »  ')).toEqual({ ...want, quote: '«\u00a0x »' });
  });

  it('une citation avec du code, du gras, une * : gardée telle quelle', () => {
    expect(optionParts('**Accepter** — *R, puce 1* : « appeler `f(*args)` et **vite** »')?.quote).toBe('« appeler `f(*args)` et **vite** »');
    expect(optionParts('**Accepter** *R* a * b')?.quote).toBe('a * b');
  });

  it('pas de gras en tête, pas d\'italique ensuite, rien après : null', () => {
    expect(optionParts('Accepter — *R, puce 1* : « x »')).toBeNull();
    expect(optionParts('un **Accepter** — *R* : « x »')).toBeNull();
    expect(optionParts('**Accepter** — R, puce 1 : « x »')).toBeNull();
    expect(optionParts('**Accepter** — *R, puce 1*')).toBeNull();
    expect(optionParts('**Accepter** — *R, puce 1* :  ')).toBeNull();
    expect(optionParts('1280 × 820')).toBeNull();
    expect(optionParts('')).toBeNull();
  });

  it('parties vides, ***, deux séparateurs : null', () => {
    expect(optionParts('**** — *R* : « x »')).toBeNull();
    expect(optionParts('** ** — *R* : « x »')).toBeNull();
    expect(optionParts('**A** — ** : « x »')).toBeNull();
    expect(optionParts('**A** — * * : « x »')).toBeNull();
    expect(optionParts('***A*** — *R* : « x »')).toBeNull();
    expect(optionParts('**A** — : *R* : « x »')).toBeNull();
    expect(optionParts('**A** — *R* : — « x »')).toBeNull();
  });

  it('pas de HTML rendu : le texte reste du texte', () => {
    expect(optionParts('**A** — *<b>R</b>* : <i>x</i>')).toEqual({ choice: 'A', where: '<b>R</b>', quote: '<i>x</i>' });
  });

  it('Express+ : la marque « (recommandé…) » après le choix est rendue avec le choix', () => {
    expect(optionParts('**Accepter** (recommandé: r) — *où* : « t »')).toEqual({ choice: 'Accepter (recommandé: r)', where: 'où', quote: '« t »' });
    expect(optionParts('**Accept** (recommended: r) — *where* : « t »')).toEqual({ choice: 'Accept (recommended: r)', where: 'where', quote: '« t »' });
  });

  it('marque sans raison, sans séparateur, ou avec une parenthèse dedans', () => {
    expect(optionParts('**Accepter** (recommandé) · *où* · « t »')).toEqual({ choice: 'Accepter (recommandé)', where: 'où', quote: '« t »' });
    expect(optionParts('**Accepter**(recommandé: r) *où* « t »')?.choice).toBe('Accepter (recommandé: r)');
    expect(optionParts('**Accepter** (recommandé: voir (a) et (b)) — *où* : « t »')?.choice).toBe('Accepter (recommandé: voir (a) et (b))');
  });

  it('sans marque : comme avant ; une autre parenthèse ou une marque dans la citation : pas une marque', () => {
    expect(optionParts('**Accepter** — *où* : « t »')?.choice).toBe('Accepter');
    expect(optionParts('**Accepter** (voir plus bas) — *où* : « t »')).toBeNull();
    expect(optionParts('**Accepter** — *où* : « (recommandé: r) »')).toEqual({ choice: 'Accepter', where: 'où', quote: '« (recommandé: r) »' });
    expect(optionParts('**Accepter** — *où* : (recommandé: r) « t »')?.quote).toBe('(recommandé: r) « t »');
  });

  it('une marque non fermée ou sans les autres parties : null', () => {
    expect(optionParts('**Accepter** (recommandé: r — *où* : « t »')).toBeNull();
    expect(optionParts('**Accepter** (recommandé: r) — *où*')).toBeNull();
    expect(optionParts('**Accepter** (recommandé: r) « t »')).toBeNull();
  });
});

describe('optionLabel (le libellé court d\'un bouton)', () => {
  it('le gras en tête, pas recommandée', () => {
    expect(optionLabel('**Dans l\'appli** — on garde la fenêtre')).toEqual({ label: 'Dans l\'appli', recommended: false });
  });

  it('Accepter recommandée (« recommandé » ou « recommended »)', () => {
    expect(optionLabel('**Accepter** (recommandé: r) — *où* : « t »')).toEqual({ label: 'Accepter', recommended: true });
    expect(optionLabel('**Accept** (recommended: r) — *where* : « t »')).toEqual({ label: 'Accept', recommended: true });
    expect(optionLabel('**Accepter** (Recommandé) · *où* · « t »')).toEqual({ label: 'Accepter', recommended: true });
  });

  it('la marque dans le texte cité seulement : pas recommandée', () => {
    expect(optionLabel('**Accepter** — *où* : « (recommandé: r) »')).toEqual({ label: 'Accepter', recommended: false });
    expect(optionLabel('**Accepter** — *où* : « a (recommandé: r) b » puis c')).toEqual({ label: 'Accepter', recommended: false });
    expect(optionLabel('**Accepter** — *où* : « (recommandé: r')).toEqual({ label: 'Accepter', recommended: false });
    expect(optionLabel('**Accepter** — *où* : « t » (recommandé: r)')).toEqual({ label: 'Accepter', recommended: true });
  });

  it('sans gras, ou du gras au milieu : rien', () => {
    expect(optionLabel('1280 × 820')).toBeNull();
    expect(optionLabel('Ici (recommandé: r)')).toBeNull();
    expect(optionLabel('on garde **ça** tel quel')).toBeNull();
    expect(optionLabel('')).toBeNull();
  });

  it('gras vide ou blancs en trop', () => {
    expect(optionLabel('**** — x')).toBeNull();
    expect(optionLabel('** ** x')).toBeNull();
    expect(optionLabel('  **  Refuser ** x')).toEqual({ label: 'Refuser', recommended: false });
  });

  it('le choix d\'un bouton envoie la ligne entière, gras compris (answerText)', () => {
    const line = '**Accepter** (recommandé: r) — *où* : « t »';
    const qq = { n: 1, text: 'Q ?', options: ['**Dans l\'appli** — on garde', line] };
    expect(answerText(qq, { choice: 1, free: '' }, 'fr')).toBe(line);
    expect(answerText(qq, { choice: 0, free: 'oui' }, 'fr')).toBe('**Dans l\'appli** — on garde — oui');
  });
});

describe('plusAnswers (Express+, le passage pendant qu’un questionnaire attend)', () => {
  const rec = { n: 1, text: 'Où ?', options: ['Ici', 'Là (recommandé: r)'], recommended: 1 };
  const open = { n: 2, text: 'Couleur ?', options: ['Bleu', 'Rouge'] };
  it('la recommandée remplit la question vide, marquée ; la question sans recommandée reste vide', () => {
    expect(plusAnswers([rec, open], {}, 'fr')).toEqual(["Là (recommandé: r) — décidé seul par l'agent (Express+)", '']);
    expect(plusAnswers([rec], {}, 'en')).toEqual(['Là (recommandé: r) — decided by the agent alone (Express+)']);
  });
  it('les réponses de l’utilisateur gagnent, telles quelles', () => {
    expect(plusAnswers([rec, open], { 'Couleur ?': { choice: 1, free: 'foncé' } }, 'fr'))
      .toEqual(["Là (recommandé: r) — décidé seul par l'agent (Express+)", 'Rouge — foncé']);
  });
  it('la marque dans la langue des agents (markLang), les réponses de l’utilisateur dans celle de l’écran', () => {
    expect(plusAnswers([rec, open], { 'Couleur ?': { choice: 'decide', free: '' } }, 'fr', 'en'))
      .toEqual(['Là (recommandé: r) — decided by the agent alone (Express+)', 'Je te laisse trancher.']);
  });
  it('rien à remplir seul : null', () => {
    expect(plusAnswers([open], {}, 'fr')).toBeNull();
    expect(plusAnswers([rec], { 'Où ?': { choice: 0, free: '' } }, 'fr')).toBeNull();
    expect(plusAnswers([], {}, 'fr')).toBeNull();
  });
});
