// Variants de open-pr : la PR sans modèle (note 0.16.0-ci-pr-sans-modele).
import { describe, expect, it } from 'vitest';
import { prBlocker, prBody, prTitle, simpleHistory, type PrFacts } from 'core/vibecoder/open-pr';

const ok: PrFacts = { branch: 'feat/x', base: 'master', fixups: 0, simple: false, dirty: false };

const note = [
  '# 0.16.0 — Un essai',
  '',
  'Branche `feat/x`.',
  '',
  '## Ce que ça fait',
  '',
  '- Une ligne, vue dans #99.',
  '- Une autre.',
  '',
  '## Ce que ça ne doit pas faire',
  '',
  '- Casser le titre → variant suffit',
  '- Fuir un secret → invariant',
  '  - une sous-ligne',
  '- Écrire sur le disque → invariant (déjà tenu)',
  '',
  '## Forme',
  '',
  'Une phrase de présentation.',
  '',
  '```',
  'a.ts  premier',
  '    ne connaît pas : b',
  '',
  'b.ts  second',
  '```',
  '',
  'Issues : #12, #14',
  '',
].join('\n');

describe('prTitle', () => {
  it('change « <version> — » en « <version> : »', () => {
    expect(prTitle('# 0.16.0 — Un essai\n\ncorps')).toBe('0.16.0 : Un essai');
  });
  it('sans version : tel quel ; sans titre : vide', () => {
    expect(prTitle('# Un essai — deux\n')).toBe('Un essai — deux');
    expect(prTitle('pas de titre\n## Ce que ça fait\n- x')).toBe('');
  });
});

describe('prBody', () => {
  it('les trois rubriques dans cet ordre, au caractère près, puis les Closes', () => {
    expect(prBody(note)).toBe([
      '## Ce que ça fait',
      '',
      '- Une ligne, vue dans #99.',
      '- Une autre.',
      '',
      '## Forme',
      '',
      '```',
      'a.ts  premier',
      '    ne connaît pas : b',
      '',
      'b.ts  second',
      '```',
      '',
      '## Ce que ça ne doit pas faire',
      '',
      '- Fuir un secret → invariant',
      '- Écrire sur le disque → invariant (déjà tenu)',
      '',
      'Closes #12',
      'Closes #14',
    ].join('\n'));
  });

  it('« Issues : #12, #14 » : deux Closes ; un #n ailleurs : aucun', () => {
    expect(prBody(note).match(/^Closes #\d+$/gm)).toEqual(['Closes #12', 'Closes #14']);
    expect(prBody('# T\n\n## Ce que ça fait\n\n- voir #99\n')).not.toContain('Closes');
  });

  it('sans bloc de code, la Forme entière ; une rubrique vide est omise', () => {
    const body = prBody('# T\n\n## Ce que ça fait\n\n- x\n\n## Forme\n\n### a.ts\n\nexpose f\n');
    expect(body).toBe('## Ce que ça fait\n\n- x\n\n## Forme\n\n### a.ts\n\nexpose f');
    expect(prBody('# T\n')).toBe('');
  });

  it('ne porte ni chemin ni lien de la note', () => {
    const body = prBody(`${note}\ndocs/tickets/feat/x.md\n`);
    expect(body).not.toMatch(/docs\/tickets|\.md|https?:/);
  });
});

describe('prBlocker', () => {
  it('rien ne gêne : null', () => expect(prBlocker(ok)).toBeNull());
  it('sur la base, ou base inconnue : refusée', () => {
    expect(prBlocker({ ...ok, branch: 'master' })).toMatch(/base/);
    expect(prBlocker({ ...ok, base: null })).toMatch(/base/);
  });
  it('fixups hors historique simple : refusée ; en historique simple : ouverte', () => {
    expect(prBlocker({ ...ok, fixups: 2 })).toMatch(/fixup/i);
    expect(prBlocker({ ...ok, fixups: 2, simple: true })).toBeNull();
  });
  it('fichiers suivis modifiés : refusée', () => {
    expect(prBlocker({ ...ok, dirty: true })).toMatch(/modified|uncommitted/);
  });
  it('une seule ligne', () => {
    expect(prBlocker({ ...ok, branch: 'master', fixups: 1, dirty: true })).not.toContain('\n');
  });
});

describe('simpleHistory', () => {
  it('les mots en français ou en anglais', () => {
    expect(simpleHistory('- Historique simple : un seul commit')).toBe(true);
    expect(simpleHistory('Keep a SIMPLE HISTORY.')).toBe(true);
  });
  it('absents : non', () => {
    expect(simpleHistory('# AGENTS.md\nRien ici.')).toBe(false);
    expect(simpleHistory('')).toBe(false);
  });
});
