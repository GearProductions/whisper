/** messages — ce qu'un panneau du projet dit à la fenêtre (postMessage), lu
 *  sans s'y fier : sa forme, ses bornes ; tout autre message : null. Aussi :
 *  ce que désigne le nom d'un `open` (openTarget).
 *  Ne connaît pas : le DOM, le pont. Pur.
 *  Utilisé par : app/panel/vibecoder (panel-frame, vibe-coder). */
import { BLOCKS, isBlock, type BlockId } from 'shared/layout';
import type { VibeArtifact, VibePanel } from 'technicals/bridge';

export const PROPOSE_MAX = 20000;
const ERROR_MAX = 2000;
const NAME_MAX = 300;

export type PanelMessage =
  | { type: 'read'; id: number; source: string }
  | { type: 'save'; id: number; text: string }
  | { type: 'propose'; text: string }
  | { type: 'open'; name: string }
  | { type: 'error'; message: string }
  | { type: 'ready' }
  | { type: 'pong' };

const str = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : null);

export function parsePanelMessage(data: unknown): PanelMessage | null {
  if (!data || typeof data !== 'object') return null;
  const m = data as Record<string, unknown>;
  if (m.vibe !== 1) return null;
  const id = typeof m.id === 'number' ? m.id : 0;
  switch (m.type) {
    case 'ready': return { type: 'ready' };
    case 'pong': return { type: 'pong' };
    case 'read': { const source = str(m.source, NAME_MAX); return source === null ? null : { type: 'read', id, source }; }
    case 'save': return typeof m.text === 'string' ? { type: 'save', id, text: m.text } : null;   // sa taille : le principal
    case 'open': { const name = str(m.name, NAME_MAX); return name === null ? null : { type: 'open', name }; }
    case 'propose': return typeof m.text === 'string' && m.text.trim() ? { type: 'propose', text: m.text.slice(0, PROPOSE_MAX) } : null;
    case 'error': return typeof m.message === 'string' ? { type: 'error', message: m.message.slice(0, ERROR_MAX) } : null;
    default: return null;
  }
}

// `name` : un bloc ('note', 'panel:<nom>'), un panneau par son nom, un artefact par le sien (montré dans Artefacts).
export function openTarget(name: string, panels: VibePanel[], artifacts: VibeArtifact[]): { block: BlockId; artifact?: string } | null {
  if ((BLOCKS as readonly string[]).includes(name)) return { block: name as BlockId };
  const panel = panels.find((p) => name === p.name || name === `panel:${p.name}`);
  const block = panel && `panel:${panel.name}`;
  if (isBlock(block)) return { block };
  return artifacts.some((a) => a.name === name) ? { block: 'artifacts', artifact: name } : null;
}

// Le texte proposé, à la suite de celui du champ : rien n'est envoyé.
export const withProposal = (field: string, text: string): string => (field.trim() ? `${field.trimEnd()}\n${text}` : text);
