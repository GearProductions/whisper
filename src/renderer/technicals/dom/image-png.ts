/** image-png — une image collée ou déposée, redessinée par le navigateur avant l'envoi, à la taille que lit
 *  Claude (note 0.16.0-fil-et-captures) : 2576 px sur le grand côté, 3,75 Mpx (fitScale), 3,75 Mio au plus.
 *  Une image qui dépasse est réduite par un canvas : en PNG, en JPEG si le PNG pèse plus de 3,75 Mio. Un PNG est
 *  toujours redessiné (le décodeur du principal, nativeImage, refuse certaines captures). Un GIF, un JPEG ou un WebP
 *  qui tient part tel quel. Une image que le navigateur ne lit pas : l'originale (le principal décide).
 *  Ne connaît pas : les pièces jointes, le pont. Utilisé par : app/panel (panel-app, piecesOf). */

// La borne du principal (IMAGE_MAX_INPUT, main/technicals/images) : au-delà, il refuse l'image.
const MAX_BYTES = 50 * 1024 * 1024;

// L'échelle d'une image de width × height : 1 si elle tient (côté et surface), sinon de quoi y tenir ; la même borne
// que le principal (main/technicals/images, imageScale).
export function fitScale(width: number, height: number): number {
  void width; void height;
  throw new Error('not implemented');
}

export async function imagePng(file: File): Promise<{ type: string; data: ArrayBuffer }> {
  if (file.type !== 'image/png') return { type: file.type, data: await file.arrayBuffer() };
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
    bitmap.close();
    const data = await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer();
    if (data.byteLength <= MAX_BYTES) return { type: 'image/png', data };
  } catch { /* l'originale */ }
  return { type: file.type, data: await file.arrayBuffer() };
}
