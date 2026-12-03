/** icons — le petit jeu d'icônes de VibeCoder (à la place des emojis et
 *  caractères Unicode, rendus différemment selon le système) : des tracés
 *  16×16 à traits fins, monochromes (currentColor), écrits ici une seule fois
 *  (PATHS). Icon : le <svg> en React ; iconElement : le même dessin hors React
 *  (createElementNS), pour les boutons de ligne de CodeMirror ; IconButton :
 *  le bouton-icône (classe vc-tool, vibecoder.css), son libellé en title et
 *  aria-label, pressed → aria-pressed, l'événement du clic passé à onClick ;
 *  Robot : le petit robot d'un agent (celui de l'ancienne icône), à currentColor.
 *  Ne connaît pas : le pont, le relevé, le métier ; aucune dépendance.
 *  Utilisé par : les vues de vibecoder (Robot : agent-notices ; l'en-tête et la palette : branch, search,
 *  chevron, history ; agent-notices : pr, l'icône Mes PR, et todo, l'icône À faire ; ask : Poser une question à l'agent (relecteur) ; prompt-tools : mic, send ; l'en-tête : gear), note-editor ; components (composer : attach). */
import type { MouseEvent } from 'react';

export type IconName = 'close' | 'open' | 'external' | 'diff' | 'comment' | 'ask' | 'ok' | 'ko' | 'warn'
  | 'stop' | 'play' | 'refresh' | 'edit' | 'pull' | 'push' | 'rebase'
  | 'attach' | 'send' | 'branch' | 'search' | 'chevron' | 'history' | 'mic' | 'gear' | 'folder' | 'pr' | 'todo';

const X = ['M4 4l8 8', 'M12 4l-8 8'];
const PATHS: Record<IconName, string[]> = {
  close: X,
  ko: X,
  open: ['M4 2h5l3 3v9H4z', 'M9 2v3h3'],
  // Un dossier : Montrer dans le dossier (un artefact, dans le gestionnaire de fichiers).
  folder: ['M2 4.5V12.5h12V5.5H7.5L6 3.5H2z'],
  external: ['M9 3h4v4', 'M13 3L7 9', 'M11 9v4H3V5h4'],
  diff: ['M5 2.5v5', 'M2.5 5h5', 'M8.5 12h5'],
  comment: ['M2.5 3h11v7.5h-6l-3 2.5v-2.5h-2z'],
  ask: ['M2.5 3h11v7.5h-6l-3 2.5v-2.5h-2z', 'M6.6 5.4a1.4 1.4 0 1 1 1.9 1.3c-.35.15-.5.4-.5.8', 'M8 9.1v.01'],
  ok: ['M3 8.5l3 3 7-7'],
  warn: ['M8 2l6.5 11.5h-13z', 'M8 6.5v3', 'M8 11.5v.5'],
  stop: ['M4 4h8v8H4z'],
  play: ['M5 3l8 5-8 5z'],
  refresh: ['M13 8a5 5 0 1 1-1.5-3.5', 'M12 2v3h-3'],
  edit: ['M10.5 2.5l3 3L6 13H3v-3z'],
  pull: ['M8 2v9', 'M4.5 7.5L8 11l3.5-3.5', 'M3 14h10'],
  push: ['M8 14V5', 'M4.5 8.5L8 5l3.5 3.5', 'M3 2h10'],
  rebase: ['M4 14V2', 'M4 10c0-4 8-3 8-7', 'M9.5 3.5L12 2.5l1 2.5'],
  attach: ['M13.5 7.5l-5.6 5.6a3.5 3.5 0 0 1-5-5l5.9-5.9a2.3 2.3 0 0 1 3.3 3.3L6.2 11.4a1.1 1.1 0 0 1-1.6-1.6l5.2-5.2'],
  send: ['M8 13V3', 'M4 7l4-4 4 4'],
  // Ceux de la vue C : la branche (deux commits et leur fourche), la loupe, le chevron d'un sélecteur ; l'horloge de l'historique ; le micro d'un champ.
  branch: ['M2.7 3.3a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0', 'M2.7 12.7a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0',
    'M10.7 5.3a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0', 'M4 4.7v6.6', 'M12 6.7c0 2.7-4 2-8 4.6'],
  // Une PR : la branche de tête (à gauche) et la flèche qui revient vers la base (à droite), distincte de branch.
  pr: ['M2.7 3.3a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0', 'M2.7 12.7a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0', 'M4 4.6v6.8',
    'M10.7 12.7a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0', 'M12 11.4V5.5c0-1-.5-1.5-1.5-1.5H7.5', 'M9 2.5L7.5 4L9 5.5'],
  // À faire : trois lignes d'une liste, chacune sa puce.
  todo: ['M2.5 4h1', 'M6 4h7.5', 'M2.5 8h1', 'M6 8h7.5', 'M2.5 12h1', 'M6 12h7.5'],
  search: ['M2.3 7a4.7 4.7 0 1 0 9.4 0a4.7 4.7 0 1 0-9.4 0', 'M13.3 13.3l-2.9-2.9'],
  chevron: ['M4.5 6.5L8 10l3.5-3.5'],
  history: ['M2 8a6 6 0 1 0 12 0a6 6 0 1 0-12 0', 'M8 4.5V8l2.5 1.5'],
  mic: ['M8 2a2 2 0 0 0-2 2v4a2 2 0 0 0 4 0V4a2 2 0 0 0-2-2z', 'M3.5 8a4.5 4.5 0 0 0 9 0', 'M8 12.5V14'],
  // L'engrenage de ⚙ Réglages : huit dents autour d'un moyeu.
  gear: ['M12.9 6.9L14.5 7.1L14.5 8.9L12.9 9.1L12.2 10.7L13.2 12.0L12.0 13.2L10.7 12.2L9.1 12.9L8.9 14.5L7.1 14.5L6.9 12.9L5.3 12.2L4.0 13.2L2.8 12.0L3.8 10.7L3.1 9.1L1.5 8.9L1.5 7.1L3.1 6.9L3.8 5.3L2.8 4.0L4.0 2.8L5.3 3.8L6.9 3.1L7.1 1.5L8.9 1.5L9.1 3.1L10.7 3.8L12.0 2.8L13.2 4.0L12.2 5.3z', 'M6 8a2 2 0 1 0 4 0a2 2 0 1 0-4 0'],
};

export function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

/** Le robot d'un agent : traits et yeux à currentColor (classe vc-robot, vibecoder.css). */
export function Robot() {
  return (
    <svg className="vc-robot" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3v3" fill="none" />
      <rect x="5" y="6.5" width="14" height="11" rx="3" fill="none" />
      <circle cx="9.5" cy="12" r="1.4" /><circle cx="14.5" cy="12" r="1.4" />
      <path d="M3 11v3M21 11v3M9 20.5h6" fill="none" />
    </svg>
  );
}

const NS = 'http://www.w3.org/2000/svg';

export function iconElement(name: IconName): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  const attrs = { viewBox: '0 0 16 16', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  for (const d of PATHS[name]) {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

export function IconButton({ icon, label, onClick, disabled, pressed, className }: {
  icon: IconName; label: string; onClick(e: MouseEvent): void; disabled?: boolean; pressed?: boolean; className?: string;
}) {
  return (
    <button type="button" className={className ? `vc-tool ${className}` : 'vc-tool'} title={label} aria-label={label}
      aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      <Icon name={icon} />
    </button>
  );
}
