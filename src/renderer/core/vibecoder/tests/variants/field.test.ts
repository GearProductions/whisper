import { describe, expect, it } from 'vitest';
import { SKILLS, withQuote, withSkill } from 'core/vibecoder';

describe('withSkill', () => {
  it('la commande en tête, le texte déjà tapé à la suite', () => {
    expect([withSkill('', 'note'), withSkill('  un export PDF', 'note')]).toEqual(['/vibecoder:note ', '/vibecoder:note un export PDF']);
  });

  it('une autre commande du parcours déjà en tête est remplacée', () => {
    expect(withSkill('/vibecoder:note un export', 'coder')).toBe('/vibecoder:coder un export');
    expect(withSkill('/compact', 'revue')).toBe('/vibecoder:revue /compact');
  });

  it('les six commandes du parcours', () => {
    expect(SKILLS).toEqual(['note', 'conception', 'forme', 'invariants', 'coder', 'revue', 'audit', 'livrer']);
  });
});

describe('withQuote', () => {
  const say = (q: string) => `« ${q} » : `;

  it('champ vide : la citation, sur une ligne ; champ rempli : à la ligne', () => {
    expect(withQuote('', ' une\n  ligne ', say)).toBe('« une ligne » : ');
    expect(withQuote('déjà là  ', 'x', say)).toBe('déjà là\n« x » : ');
  });

  it('plus de 300 caractères : coupée, « … » compris', () => {
    expect(withQuote('', 'x'.repeat(400), (q) => q)).toBe(`${'x'.repeat(299)}…`);
  });
});
