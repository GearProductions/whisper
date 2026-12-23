// passage : la ligne du bloc qui contient ce qu'on cite de la note, sans ses marques Markdown ; ce qu'une question cite.
import { expect, it } from 'vitest';
import { passageLine, quotedIn } from '../../passage';

const NOTE = `# Export en CSV

Le bouton **Exporter** écrit un fichier.

## Ce que ça fait

Un clic écrit [le fichier](https://x.fr) dans
le dossier choisi.

- [ ] L'en-tête est en français
- Les dates : \`2026-01-31\` → variant
  - jamais l'heure de la machine

| Colonne | Format |
|---|---|
| total | deux décimales |
`;
const line = (start: string) => NOTE.split('\n').findIndex((l) => l.trim().startsWith(start));

it('un passage retrouvé : ses marques, sa casse, ses blancs et ses apostrophes ne comptent pas', () => {
  expect(passageLine(NOTE, 'le bouton Exporter écrit')).toBe(line('Le bouton'));
  expect(passageLine(NOTE, '- [ ] L’en-tête est en français')).toBe(line('- [ ]'));
  expect(passageLine(NOTE, 'Les dates : `2026-01-31` → variant')).toBe(line('- Les dates'));
  expect(passageLine(NOTE, 'jamais l\'heure de la machine')).toBe(line('- jamais'));
  expect(passageLine(NOTE, '| total | deux décimales |')).toBe(line('| Colonne'));   // le tableau entier
  expect(passageLine(NOTE, 'écrit [le fichier](https://x.fr) dans le dossier')).toBe(line('Un clic'));   // à cheval sur deux lignes
});

it('un titre de rubrique avant la phrase qui en parle ; plusieurs blocs : le premier ; « … » : le plus long morceau', () => {
  const md = 'Voir « Ce que ça fait » plus bas.\n\n## Ce que ça fait\n\nTout.';
  expect(passageLine(md, 'Ce que ça fait')).toBe(2);
  expect(passageLine('- Exporter en CSV\n\n## Exporter en CSV\n', 'Exporter en CSV')).toBe(2);
  expect(passageLine('Garder le total des ventes.\n\n- le total\n', 'le total')).toBe(2);   // la ligne entière avant un bout de phrase
  expect(passageLine('Un CSV. Puis le reste.', 'Un CSV.')).toBe(0);                       // l'agent le cite : même court
  expect(passageLine(NOTE, 'L\'en-tête est en français\nLes dates')).toBe(line('- [ ]'));
  expect(passageLine(NOTE, 'L\'en-tête… jamais l\'heure de la machine')).toBe(line('- jamais'));
  expect(passageLine(NOTE, 'le fichier est chiffré')).toBeNull();
  expect(passageLine('', 'le fichier est chiffré')).toBeNull();
});

it('une question : le premier passage qu\'elle cite de la note, pas un mot ni une phrase d\'ailleurs', () => {
  expect(quotedIn(NOTE, 'On garde « total » ? « L’en-tête est en français » : et en anglais ?')).toBe('L’en-tête est en français');
  expect(quotedIn(NOTE, 'The note says "jamais l\'heure de la machine": why?')).toBe('jamais l\'heure de la machine');
  expect(quotedIn(NOTE, 'Le bouton Exporter écrit où ?')).toBeNull();
  expect(quotedIn('La conversation reste.', 'Masquer la « conversation » ?')).toBeNull();
  expect(quotedIn(NOTE, 'Dans « Ce que ça fait », « L\'en-tête est en français » : sûr ?')).toBe('L\'en-tête est en français');
  expect(quotedIn(NOTE, '« Ce que ça fait » : est-ce complet ?')).toBe('Ce que ça fait');
  expect(quotedIn(NOTE, 'Le signe « * » ? « L\'en-tête est en français » : sûr ?')).toBe('L\'en-tête est en français');
  expect(quotedIn('Garder ou non le total.', '« Oui… ou non… ? » : que répondre ?')).toBeNull();
  expect(quotedIn(NOTE, '« Le fichier est chiffré » : vraiment ?')).toBeNull();
  const nested = '- « Vu » fait de la note la référence\n- La marque « par lui »\n- La marque « par lui » : `by`\n';
  expect(quotedIn(nested, '« « Vu » fait de la note la référence » : et après ?')).toBe('« Vu » fait de la note la référence');
  expect(passageLine(nested, quotedIn(nested, '« La marque « par lui » : `by` » : pourquoi ?')!)).toBe(2);
});
