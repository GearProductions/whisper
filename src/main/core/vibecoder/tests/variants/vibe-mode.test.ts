import { describe, expect, it } from 'vitest';
import { decidingModel, holdsPause, nextVibeMode, selfChecks, selfDecides, selfValidates } from 'core/vibecoder';

describe('decidingModel : le modèle des décisions d\'Express+', () => {
  const o = { actionId: 'note', expressPlus: true, agentModel: 'sonnet', model: 'sonnet', effort: 'medium' };
  const fable = 'claude-fable-5';

  it('Express+, design-check sur sonnet medium : opus, max', () => {
    expect(decidingModel({ ...o, actionId: 'design-check' })).toEqual({ model: 'opus', effort: 'max' });
  });

  it('Express+, note, l\'agent sur sonnet : opus, max', () => {
    expect(decidingModel(o)).toEqual({ model: 'opus', effort: 'max' });
  });

  it('Express+, note, l\'agent sur Fable, étape sur low : Fable, max', () => {
    expect(decidingModel({ ...o, agentModel: fable, model: 'haiku', effort: 'low' })).toEqual({ model: fable, effort: 'max' });
  });

  it('Express+, answers, l\'agent sur Fable : Fable, max', () => {
    expect(decidingModel({ ...o, actionId: 'answers', agentModel: fable })).toEqual({ model: fable, effort: 'max' });
    expect(decidingModel({ ...o, actionId: 'answers', agentModel: 'Fable' })).toEqual({ model: 'Fable', effort: 'max' });
  });

  it('Express+, design-check, l\'agent sur Fable : opus, max', () => {
    expect(decidingModel({ ...o, actionId: 'design-check', agentModel: fable })).toEqual({ model: 'opus', effort: 'max' });
  });

  it('Express+, une autre action (forme) : inchangés', () => {
    expect(decidingModel({ ...o, actionId: 'forme', agentModel: fable })).toEqual({ model: 'sonnet', effort: 'medium' });
  });

  it('hors Express+, note : inchangés', () => {
    expect(decidingModel({ ...o, expressPlus: false })).toEqual({ model: 'sonnet', effort: 'medium' });
    expect(decidingModel({ ...o, expressPlus: false, agentModel: fable })).toEqual({ model: 'sonnet', effort: 'medium' });
  });

  it('jamais Fable quand l\'agent n\'y est pas', () => {
    for (const agentModel of ['', 'opus', 'sonnet', 'haiku'])
      for (const actionId of ['note', 'answers', 'design-check'])
        expect(decidingModel({ ...o, actionId, agentModel }).model).not.toMatch(/fable/i);
  });
});

const rest = { busy: false, live: 0, waiting: 0, questions: 0 };

describe('holdsPause : la pause où se tient le parcours est-elle tenue', () => {
  const o = { at: null, express: false, released: null } as const;

  it('aucune pause : pas tenue', () => {
    expect(holdsPause(o)).toBe(false);
    expect(holdsPause({ ...o, express: true })).toBe(false);
  });

  it('après les invariants ou les modules, rythme par défaut : tenue', () => {
    expect(holdsPause({ ...o, at: 'invariants' })).toBe(true);
    expect(holdsPause({ ...o, at: 'modules' })).toBe(true);
  });

  it('après les invariants ou les modules, en express : pas tenue', () => {
    expect(holdsPause({ ...o, at: 'invariants', express: true })).toBe(false);
    expect(holdsPause({ ...o, at: 'modules', express: true })).toBe(false);
  });

  it('la pause d\'où l\'utilisateur vient de relancer : pas tenue', () => {
    expect(holdsPause({ ...o, at: 'invariants', released: 'invariants' })).toBe(false);
    expect(holdsPause({ ...o, at: 'modules', released: 'modules' })).toBe(false);
  });

  it('relancé après les invariants, arrivé après les modules : tenue', () => {
    expect(holdsPause({ ...o, at: 'modules', released: 'invariants' })).toBe(true);
  });

  it('la note sans son ✓ : tenue, en express aussi', () => {
    expect(holdsPause({ ...o, at: 'note' })).toBe(true);
    expect(holdsPause({ ...o, at: 'note', express: true })).toBe(true);
    expect(holdsPause({ ...o, at: 'note', released: 'note' })).toBe(true);
    expect(holdsPause({ ...o, at: 'note', released: 'invariants' })).toBe(true);
    expect(holdsPause({ ...o, at: 'note', express: true, released: 'modules' })).toBe(true);
  });

  it('un ✓ d\'étape retiré à la main (la Forme, les invariants, les modules) : tenue, en express aussi, relancée ou pas', () => {
    for (const at of ['withdrawn:forme', 'withdrawn:invariants', 'withdrawn:modules'] as const) {
      expect(holdsPause({ ...o, at })).toBe(true);
      expect(holdsPause({ ...o, at, express: true })).toBe(true);
      expect(holdsPause({ ...o, at, released: at })).toBe(true);
      expect(holdsPause({ ...o, at, express: true, released: 'invariants' })).toBe(true);
    }
  });
});

describe('nextVibeMode : le mode Vibe d\'un agent', () => {
  it('stop : on → halted ; halted et off ne bougent pas', () => {
    expect(nextVibeMode('on', 'stop')).toBe('halted');
    expect(nextVibeMode('halted', 'stop')).toBe('halted');
    expect(nextVibeMode('off', 'stop')).toBe('off');
  });

  it('au repos : halted → off, on → off sans question ouverte', () => {
    expect(nextVibeMode('halted', rest)).toBe('off');
    expect(nextVibeMode('halted', { ...rest, questions: 2 })).toBe('off');
    expect(nextVibeMode('on', rest)).toBe('off');
  });

  it('une question qui bloque garde Vibe en cours', () => {
    expect(nextVibeMode('on', { ...rest, questions: 1 })).toBe('on');
  });

  it('pas au repos (un tour, une course vivante, une demande retenue) : inchangé', () => {
    for (const r of [{ busy: true }, { live: 1 }, { waiting: 1 }]) {
      expect(nextVibeMode('on', { ...rest, ...r })).toBe('on');
      expect(nextVibeMode('halted', { ...rest, ...r })).toBe('halted');
    }
  });
});

describe('selfValidates : l\'appli valide-t-elle la note elle-même (Express+)', () => {
  const o = { expressPlus: true, filled: true, note: null, verified: 'clean', questions: 0 } as const;

  it('Express+, rédigée sans ✓, vérification \'clean\', aucune question : vrai', () => {
    expect(selfValidates(o)).toBe(true);
  });

  it('la note qui a perdu son ✓ (\'changed\'), \'clean\' : vrai', () => {
    expect(selfValidates({ ...o, note: 'changed' })).toBe(true);
  });

  it('une question ouverte, recommandée ou non : faux', () => {
    expect(selfValidates({ ...o, questions: 1 })).toBe(false);
    expect(selfValidates({ ...o, questions: 5 })).toBe(false);
  });

  it('vérification \'edited\' (note changée depuis) : faux', () => {
    expect(selfValidates({ ...o, verified: 'edited' })).toBe(false);
  });

  it('jamais vérifiée, ou la dernière a trouvé quelque chose : faux', () => {
    expect(selfValidates({ ...o, verified: null })).toBe(false);
    expect(selfValidates({ ...o, verified: undefined })).toBe(false);
  });

  it('la note déjà validée, pas rédigée, ou sans étape : faux', () => {
    expect(selfValidates({ ...o, note: 'ok' })).toBe(false);
    expect(selfValidates({ ...o, filled: false })).toBe(false);
    expect(selfValidates({ ...o, note: undefined })).toBe(false);
  });

  it('express seul ou rythme par défaut, le reste réuni : faux', () => {
    expect(selfValidates({ ...o, expressPlus: false })).toBe(false);
  });
});

describe('selfChecks : la vérification à lancer seule (Express+)', () => {
  const o = { expressPlus: true, note: 'changed', questions: 0, busy: false, writing: false, design: 'd1', last: null } as const;

  it('Express+, ✓ perdu, rien ne travaille, jamais lancée : vrai', () => {
    expect(selfChecks(o)).toBe(true);
  });

  it('déjà lancée pour cette conception : faux ; pour une autre : vrai', () => {
    expect(selfChecks({ ...o, last: 'd1' })).toBe(false);
    expect(selfChecks({ ...o, last: 'd0' })).toBe(true);
  });

  it('la conversation travaille : faux', () => {
    expect(selfChecks({ ...o, busy: true })).toBe(false);
  });

  it('une course note, answers ou design-check, ou chain à lancer (writing) : faux', () => {
    expect(selfChecks({ ...o, writing: true })).toBe(false);
  });

  it('une question ouverte : faux', () => {
    expect(selfChecks({ ...o, questions: 1 })).toBe(false);
  });

  it('la note jamais validée, validée, ou sans étape : faux', () => {
    expect(selfChecks({ ...o, note: null })).toBe(false);
    expect(selfChecks({ ...o, note: 'ok' })).toBe(false);
    expect(selfChecks({ ...o, note: undefined })).toBe(false);
  });

  it('hors d\'Express+ : faux', () => {
    expect(selfChecks({ ...o, expressPlus: false })).toBe(false);
  });
});

describe('selfDecides : la question recommandée d\'après la validation, tranchée seule (Express+)', () => {
  const o = { expressPlus: true, note: 'ok', recommended: true, busy: false, writing: false } as const;

  it('Express+, note validée, une recommandée, rien ne travaille : vrai ; le ✓ perdu depuis (\'changed\') : vrai', () => {
    expect(selfDecides(o)).toBe(true);
    expect(selfDecides({ ...o, note: 'changed' })).toBe(true);
  });

  it('la note jamais validée, ou sans étape : faux (la fin des courses décide)', () => {
    expect(selfDecides({ ...o, note: null })).toBe(false);
    expect(selfDecides({ ...o, note: undefined })).toBe(false);
  });

  it('aucune question recommandée : faux', () => {
    expect(selfDecides({ ...o, recommended: false })).toBe(false);
  });

  it('la conversation travaille, ou une course note, answers ou design-check : faux', () => {
    expect(selfDecides({ ...o, busy: true })).toBe(false);
    expect(selfDecides({ ...o, writing: true })).toBe(false);
  });

  it('hors d\'Express+ : faux', () => {
    expect(selfDecides({ ...o, expressPlus: false })).toBe(false);
  });
});
