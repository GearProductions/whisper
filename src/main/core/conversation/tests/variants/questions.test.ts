import { describe, expect, it } from 'vitest';
import { permissionView, questionsOf, toolSummary } from 'core/conversation';

const ask = (tool: string, input: unknown, waiting = 0) => permissionView('alpha', { key: 4, tool, input, always: [], waiting });

describe('questionsOf', () => {
  it('les questions telles qu’écrites, les champs absents vides', () => {
    expect(questionsOf({ questions: [
      { question: 'Où ?', header: 'Lieu', multiSelect: false, options: [{ label: 'Ici', description: 'Tout près' }, { label: 'Là', preview: '<p>' }] },
      { question: 'Quoi ?', multiSelect: true },
    ] })).toEqual([
      { question: 'Où ?', header: 'Lieu', multiSelect: false, options: [{ label: 'Ici', description: 'Tout près' }, { label: 'Là', description: '', preview: '<p>' }] },
      { question: 'Quoi ?', header: '', multiSelect: true, options: [] },
    ]);
  });
  it('illisibles : undefined', () => {
    for (const input of [null, {}, { questions: [] }, { questions: 'x' }, { questions: [null] }, { questions: [{ header: 'x' }] }]) expect(questionsOf(input)).toBeUndefined();
  });
});

describe('permissionView', () => {
  it('une autorisation : son texte, sans formulaire', () => {
    const p = ask('Bash', { command: 'npm test' }, 2);
    expect(p).toMatchObject({ key: 4, title: 'alpha demande l\'autorisation (2 autres en attente)', text: expect.stringContaining('npm test') });
    expect(p).not.toHaveProperty('questions');
    expect(p).not.toHaveProperty('plan');
  });
  it('des questions : le formulaire ; illisibles : la demande en texte', () => {
    expect(ask('AskUserQuestion', { questions: [{ question: 'Où ?', options: [] }] })).toMatchObject({ title: 'alpha vous pose une question', questions: [{ question: 'Où ?' }] });
    expect(ask('AskUserQuestion', { questions: [] })).toMatchObject({ title: 'alpha demande l\'autorisation' });
  });
  it('un plan : son texte Markdown', () => {
    expect(ask('ExitPlanMode', { plan: '# Plan' }, 1)).toMatchObject({ title: 'alpha propose un plan (1 autre en attente)', plan: '# Plan' });
  });
});

describe('toolSummary : une ligne en clair pour le fil', () => {
  it.each([
    ['Skill', { skill: 'vibecoder:panneau' }, 'Suivre le skill : vibecoder:panneau'],
    ['Agent', { description: 'Relire', prompt: 'long' }, 'Lancer un sous-agent : Relire'],
    ['mcp__vibecoder__process', { name: 'web', op: 'restart' }, 'Agir sur un processus : web, restart'],
    ['mcp__vibecoder__screen', {}, 'Regarder la fenêtre'],
    ['Edit', { file_path: '/p/src/a.ts' }, 'Modifier le fichier : src/a.ts'],
  ])('%s', (tool, input, line) => expect(toolSummary('/p', tool, input)).toBe(line));
});
