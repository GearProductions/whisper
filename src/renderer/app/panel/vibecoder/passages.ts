/** passages — ce qui relie la note à ce qu'on en dit : le passage montré
 *  (quote : par une question du formulaire, ou par l'agent qui fait visiter), et
 *  les questions en cours, que la note numérote sur le passage qu'elles citent.
 *  Ne connaît pas : comment un passage se retrouve (core/vibecoder).
 *  Fourni par : panel-app. Lu par : note-view, components (questions-card). */
import { createContext } from 'react';

export type PassagesApi = {
  note: string | null;           // le texte de la note
  quote: string | null;          // le passage montré
  questions: string[];           // le texte des questions en attente, dans l'ordre
  show(quote: string | null): void;
  toQuestion(n: number): void;   // la question de ce rang (depuis 1)
};

export const Passages = createContext<PassagesApi>({ note: null, quote: null, questions: [], show() {}, toQuestion() {} });
