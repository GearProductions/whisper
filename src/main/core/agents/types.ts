/** types — un agent tel qu'enregistré, ce que le runtime attend du SDK et du
 *  lancement de Claude Code (injectés : le métier ne les connaît pas), et les
 *  réglages d'un tour (TurnHooks : la consigne, les plugins, les outils de
 *  l'appli, le garde-fou).
 *  Ne connaît pas : le SDK, le lancement (injectés).
 *  Utilisé par : core/agents, core/config, core/conversation, app. */

// Un agent = un dossier : { id, dir, name, model, effort, mode, sessionId, contextWindow }.
// `parent` : un worktree, l'agent `id` du même dépôt (sa copie principale), durable.
export type AgentConfig = {
  id: string;
  dir: string;
  name: string;
  model: string;
  effort: string;
  mode: string;
  sessionId: string | null;
  contextWindow?: number | null;
  parent?: { id: string };
};

// Ce que le SDK renvoie et reçoit : des objets non typés ici (le SDK évolue).
export type SdkMessage = Record<string, any>;

export type SdkQuery = AsyncIterable<SdkMessage> & {
  interrupt(): Promise<unknown>;
  setPermissionMode(mode: string): Promise<unknown>;
  setModel(model?: string): Promise<unknown>;
  applyFlagSettings?(settings: { language: string }): Promise<unknown>;
  supportedCommands?(): Promise<unknown>;
  getContextUsage?(o: { detail: string }): Promise<SdkMessage | null>;
  // Une question à part, sans toucher à la conversation (/btw) ; retirer un message pas encore lu. Présentes dans le SDK,
  // la première absente de ses types.
  askSideQuestion?(question: string): Promise<{ response: string } | null>;
  cancelAsyncMessage?(uuid: string): Promise<boolean>;
};

// Le résultat d'un outil de l'appli.
export type ToolResult = { content: ({ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string })[]; isError?: boolean };

export type Sdk = {
  query(args: { prompt: AsyncIterable<SdkMessage>; options: SdkMessage }): SdkQuery;
  getSessionInfo?(sessionId: string, o: { dir: string }): Promise<SdkMessage | null>;
  listSessions?(o: { dir: string; includeWorktrees: boolean; limit: number }): Promise<SdkMessage[]>;
  getSessionMessages?(sessionId: string, o: { dir: string }): Promise<SdkMessage[]>;
  tool?(name: string, description: string, shape: SdkMessage, run: (args: any) => Promise<ToolResult>): unknown;
  createSdkMcpServer?(o: { name: string; version: string; tools: unknown[] }): unknown;
};

// Comment lancer Claude Code (cf. technicals/claude).
export type Launch = { executable: string; spawn?: unknown };

export type JournalFn = (agent: { id: string; name?: string }, event: string, detail?: string) => void;

export type Image = { mediaType: string; data: string };
export type OutgoingMessage = { text?: string; images?: Image[] };
// Un message envoyé pendant que l'agent travaille : pas encore lu (waiting), lu (read), ou jamais (lost : Claude Code
// s'est arrêté avant).
export type Queued = { uuid: string; message: OutgoingMessage; at: number; state: 'waiting' | 'read' | 'lost' };

// Le garde-fou, appelé avant chaque outil : refuser, demander à l'utilisateur (une fois accordée, la même `key` n'est plus
// demandée tant que le processus vit ; '' : à chaque fois), ou null : le mode de l'agent juge.
export type Verdict = { deny: string } | { ask: string; key: string } | null;
export type Guard = (tool: string, input: unknown) => Verdict | Promise<Verdict>;

export type TurnHooks = {
  command?: unknown;
  instructions?: string;
  plugins?: string[];   // dossiers de plugins locaux (celui de VibeCoder)
  dirs?: string[];      // dossiers de travail en plus du sien (les artefacts de son projet)
  language?: string;    // le réglage `language` de Claude Code (« french », « english »), devant celui de l'utilisateur
  tools?(sdk: Sdk): SdkMessage;   // les outils de l'appli (options mcpServers et allowedTools), un serveur neuf par processus
  guard?: Guard;
  onChange(): void;
  onSession(sessionId: string): void;
  onPermission(p: { tool: string; input: unknown }): void;
  onProgress?(): void;
};
