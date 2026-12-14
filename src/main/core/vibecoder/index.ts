/** vibecoder — le métier de VibeCoder, sans Electron : la note, les tests, les
 *  fichiers désignés, les actions et leurs messages, le parcours, les courses
 *  (les actions qui courent à part), les sorties des skills, les fichiers par
 *  défaut, les validations, la note de référence du surlignage, le signal des courses sur le robot, les droits d'une course (sa liste,
 *  le contrôle de ses fichiers), son dossier temporaire, la validation des étapes et leur cascade, les fichiers qu'elles retiennent,
 *  ce qu'une réponse « Accepter » ajoute à la note validée, l'état du dossier de travail et de l'index d'avant et
 *  d'après une course, la liste À faire du projet (todo : a-faire.md lu et écrit sans le disque ; todo-issues : la liste tenue dans les issues
 *  GitHub et le fichier des issues lancées), les réponses qu'Express+ envoie seul (selfAnswers, de shared/self-answers),
 *  le prochain geste du moteur quand l'appli enchaîne les étapes (engine), la PR ouverte sans modèle (open-pr : ce qui
 *  l'empêche, son titre et son corps tirés de la note). Disque et git passés. */
export * from './accepted';
export * from './actions';
export * from './artifacts';
export * from './bounds';
export * from './case-marks';
export * from './defaults';
export * from './engine';
export * from './files';
export * from './journey';
export * from './marks';
export * from './note';
export * from './note-ref';
export * from './open-pr';
export * from './outputs';
export * from './place';
export * from './readings';
export * from './rights';
export * from './role';
export * from './runs';
export * from './run-tmp';
export { selfAnswers } from 'shared/self-answers';
export * from './sync';
export * from './signal';
export * from './step-checks';
export * from './test-files';
export * from './todo';
export * from './todo-issues';
export * from './validated';
export * from './vibe-mode';
export * from './work-state';
