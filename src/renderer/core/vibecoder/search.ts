/** search — la recherche de la palette et des branches : chaque mot de la
 *  requête dans l'un des champs, sans casse ni accents ; une requête vide : tout.
 *  Utilisé par : core/switcher (palette), app/panel/vibecoder (branches-view). */
import { plain } from 'helpers';

export const searchMatch = (query: string, ...fields: string[]) => {
  const hay = plain(fields.join(' '));
  return plain(query).split(/\s+/).filter(Boolean).every((word) => hay.includes(word));
};
