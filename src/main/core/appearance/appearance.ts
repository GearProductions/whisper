/** appearance — le zoom de la fenêtre (note 0.16.0-interface-lecture) : ses paliers et les raccourcis qui le
 *  changent.
 *  ZOOMS: readonly number[] — les paliers, en pour cent : 80 à 150 par 10 (100 : la taille d'avant).
 *  nextZoom(zoom: number, move: ZoomMove): number — le palier suivant ('in') ou précédent ('out'), borné aux deux
 *  bouts (150 reste 150, 80 reste 80) ; 'reset' : 100 ; un zoom hors des paliers repart du plus proche.
 *  zoomMove(input: ZoomInput): ZoomMove | null — une touche reçue par la fenêtre (son keyDown) → le geste :
 *  Ctrl + (la touche +, avec ou sans Maj, = sur un clavier QWERTY, + du pavé numérique) 'in', Ctrl − (− ou celui du
 *  pavé) 'out', Ctrl 0 (0 ou celui du pavé) 'reset' ; sans Ctrl, avec Alt, une touche relâchée ou toute autre
 *  touche : null (la touche suit son chemin).
 *  Pur. Ne connaît pas : Electron (la touche est donnée), la configuration, la fenêtre, le thème.
 *  Utilisé par : core/config (vibeZoom : ZOOMS), core/settings (les choix de Taille du texte), app/windows
 *  (panel-window : les raccourcis). */

export type ZoomMove = 'in' | 'out' | 'reset';
// Ce qu'Electron dit d'une touche (Input de before-input-event), le nécessaire seulement.
export type ZoomInput = { type: string; key: string; code: string; control: boolean; meta: boolean; alt: boolean; shift: boolean };

export const ZOOMS: readonly number[] = [80, 90, 100, 110, 120, 130, 140, 150];

export function nextZoom(_zoom: number, _move: ZoomMove): number {
  throw new Error('not implemented');
}

export function zoomMove(_input: ZoomInput): ZoomMove | null {
  throw new Error('not implemented');
}
