import { describe, expect, it } from 'vitest';
import { composeMessage, permissionView, prepareDraft, relativeTo, splitComposed, toolSummary } from 'core/conversation';

describe('actions de l’agent', () => {
  it('chemins raccourcis, /home et /var/home', () => {
    expect(relativeTo('/home/u/p', 'cat /var/home/u/p/src/a.ts /home/u/p/b')).toBe('cat src/a.ts b');
    expect(relativeTo('/var/home/u/p/', 'x /home/u/p/c')).toBe('x c');
  });
  it('une ligne courte', () => {
    expect(toolSummary('/home/u/p', 'Write', { file_path: '/home/u/p/src/note.txt' })).toBe('Écrire le fichier : src/note.txt');
    expect(toolSummary('/p', 'Bash', { command: 'npm test\n&& echo fini' })).toBe('Exécuter la commande : npm test');
    expect(toolSummary('/p', 'TodoWrite', { todos: [] })).toBe('Tenir sa liste');
  });
  it('titre d’une demande, avec celles qui attendent', () => {
    const p = { key: 3, tool: 'Bash', input: { command: 'ls' }, always: [], waiting: 2 };
    expect(permissionView('alpha', p).title).toBe('alpha demande l\'autorisation (2 autres en attente)');
    expect(permissionView('alpha', { ...p, waiting: 0 }).title).toBe('alpha demande l\'autorisation');
  });
  it('la raison d’une demande, si Claude Code la donne', () => {
    const p = { key: 3, tool: 'Bash', input: { command: 'gh pr merge 1' }, always: [], waiting: 0 };
    expect(permissionView('alpha', { ...p, reason: 'cela ne se défait pas' }).reason).toBe('cela ne se défait pas');
    expect(permissionView('alpha', p)).not.toHaveProperty('reason');
  });
});

describe('message composé', () => {
  it('aller et retour', () => {
    const m = composeMessage('regarde', 'ligne 1\nligne 2', ['/a/b.md', '/c']);
    expect(splitComposed(m)).toEqual({ text: 'regarde', selection: 'ligne 1\nligne 2', files: ['/a/b.md', '/c'] });
    expect(splitComposed('juste du texte')).toEqual({ text: 'juste du texte', selection: '', files: [] });
  });
  it('un bloc n’est reconnu qu’à sa place', () => {
    const text = 'Fichiers joints (chemins sur cette machine) :\n- pas en fin\nsuite';
    expect(splitComposed(text).files).toEqual([]);
  });
});

describe('brouillon envoyé', () => {
  const tools = {
    prepareImage: (img: { name?: string }) => (img.name === 'abimee.png' ? null : { mediaType: 'image/png', data: 'AAAA' }),
    files: { size: () => 10, read: () => Buffer.from('x') },
  };
  it('texte, sélection, fichiers ; une image désignée par son chemin part en image', () => {
    const r = prepareDraft({ text: ' salut ', selection: 'sel', files: ['/a/b.txt', '/a/i.png', 'relatif.txt'], images: [] }, tools);
    expect(r.error).toBeUndefined();
    expect(r).toMatchObject({ message: { images: [{ mediaType: 'image/png' }] } });
    expect('message' in r && splitComposed(r.message.text)).toEqual({ text: 'salut', selection: 'sel', files: ['/a/b.txt'] });
  });
  it('erreurs', () => {
    expect(prepareDraft({ text: '' }, tools)).toEqual({ error: 'Message vide.' });
    expect(prepareDraft({ images: [{ name: 'abimee.png' }] }, tools)).toEqual({ error: 'Image illisible ou trop lourde : abimee.png.' });
    expect(prepareDraft({ files: Array.from({ length: 51 }, (_v, i) => `/f${i}`) }, tools).error).toMatch(/Trop de pièces jointes/);
    expect(prepareDraft(null, tools)).toEqual({ error: 'Message vide.' });
  });

  describe('une image au trombone n’est plus refusée', () => {
    const MIB = 1024 * 1024;
    const filesOf = (r: ReturnType<typeof prepareDraft>) => ('message' in r ? splitComposed(r.message.text).files : []);
    it('refusée par prepareImage : son chemin dans le message', () => {
      const r = prepareDraft({ files: ['/a/abimee.png'] }, tools);
      expect(r).toMatchObject({ message: { images: [] } });
      expect(filesOf(r)).toEqual(['/a/abimee.png']);
    });
    it('plus de 50 Mio : son chemin, sans être lue', () => {
      let reads = 0;
      const big = { ...tools, files: { size: () => 60 * MIB, read: () => { reads++; return Buffer.alloc(0); } } };
      const r = prepareDraft({ files: ['/a/i.png'] }, big);
      expect(filesOf(r)).toEqual(['/a/i.png']);
      expect(reads).toBe(0);
    });
    it('exactement 50 Mio : lue, partie en image', () => {
      const r = prepareDraft({ files: ['/a/i.png'] }, { ...tools, files: { size: () => 50 * MIB, read: () => Buffer.from('x') } });
      expect(r).toMatchObject({ message: { images: [{ mediaType: 'image/png' }] } });
      expect(filesOf(r)).toEqual([]);
    });
    it('venue de la page et refusée : « Image illisible ou trop lourde »', () => {
      expect(prepareDraft({ files: ['/a/i.png'], images: [{ name: 'abimee.png' }] }, tools))
        .toEqual({ error: 'Image illisible ou trop lourde : abimee.png.' });
    });
    it('introuvable : « Image introuvable », comme avant', () => {
      const gone = { ...tools, files: { size: () => { throw new Error('ENOENT'); }, read: () => Buffer.alloc(0) } };
      expect(prepareDraft({ files: ['/a/i.png'] }, gone)).toEqual({ error: 'Image introuvable : i.png.' });
    });
    it('une refusée et une bonne : l’une en chemin, l’autre en image', () => {
      const r = prepareDraft({ files: ['/a/abimee.png', '/a/bonne.png', '/a/n.txt'] }, tools);
      expect(r).toMatchObject({ message: { images: [{ mediaType: 'image/png' }] } });
      expect('message' in r && r.message.images).toHaveLength(1);
      expect(filesOf(r)).toEqual(['/a/abimee.png', '/a/n.txt']);
    });
    it('une image refusée compte comme un fichier : 50 au plus', () => {
      const files = [...Array.from({ length: 50 }, (_v, i) => `/f${i}.txt`), '/a/abimee.png'];
      expect(prepareDraft({ files }, tools).error).toMatch(/Trop de pièces jointes/);
    });
    it('les images lues comptent : 20 au plus', () => {
      const files = Array.from({ length: 21 }, (_v, i) => `/a/${i}.png`);
      expect(prepareDraft({ files }, tools).error).toMatch(/Trop de pièces jointes/);
      expect(prepareDraft({ files: files.slice(0, 20) }, tools).error).toBeUndefined();
    });
  });
});
