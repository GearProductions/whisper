/** options — ce qu'on donne au SDK : un message, et les options d'un Claude
 *  Code lancé dans le dossier de l'agent (CLAUDE.md, skills et réglages de
 *  l'utilisateur, du projet et locaux : settingSources), avec la consigne de
 *  l'appli dans le prompt système de NOS sessions seulement ; et ce que
 *  l'appli y ajoute : plugins locaux, dossiers de travail, langue des réponses.
 *  guardHooks : le garde-fou en crochet PreToolUse.
 *  Pur. Ne connaît pas : ce que juge le garde-fou, les outils de l'appli.
 *  Utilisé par : core/agents (runtime). */
import { MODES } from './constants';
import type { AgentConfig, Guard, Launch, OutgoingMessage, SdkMessage, TurnHooks } from './types';

type Extras = Pick<TurnHooks, 'plugins' | 'dirs' | 'language'>;

// Un message pour le SDK : les images ([{ mediaType, data (base64) }]) avant le
// texte. Sans image, le texte seul : c'est sous cette forme que Claude Code
// reconnaît une commande (« /compact », « /context », un skill…). Poussé dans
// l'entrée du processus de l'agent (cf. runtime), ouverte tant qu'il vit.
export function userMessage({ text, images = [] }: OutgoingMessage): SdkMessage {
  const content = !images.length ? text || '' : [
    ...images.map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.mediaType, data: i.data } })),
    ...(text ? [{ type: 'text', text }] : []),
  ];
  return { type: 'user', message: { role: 'user', content }, parent_tool_use_id: null };
}

// Ce qu'un processus vivant ne peut pas changer : il est relancé si ça change
// entre deux tours. Mode, modèle et langue, eux, se changent à chaud (setPermissionMode,
// setModel, applyFlagSettings) ; la session, par close() quand on en reprend une autre.
export const launchKey = (agent: AgentConfig, command: unknown, instructions: string, { plugins = [], dirs = [] }: Extras = {}) => (
  JSON.stringify([agent.dir, agent.effort || '', instructions, String(command || ''), plugins, dirs]));

export function queryOptions(agent: AgentConfig, launch: Launch, instructions: string, { plugins = [], dirs = [], language }: Extras = {}) {
  return {
    ...(plugins.length ? { plugins: plugins.map((p) => ({ type: 'local' as const, path: p })) } : {}),
    ...(dirs.length ? { additionalDirectories: dirs } : {}),
    ...(language ? { settings: { language }, settingsDelivery: 'argv' as const } : {}),   // argv : toute version de Claude Code le lit
    cwd: agent.dir,
    permissionMode: MODES.some(([v]) => v === agent.mode) ? agent.mode : 'default',
    ...(agent.model ? { model: agent.model } : {}),
    ...(agent.effort ? { effort: agent.effort } : {}),
    ...(agent.sessionId ? { resume: agent.sessionId } : {}),
    settingSources: ['user', 'project', 'local'],
    systemPrompt: { type: 'preset', preset: 'claude_code', ...(instructions ? { append: instructions } : {}) },
    pathToClaudeCodeExecutable: launch.executable,
    ...(launch.spawn ? { spawnClaudeCodeProcess: launch.spawn } : {}),
  };
}

// Le crochet PreToolUse du garde-fou, dans notre processus : un refus dit sa raison à l'agent, une demande passe par
// l'utilisateur (canUseTool) quel que soit le mode ; `asking` la reçoit avec l'identifiant de l'appel. Un garde-fou qui
// plante laisse passer : le mode de l'agent juge.
export function guardHooks(guard: Guard, asking: (toolUseId: string, key: string) => void) {
  const decide = (permissionDecision: 'deny' | 'ask', permissionDecisionReason: string) => (
    { hookSpecificOutput: { hookEventName: 'PreToolUse' as const, permissionDecision, permissionDecisionReason } });
  const hook = async (input: SdkMessage, toolUseId?: string) => {
    const v = await Promise.resolve(guard(input.tool_name, input.tool_input)).catch(() => null);
    if (!v) return {};
    if ('deny' in v) return decide('deny', v.deny);
    if (toolUseId) asking(toolUseId, v.key);
    return decide('ask', v.ask);
  };
  return { PreToolUse: [{ hooks: [hook] }] };
}
