// Variants des commandes du projet (note 0.8.0, « Lancer le projet ») : le
// fichier lu, la proposition adoptée ou fusionnée (0.11.0), la box de l'agent, la fin d'un journal.
import { describe, expect, it } from 'vitest';
import { boxPrefix, commandAt, commandPrefix, DEFAULT_SHELL, logTail, parseProject } from 'core/runner';

describe('le fichier du projet', () => {
  it('ses commandes valides, dans l’ordre ; le shell par défaut : bash -ic', () => {
    const p = parseProject(JSON.stringify({ commands: [
      { name: 'serveur', run: 'npm run dev' },
      { name: 'serveur', run: 'doublon' },
      { name: '../x', run: 'nom en chemin' },
      { name: 'vide', run: '  ' },
      { name: 'front', run: 'gear front', cwd: 'web' },
      'pas un objet',
    ] }));
    expect(p).toEqual({ commands: [{ name: 'serveur', run: 'npm run dev' }, { name: 'front', run: 'gear front', cwd: 'web' }], shell: DEFAULT_SHELL });
  });

  it('un autre shell, s’il est une liste de mots', () => {
    expect(parseProject('{"commands":[],"shell":["zsh","-ic"]}')?.shell).toEqual(['zsh', '-ic']);
    expect(parseProject('{"commands":[],"shell":"zsh -ic"}')?.shell).toEqual(DEFAULT_SHELL);
  });

  it('illisible, ou sans liste de commandes : null', () => {
    expect(parseProject(null)).toBeNull();
    expect(parseProject('{ pas du json')).toBeNull();
    expect(parseProject('{"commands":{}}')).toBeNull();
    expect(parseProject('[]')).toBeNull();
  });

});

describe('le nom d’une commande (0.11.0)', () => {
  it('des espaces au milieu, pas aux bords ; jamais / ni ..', () => {
    const names = (n: string[]) => parseProject(JSON.stringify({ commands: n.map((name) => ({ name, run: 'x' })) }))?.commands.map((c) => c.name);
    expect(names(['install deps', 'a b.c-d_e', ' x', 'y ', 'a/b', '..', 'a\tb'])).toEqual(['install deps', 'a b.c-d_e']);
  });
});

describe('la box de l’agent', () => {
  it('distrobox enter <box> -- … : la commande y passe', () => {
    expect(boxPrefix('distrobox enter dev -- mise exec -- claude')).toEqual(['distrobox', 'enter', 'dev', '--']);
    expect(boxPrefix('/usr/bin/distrobox enter --name dev -- claude')).toEqual(['/usr/bin/distrobox', 'enter', '--name', 'dev', '--']);
    const p = parseProject('{"commands":[{"name":"g","run":"gear"}]}');
    expect(commandAt(p, 0, 'distrobox enter dev -- claude')?.argv).toEqual(['distrobox', 'enter', 'dev', '--', 'bash', '-ic', 'gear']);
  });

  it('une autre commande, ou aucune : sans box', () => {
    expect(boxPrefix('')).toEqual([]);
    expect(boxPrefix('claude')).toEqual([]);
    expect(boxPrefix('toolbox enter dev -- claude')).toEqual([]);
    expect(boxPrefix('distrobox enter dev')).toEqual([]);
  });
});

describe('le préfixe des commandes (processus, gh)', () => {
  const box = 'distrobox enter dev -- mise exec -- claude';
  it('par défaut : la box de la commande de l’agent', () => {
    expect(commandPrefix(null, '', box)).toEqual(['distrobox', 'enter', 'dev', '--']);
  });

  it('le réglage vibeCommandPrefix l’emporte', () => {
    expect(commandPrefix(null, 'toolbox run -c dev', box)).toEqual(['toolbox', 'run', '-c', 'dev']);
  });

  it('le fichier du projet l’emporte sur tout ; « "" » : aucun préfixe', () => {
    expect(commandPrefix(parseProject('{"commands":[],"prefix":"podman exec dev"}'), 'toolbox run', box)).toEqual(['podman', 'exec', 'dev']);
    expect(commandPrefix(parseProject('{"commands":[],"prefix":""}'), 'toolbox run', box)).toEqual([]);
    const p = parseProject('{"commands":[{"name":"g","run":"gear"}],"prefix":"podman exec dev"}');
    expect(commandAt(p, 0, box)?.argv).toEqual(['podman', 'exec', 'dev', 'bash', '-ic', 'gear']);
  });

});

describe('la fin d’un journal', () => {
  it('les dernières lignes, sans couleurs, une barre de progression à son dernier état ; un journal vide : rien', () => {
    expect(logTail('a\nb\n\x1b[32mvert\x1b[0m\n10%\r50%\r100%\n', 3)).toBe('b\nvert\n100%');
    expect(logTail('', 5)).toBe('');
    expect(logTail('bash: impossible de régler le groupe de processus du terminal (-1): Ioctl() inapproprié pour un périphérique\nbash: no job control in this shell\nbash: npm: command not found\n', 5)).toBe('bash: npm: command not found');
  });
});

describe('la recette du fichier du projet (0.12.0)', () => {
  it('setup et worktree valides ; une valeur mal formée : comme absente ; prWorktree, featureWorktree : ignorés', () => {
    expect(parseProject(JSON.stringify({ commands: [], setup: ['yarn'], worktree: { create: 'c', dir: '../w/{branch}', x: 1 }, prWorktree: 'here', featureWorktree: 'worktree' })))
      .toEqual({ commands: [], shell: DEFAULT_SHELL, setup: ['yarn'], worktree: { create: 'c', dir: '../w/{branch}' } });
    expect(parseProject(JSON.stringify({ commands: [], setup: ['yarn', ''], worktree: { create: 1 }, prWorktree: 'oui', featureWorktree: null })))
      .toEqual({ commands: [], shell: DEFAULT_SHELL });
    expect(parseProject(JSON.stringify({ commands: [], setup: 'yarn' }))?.setup).toBeUndefined();
  });

});
