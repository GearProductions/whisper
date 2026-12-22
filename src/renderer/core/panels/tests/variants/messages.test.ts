import { describe, expect, it } from 'vitest';
import { openTarget, parsePanelMessage, PROPOSE_MAX, withProposal } from 'core/panels';
import type { VibeArtifact, VibePanel } from 'technicals/bridge';

const parse = (m: object) => parsePanelMessage({ vibe: 1, ...m });

describe('parsePanelMessage', () => {
  it('chaque message, réduit à ses champs', () => {
    expect(parse({ type: 'read', id: 3, source: 'plan.md', extra: 1 })).toEqual({ type: 'read', id: 3, source: 'plan.md' });
    expect(parse({ type: 'save', id: 4, text: '{}' })).toEqual({ type: 'save', id: 4, text: '{}' });
    expect(parse({ type: 'propose', text: 'fais ça' })).toEqual({ type: 'propose', text: 'fais ça' });
    expect(parse({ type: 'open', name: 'plan.md' })).toEqual({ type: 'open', name: 'plan.md' });
    expect(parse({ type: 'error', message: 'x' })).toEqual({ type: 'error', message: 'x' });
    expect(parse({ type: 'ready' })).toEqual({ type: 'ready' });
  });

  it('tout le reste : null', () => {
    for (const m of [null, 'read', 1, [], {}, { type: 'ready' }, { vibe: 2, type: 'ready' }]) expect(parsePanelMessage(m)).toBeNull();
    for (const m of [{ type: 'send', text: 'x' }, { type: 'read', id: 1 }, { type: 'read', source: 'x'.repeat(301) }, { type: 'save', text: {} },
      { type: 'propose', text: '  ' }, { type: 'propose', text: 1 }, { type: 'open' }, { type: 'error', message: null }]) expect(parse(m)).toBeNull();
  });

  it('un texte proposé, une erreur : coupés', () => {
    expect(parse({ type: 'propose', text: 'x'.repeat(PROPOSE_MAX + 5) })).toEqual({ type: 'propose', text: 'x'.repeat(PROPOSE_MAX) });
    expect((parse({ type: 'error', message: 'x'.repeat(9999) }) as { message: string }).message).toHaveLength(2000);
  });
});

describe('openTarget', () => {
  const panels = [{ name: 'tests', title: 'Les tests', url: '' }] as VibePanel[];
  const artifacts = [{ id: 'a0', name: 'plans/plan.md' }] as VibeArtifact[];
  const open = (name: string) => openTarget(name, panels, artifacts);

  it('un bloc, un panneau (par son nom ou panel:<nom>), un artefact ; inconnu : null', () => {
    expect(open('note')).toEqual({ block: 'note' });
    expect([open('tests'), open('panel:tests')]).toEqual([{ block: 'panel:tests' }, { block: 'panel:tests' }]);
    expect(open('plans/plan.md')).toEqual({ block: 'artifacts', artifact: 'plans/plan.md' });
    expect([open('panel:autre'), open('/etc/passwd')]).toEqual([null, null]);
  });
});

it('withProposal : à la suite du champ', () => {
  expect([withProposal(' ', 'a'), withProposal('déjà là \n', 'a')]).toEqual(['a', 'déjà là\na']);
});
