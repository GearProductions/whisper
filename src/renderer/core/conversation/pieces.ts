/** pieces — les pièces jointes du champ de saisie : images (envoyées à
 *  Claude), fichiers (par leur chemin), texte sélectionné ; leur libellé, et
 *  le brouillon envoyé au principal.
 *  Ne connaît pas : le DOM, le pont. Utilisé par : app/panel (panel-app, composer, thread, prompt-field). */
import type { Attached, OutgoingDraft } from 'technicals/bridge';

export type Piece =
  | { kind: 'image'; name: string; type: string; data: ArrayBuffer; url: string }
  | { kind: 'file'; name: string; path: string }
  | { kind: 'selection'; text: string; cut: boolean };

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

// Pictogramme d'un fichier joint, d'après son extension.
const KINDS: [RegExp, string][] = [
  [/\.(png|jpe?g|gif|webp|svg|bmp|tiff?|heic|avif)$/i, '🖼'], [/\.(mp4|mkv|mov|webm|avi|m4v)$/i, '🎞'],
  [/\.(mp3|wav|flac|ogg|m4a|opus)$/i, '🎵'], [/\.(pdf|docx?|odt|txt|md|rtf)$/i, '📄'],
  [/\.(zip|tar|gz|xz|7z|rar)$/i, '🗜'], [/(^|\/)[^./]+$/, '📁'],
];
export const kindOf = (file: string) => (KINDS.find(([re]) => re.test(file)) || [null, '📎'])[1];

export const baseName = (file: string) => file.split('/').filter(Boolean).pop() || file;

// `t` : ce qu'on dit d'une sélection, et comment s'écrit un nombre (core/vibecoder, i18n).
export function pieceLabel(p: Piece, t: { locale: string; field: { selection(n: string, cut: boolean): string } }) {
  if (p.kind === 'selection') return t.field.selection(p.text.length.toLocaleString(t.locale), p.cut);
  return p.kind === 'file' ? `${kindOf(p.path)} ${p.name}` : p.name;
}

export const pieceTitle = (p: Piece) => (p.kind === 'selection' ? p.text.slice(0, 600) : p.kind === 'file' ? p.path : p.name);

// Un fichier n'est joint qu'une fois.
export const withFile = (pieces: Piece[], path: string, name = path.split('/').pop() || path): Piece[] => (
  pieces.some((p) => p.kind === 'file' && p.path === path) ? pieces : [...pieces, { kind: 'file', name, path }]);

// Des pièces ajoutées (déposées, collées) : les fichiers une fois, le reste à la suite.
export const withPieces = (pieces: Piece[], added: Piece[]): Piece[] => (
  added.reduce((all, p) => (p.kind === 'file' ? withFile(all, p.path, p.name) : [...all, p]), pieces));

// Le choix du trombone : les fichiers s'ajoutent.
export const withAttached = (pieces: Piece[], what: Attached): Piece[] => (
  (what.files || []).reduce((all, f) => withFile(all, f), pieces));

export function toDraft(text: string, pieces: Piece[]): OutgoingDraft {
  return {
    text,
    images: pieces.flatMap((p) => (p.kind === 'image' ? [{ name: p.name, type: p.type, data: p.data }] : [])),
    files: pieces.flatMap((p) => (p.kind === 'file' ? [p.path] : [])),
    selection: pieces.find((p): p is Extract<Piece, { kind: 'selection' }> => p.kind === 'selection')?.text || '',
  };
}

export function revoke(pieces: Piece[]) {
  for (const p of pieces) if (p.kind === 'image') URL.revokeObjectURL(p.url);
}
