/** image-png — une image collée ou déposée, redessinée par le navigateur avant l'envoi, à la taille que lit
 *  Claude (note 0.16.0-fil-et-captures) : 2576 px sur le grand côté, 3,75 Mpx (fitScale), 3,75 Mio au plus.
 *  Une image qui dépasse est réduite par un canvas : en PNG, en JPEG si le PNG pèse plus de 3,75 Mio. Un PNG est
 *  toujours redessiné (le décodeur du principal, nativeImage, refuse certaines captures). Un GIF, un JPEG ou un WebP
 *  qui tient (côté, surface, poids) part tel quel. Une image que le navigateur ne lit pas : l'originale (le principal
 *  décide).
 *  Ne connaît pas : les pièces jointes, le pont. Utilisé par : app/panel (panel-app, piecesOf). */

// Les bornes du principal (main/technicals/images : IMAGE_SIDE, IMAGE_PIXELS, IMAGE_BYTES), recopiées : la page n'importe pas le principal.
const SIDE = 2576;
const PIXELS = 3.75e6;
const MAX_BYTES = 3.75 * 1024 * 1024;

// L'échelle d'une image de width × height : 1 si elle tient (côté et surface), sinon de quoi y tenir ; la même borne
// que le principal (main/technicals/images, imageScale).
export function fitScale(width: number, height: number): number {
  return Math.min(1, SIDE / Math.max(width, height), Math.sqrt(PIXELS / (width * height)));
}

// Arrondi vers le bas (le résultat ne dépasse jamais la borne) ; 1e-6 absorbe l'erreur des flottants (2576 pile).
const fit = (side: number, scale: number) => Math.max(1, Math.floor(side * scale + 1e-6));

export async function imagePng(file: File): Promise<{ type: string; data: ArrayBuffer }> {
  const original = await file.arrayBuffer();
  try {
    const bitmap = await createImageBitmap(file);
    const scale = fitScale(bitmap.width, bitmap.height);
    if (file.type !== 'image/png' && scale === 1 && original.byteLength <= MAX_BYTES) { bitmap.close(); return { type: file.type, data: original }; }
    const [w, h] = [fit(bitmap.width, scale), fit(bitmap.height, scale)];
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const png = await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer();
    if (png.byteLength <= MAX_BYTES) return { type: 'image/png', data: png };
    // Le JPEG n'a pas de transparence : sans fond, les pixels transparents deviendraient noirs.
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, w, h);
    const jpeg = await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer();
    return { type: 'image/jpeg', data: jpeg };
  } catch { /* l'originale */ }
  return { type: file.type, data: original };
}
