/** passages — ce qui relie la note à ce qu'on en dit : le passage montré
 *  (shown : par une question du formulaire, ou par l'agent qui fait visiter), et
 *  les questions en cours, que la note numérote sur le passage qu'elles citent.
 *  Ne connaît pas : comment un passage se retrouve (core/vibecoder).
 *  Fourni par : panel-app. Lu par : note-view, components (questions-card). */
import { createContext } from 'react';

export type Shown = { quote: string };   // un objet neuf à chaque demande : redemander le même passage y ramène
export type PassagesApi = {
  note: string | null;           // le texte de la note
  shown: Shown | null;           // le passage montré
  questions: string[];           // le texte des questions en attente, dans l'ordre
  show(quote: string): void;
  toQuestion(n: number): void;   // la question de ce rang (depuis 1)
};

export const Passages = createContext<PassagesApi>({ note: null, shown: null, questions: [], show() {}, toQuestion() {} });
