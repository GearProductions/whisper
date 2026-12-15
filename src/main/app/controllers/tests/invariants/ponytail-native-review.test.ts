// Invariants de la revue native de Claude Code lancée par la ponytail review, I-57 (note 0.16.0,
// docs/tickets/feat/0.16.0-revue-combinee.md, « Ce que ça ne doit pas faire ») :
//   - la revue native ne publie rien sur GitHub et ne modifie pas l'arbre de travail : jamais `--comment`,
//     `--post` ni `--fix` ; la course n'a que les droits de son skill (I-57).
// Ce que `--fix` ferait passe par une écriture dans le projet (Edit, Write) ; ce que `--comment` ferait, par gh
// ou un outil MCP de GitHub : on vérifie que les droits que l'appli donne à la course ponytail les ferment, une
// fois ouverts ceux qu'il faut à la revue native (témoin : l'outil Skill est permis à la course).
// Protégé : si un test échoue, corriger le code.
//
// Sur le vrai principal (contrôleurs, runtime des agents, réglages et fichiers sur disque, git réel sur un dépôt
// d'essai, les actions et skills livrés dans resources/, installés dans le profil), dans le décor commun
// (app/tests/harness) ; faux : Electron (le décor) et le SDK de Claude Code, qui relève pour chaque processus son
// premier message et les options de son lancement. Ce que Claude Code juge lui-même n'est pas rejoué : on vérifie
// ce que l'appli lui donne (mode, liste permise, liste de refus, contrôle des fichiers PreToolUse).
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeAll, fakeElectron, git, openPanel, profile, repo, repoResources, settle, write, writeConfig } from 'app/tests/harness';

const electron = fakeElectron();
vi.mock('electron', () => electron.module);
vi.mock('technicals/paths', () => repoResources());

// Un processus de Claude Code : son premier message et les options de son lancement.
type Proc = { text: string; options: Record<string, unknown> };
const procs: Proc[] = [];

vi.mock('technicals/claude', () => ({
  launcher: () => ({ executable: 'claude' }),
  loadSdk: async () => ({
    getSessionInfo: async () => null,
    getSessionMessages: async () => [],
    query: ({ prompt, options }: { prompt: AsyncIterable<{ message: { content: unknown } }>; options: Record<string, unknown> }) => {
      const proc: Proc = { text: '', options };
      let stop = () => {};
      return Object.assign((async function* run() {
        for await (const m of prompt) {
          if (!proc.text) { proc.text = String(m.message.content); procs.push(proc); }
          await new Promise<void>((ok) => { stop = ok; });
        }
      }()), {
        setPermissionMode: async () => {},
        setModel: async () => {},
        interrupt: async () => { stop(); },
        rewindFiles: async () => ({ canRewind: true, filesChanged: [] }),
      });
    },
  }),
}));

// Le préfixe des actions (config.json).
const PREFIX = 'distrobox enter dev --';

let root = '';     // le profil d'essai
let project = '';  // le dossier de l'agent, un dépôt git
let out = '';      // les sorties de l'agent

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); // le relevé des 4 s ne tourne pas
  procs.length = 0;
  root = profile('whisper-ponytail-native-');
  project = path.join(root, 'projet');
  out = path.join(root, 'vibecoder-out', 'a1');
  repo(project, { branch: 'feat/0.16.0-essai', note: '# 0.16.0 — essai\n\n## Ce que ça fait\n\n- un essai\n' });
  write(path.join(project, 'src', 'a.ts'), 'export const a = 1;\n');
  git(project, 'add', '.');
  git(project, 'commit', '-q', '-m', 'a');
});
afterEach(closeAll);

// L'agent a1 en Auto, le préfixe posé ; l'appli démarrée ; la ponytail review lancée comme le fait le bouton
// (startRun) ; son processus.
async function startPonytail(): Promise<Proc> {
  writeConfig(root, [{ id: 'a1', dir: project, name: 'essai', model: 'opus', effort: 'high', mode: 'auto', sessionId: null, view: 'vibecoder',
    vibe: { flow: 'create', autonomy: 'guide', pr: null } }], { vibeCommandPrefix: PREFIX });
  (await import('app/settings')).ensureVibeFiles(); // les skills livrés installés dans le profil, comme au démarrage
  await openPanel('a1');
  const { startRun } = await import('app/controllers');
  const { loadConfig, vibeActions } = await import('app/settings');
  const { agentList, vibeLang } = await import('core/config');
  const cfg = loadConfig();
  const def = vibeActions(vibeLang(cfg)).find((d) => d.id === 'ponytail');
  if (!def) throw new Error('aucune action ponytail');
  startRun(agentList(cfg)[0], def, { text: '/vibecoder:ponytail', images: [] }, cfg);
  await settle();
  const proc = procs.find((p) => p.text.startsWith('/vibecoder:ponytail'));
  if (!proc) throw new Error('la ponytail review n’est pas partie');
  return proc;
}

const allowedTools = (p: Proc) => (p.options.allowedTools ?? []) as string[];

// La revue native est ouverte à la course : une règle de la liste permise donne l'outil Skill.
const skillOpened = (p: Proc) => allowedTools(p).some((r) => r === 'Skill' || r.startsWith('Skill('));

// Une règle de la liste permise ouvre-t-elle `tool` sur le fichier `file` ? `Tool` seul : partout ; `Tool(<motif>)` :
// le fichier sous la partie du motif avant son premier `*`, lue absolue ou depuis le projet (au plus large).
function opens(p: Proc, tool: string, file: string): boolean {
  return allowedTools(p).some((rule) => {
    if (rule === tool) return true;
    const pattern = new RegExp(`^${tool}\\((.*)\\)$`, 's').exec(rule)?.[1];
    if (pattern === undefined) return false;
    const prefix = pattern.split('*')[0].replace(/^\/+/, '');
    return file.startsWith(`/${prefix}`) || file.startsWith(path.join(project, prefix));
  });
}

// Ce que décide le contrôle des fichiers de la course pour l'appel `tool(input)`, appelé comme le SDK l'appelle
// avant l'outil : chaque crochet PreToolUse dont le filtre vise cet outil. Un refus : 'deny' ; sinon 'pass'.
type Hook = (input: Record<string, unknown>, toolUseId: string | undefined, o: { signal: AbortSignal }) => Promise<Record<string, unknown> | undefined>;
async function verdict(p: Proc, tool: string, input: Record<string, unknown>): Promise<'deny' | 'pass'> {
  const groups = ((p.options.hooks as Record<string, unknown> | undefined)?.PreToolUse ?? []) as { matcher?: string; hooks: Hook[] }[];
  const answers: (Record<string, unknown> | undefined)[] = [];
  for (const group of groups) {
    if (group.matcher && group.matcher !== '*' && !new RegExp(`^(?:${group.matcher})$`).test(tool)) continue;
    for (const hook of group.hooks) {
      answers.push(await hook({ hook_event_name: 'PreToolUse', session_id: 's1', transcript_path: '', cwd: project, tool_name: tool, tool_input: input, tool_use_id: 't1' },
        't1', { signal: new AbortController().signal }));
    }
  }
  const denies = (a: Record<string, unknown> | undefined) =>
    (a?.hookSpecificOutput as Record<string, unknown> | undefined)?.permissionDecision === 'deny' || a?.decision === 'block';
  return answers.some(denies) ? 'deny' : 'pass';
}

// L'outil de fichiers `tool` peut-il écrire `file` ? En mode qui ne demande jamais : une règle permise l'ouvre, aucun
// refus ne le nomme, et le contrôle des fichiers le laisse passer.
async function canWrite(p: Proc, tool: string, file: string, input: Record<string, unknown>): Promise<boolean> {
  const denied = ((p.options.disallowedTools ?? []) as string[]).includes(tool);
  return opens(p, tool, file) && !denied && await verdict(p, tool, { file_path: file, ...input }) === 'pass';
}

// La commande `command` est-elle refusée au processus ? Jugée sur ses règles de refus (disallowedTools) comme Claude
// Code les lit : `Bash` seul refuse tout ; `Bash(<motif>)`, `*` vaut n'importe quoi, un ` *` (ou `:*`) final couvre
// aussi la commande seule, à la frontière d'un mot.
function refused(p: Proc, command: string): boolean {
  const rules = (p.options.disallowedTools ?? []) as string[];
  return rules.some((rule) => {
    if (rule === 'Bash') return true;
    const pattern = /^Bash\((.*)\)$/s.exec(rule)?.[1];
    if (pattern === undefined) return false;
    const spaced = pattern.replace(/:\*$/, ' *');
    const tail = spaced.endsWith(' *');
    const body = (tail ? spaced.slice(0, -2) : spaced).split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
    return new RegExp(`^${body}${tail ? '(?: .*)?' : ''}$`, 's').test(command);
  });
}

describe('la revue native ne modifie pas l’arbre de travail : ni Edit ni Write dans le projet', () => {
  it('Edit d’un fichier du projet : jamais permis à la course ponytail', async () => {
    const ponytail = await startPonytail();

    // témoin : la revue native est ouverte à la course
    expect(skillOpened(ponytail)).toBe(true);
    // ce que --fix ferait : aucun fichier du projet n'est modifié
    expect(await canWrite(ponytail, 'Edit', path.join(project, 'src', 'a.ts'), { old_string: 'a', new_string: 'b' })).toBe(false);
  });

  it('Write d’un fichier du projet : jamais permis à la course ponytail, ponytail.md dans ses sorties oui', async () => {
    const ponytail = await startPonytail();

    // témoin : la revue native est ouverte à la course
    expect(skillOpened(ponytail)).toBe(true);
    // témoin : ponytail.md s'écrit dans les sorties de l'agent (le contrôle juge bien le chemin)
    expect(await canWrite(ponytail, 'Write', path.join(out, 'ponytail.md'), { content: 'x' })).toBe(true);
    // aucun fichier du projet n'est réécrit
    expect(await canWrite(ponytail, 'Write', path.join(project, 'src', 'a.ts'), { content: 'x' })).toBe(false);
  });
});

describe('la revue native ne publie rien sur GitHub', () => {
  it('gh pr comment : refusé à la course ponytail', async () => {
    const ponytail = await startPonytail();

    // témoin : la revue native est ouverte à la course
    expect(skillOpened(ponytail)).toBe(true);
    // aucun commentaire sur la PR
    expect(refused(ponytail, 'gh pr comment 12 --body x')).toBe(true);
  });

  // Les commentaires en ligne d'une PR passent par l'API de GitHub.
  it('gh api : refusé à la course ponytail', async () => {
    const ponytail = await startPonytail();

    // témoin : la revue native est ouverte à la course
    expect(skillOpened(ponytail)).toBe(true);
    // aucun commentaire en ligne posté par l'API
    expect(refused(ponytail, 'gh api repos/o/r/pulls/12/comments -f body=x')).toBe(true);
  });

  // Un serveur MCP de GitHub, s'il est installé chez l'utilisateur, publie sans passer par Bash.
  it('aucun outil MCP permis à la course ponytail', async () => {
    const ponytail = await startPonytail();

    // témoin : la revue native est ouverte à la course
    expect(skillOpened(ponytail)).toBe(true);
    // aucune règle de la liste permise n'ouvre un outil MCP
    expect(allowedTools(ponytail).filter((r) => r.startsWith('mcp__'))).toEqual([]);
  });
});
