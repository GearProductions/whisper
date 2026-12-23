/** say — le texte à montrer, dans la langue de l'écran, côté principal : menus,
 *  dialogues, messages et erreurs. Une seule langue à la fois pour tout le
 *  processus : setLang la pose, à chaque lecture des réglages. Ce qui s'adresse
 *  à l'agent, et le journal des agents, ne passent pas par ici.
 *  Ne connaît pas : les réglages. Utilisé par : app (settings : setLang), core. */
import type { VibeLang } from 'shared/bridge';

let lang: VibeLang = 'fr';

export const setLang = (next: VibeLang) => { lang = next; };
export const say = <T>(texts: Record<VibeLang, T>): T => texts[lang];
