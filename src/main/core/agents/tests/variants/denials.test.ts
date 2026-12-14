import { describe, expect, it } from 'vitest';
import { denialOf } from 'core/agents';

const err = { tool_use_id: 'tu1', is_error: true };
const use = (name: string, input: unknown = {}) => ({ name, input });

describe('denialOf', () => {
  it.each([
    ['mode qui ne demande jamais', "Permission to use Bash has been denied because Claude Code is running in don't ask mode.", use('Bash', { command: 'rm x' }), { tool: 'Bash', target: 'rm x' }],
    ['règle qui refuse une commande', 'Permission to use Bash with command x has been denied.', use('Bash', { command: 'x' }), { tool: 'Bash', target: 'x' }],
    ['règle de chemin sur Read', '<tool_use_error>File is in a directory that is denied by your permission settings.</tool_use_error>', use('Read', { file_path: '/etc/passwd' }), { tool: 'Read', target: '/etc/passwd' }],
    ['crochet PreToolUse (Write)', 'PreToolUse:Write hook error: hors du projet', use('Write', { file_path: '/x' }), { tool: 'Write', target: '/x' }],
    ['crochet PreToolUse (Glob)', 'PreToolUse:Glob hook error: hors du projet', use('Glob', { pattern: '*' }), { tool: 'Glob', target: '*' }],
  ])('%s : refus', (_, text, toolUse, expected) => {
    expect(denialOf(err, text, toolUse)).toEqual({ toolUseId: 'tu1', ...expected });
  });

  it('une erreur qui n’est pas un refus, un résultat sans is_error : null', () => {
    expect(denialOf(err, '<tool_use_error>Blocked: standalone sleep 25</tool_use_error>', use('Bash'))).toBeNull();
    expect(denialOf(err, 'Exit code 1\nnpm ERR!', use('Bash'))).toBeNull();
    expect(denialOf({ tool_use_id: 'tu1' }, 'Permission to use Bash has been denied.', use('Bash'))).toBeNull();
    expect(denialOf({ tool_use_id: 'tu1', is_error: false }, 'Permission to use Bash has been denied.', use('Bash'))).toBeNull();
  });

  it('le texte cité plus loin, pas en tête : null', () => {
    expect(denialOf(err, 'Exit 1: Permission to use Bash has been denied.', use('Bash'))).toBeNull();
    expect(denialOf(err, ' Permission to use Bash has been denied.', use('Bash'))).toBeNull();
    expect(denialOf(err, 'oops\nPreToolUse:Write hook error: x', use('Write'))).toBeNull();
  });

  it('texte vide, crochet sans ": " : null', () => {
    expect(denialOf(err, '', use('Bash'))).toBeNull();
    expect(denialOf(err, 'PreToolUse:Write hook error:', use('Write'))).toBeNull();
  });

  it('tool_use absent : outil « ? », cible vide', () => {
    expect(denialOf(err, 'Permission to use Bash has been denied.', undefined)).toEqual({ toolUseId: 'tu1', tool: '?', target: '' });
  });

  it('la cible : une seule ligne, courte', () => {
    const d = denialOf(err, 'Permission to use Bash has been denied.', use('Bash', { command: `a\n${'b'.repeat(500)}` }));
    expect(d?.target).toBe('a');
    expect(denialOf(err, 'Permission to use Bash has been denied.', use('Bash', { command: 'c'.repeat(500) }))?.target).toHaveLength(160);
  });
});
