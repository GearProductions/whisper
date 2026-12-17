import { describe, expect, it } from 'vitest';
import { answersOf, answerText, optionLabel, plusAnswers, tipMarkdown } from 'core/vibecoder';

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

describe('optionLabel (le libellé court d\'un bouton)', () => {
  it('le gras en tête, sans ses **', () => {
    expect(optionLabel('**Dans l\'appli** — on garde la fenêtre')).toBe('Dans l\'appli');
  });

  it('seul le libellé : la marque recommandé, le où et le texte cité n\'en font pas partie', () => {
    expect(optionLabel('**Accepter** (recommandé: r) — *où* : « t »')).toBe('Accepter');
    expect(optionLabel('**Accept** (recommended: r) — *where* : « t »')).toBe('Accept');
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
    expect(optionLabel('  **  Refuser ** x')).toBe('Refuser');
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

describe('tipMarkdown : une ligne d\'agent en Markdown aéré pour l\'infobulle', () => {
  it('libellé en gras sur sa ligne, raison recommandée en citation, un paragraphe par « — »', () => {
    expect(tipMarkdown('**Garder** (recommandé: plus simple) — *note, § Forme* : « le texte »'))
      .toBe('**Garder**\n\n> *Recommandé* : plus simple\n\n*note, § Forme* : « le texte »');
  });

  it('sans raison, sans libellé, en anglais : ce qu\'il y a', () => {
    expect(tipMarkdown('**Keep** (recommended) — it works')).toBe('**Keep**\n\n> *Recommended*\n\nit works');
    expect(tipMarkdown('oui `x`')).toBe('oui `x`');
  });

  it('un morceau long : des paragraphes de quelques phrases, coupés aux fins de phrase seulement', () => {
    const s = 'Une première phrase assez longue pour remplir la moitié du paragraphe, avec des mots. ';
    const md = tipMarkdown(`${s}${s}${s}Fin.`);
    const ps = md.split('\n\n');
    expect(ps.length).toBeGreaterThan(1);
    expect(ps.every((p) => /[.]$/.test(p))).toBe(true);
    expect(ps.join(' ')).toBe(`${s}${s}${s}Fin.`.replace(/\s+/g, ' ').trim());
    expect(tipMarkdown('Version 1.2 du fichier a.ts. Ensuite.')).toBe('Version 1.2 du fichier a.ts. Ensuite.');
  });
});
