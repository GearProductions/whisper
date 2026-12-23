// Règles du plugin livré (resources/vibecoder/plugin) : ce que Claude Code et
// l'appli en lisent est bien formé. Un skill sans description ne se propose
// jamais ; un panneau livré illisible se montre vide. Utilisée par npm test.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parsePanel } from '../../src/main/core/vibecoder';

const plugin = resolve(__dirname, '../../resources/vibecoder/plugin');
const read = (...p: string[]) => readFileSync(join(plugin, ...p), 'utf8');
const front = (text: string) => Object.fromEntries([.../^---\n([\s\S]*?)\n---\n/.exec(text)?.[1].matchAll(/^([\w-]+):\s*(.+)$/gm) ?? []].map((m) => [m[1], m[2]]));

const skills = readdirSync(join(plugin, 'skills'));
const agents = readdirSync(join(plugin, 'agents')).map((f) => f.replace(/\.md$/, ''));
const panels = readdirSync(join(plugin, 'panels'));

describe('le plugin livré', () => {
  it('plugin.json : son nom', () => expect(JSON.parse(read('.claude-plugin', 'plugin.json')).name).toBe('vibecoder'));

  it.each(skills)('skill %s : nommé comme son dossier, décrit', (name) => {
    const f = front(read('skills', name, 'SKILL.md'));
    expect(f.name).toBe(name);
    expect(f.description?.length).toBeGreaterThan(20);
  });

  it.each(agents)('sous-agent %s : nommé comme son fichier, décrit, son modèle', (name) => {
    const f = front(read('agents', `${name}.md`));
    expect(f).toMatchObject({ name, description: expect.any(String), model: expect.stringMatching(/^(opus|sonnet|haiku)$/) });
  });

  it.each(panels)('panneau %s : panel.json lisible, une page', (name) => {
    expect(parsePanel(read('panels', name, 'panel.json'), name)).not.toHaveProperty('error');
    expect(read('panels', name, 'index.html')).toMatch(/<!doctype html>/i);
  });

  it('métriques : chaque skill et chaque sous-agent livré a sa phrase, dans les deux langues', () => {
    const table = /const WHAT = (\{[\s\S]*?\n\});/.exec(read('panels', 'metriques', 'index.html'))?.[1];
    const what = new Function(`return ${table}`)() as Record<string, string[]>;
    for (const name of [...skills.map((n) => `/vibecoder:${n}`), ...agents.map((n) => `⤷ vibecoder:${n}`)]) expect(what[name], name).toBeDefined();
    for (const [name, texts] of Object.entries(what)) expect(texts.filter((t) => /^\S.*\.$/.test(t)), name).toHaveLength(2);
  });

  // Un skill, un agent ou un fichier du plugin nommé dans un skill existe.
  it.each(skills)('skill %s : ce qu’il nomme existe', (name) => {
    const text = read('skills', name, 'SKILL.md');
    for (const [, file] of text.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/(?!\.\.)([\w./-]+[\w-])/g)) expect(existsSync(join(plugin, file)), file).toBe(true);
    for (const [, ref] of text.matchAll(/vibecoder:([a-z-]+)/g)) expect([...skills, ...agents], ref).toContain(ref);
  });
});
