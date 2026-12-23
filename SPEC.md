# Whisper — spécification de comportement

Ce que l'appli fait, et ce qu'elle ne doit jamais faire. Court : le détail d'un
écran se lit dans l'en-tête de son fichier. Un changement de comportement met à
jour ce document et le [README](README.md).

## 1. L'idée

**VibeCoder est une fenêtre autour de Claude Code.** Claude Code fait le travail,
avec tous ses moyens : ses modes, ses sous-agents, ses questions, ses plans, ses
skills. L'appli ne pilote rien à sa place. Elle apporte ce qu'un terminal n'a
pas : lire une note mise en forme, répondre à un formulaire, voir l'état de
plusieurs agents, regarder une page, dicter, écouter.

Trois conséquences :

- une étape du travail est un **skill**, lu par l'agent quand il en a besoin,
  jamais un moteur de l'appli ;
- une vue qui manque est un **panneau**, une page web que l'agent écrit dans le
  dossier du projet, jamais un écran de plus dans l'appli ;
- ce que l'appli fait elle-même est mécanique et sans jeton : git, les
  worktrees, les processus, les fichiers.

## 2. Architecture

- **Principal** (`src/main`, un processus Node) : les agents (SDK de Claude Code),
  git, les processus, whisper, la voix, les réglages.
- **Page** (`src/renderer`, React) : une seule fenêtre. Elle ne parle au
  principal que par son **pont** (`src/preload/panel.ts`, `window.conv`), sur la
  liste fermée de `src/shared/bridge/channels.ts`.
- **Panneaux** : des cadres isolés dans la page, qui ne lui parlent que par
  messages.
- **Plugin** (`resources/vibecoder/plugin`) : les skills, les sous-agents et les
  panneaux livrés ; recopié dans `userData/vibecoder-plugin` à chaque lancement
  et donné à chaque Claude Code.

### Fichiers de données (`userData`, `~/.config/whisper-dictation` sous Linux)

| Fichier | Contenu |
|---|---|
| `config.json` | les réglages (§ 9) |
| `consigne-agents.md` | la consigne ajoutée à chaque agent, modifiable |
| `vibecoder-artifacts/<projet>/` | les artefacts d'un projet : documents, `a-faire.md`, `panels/` |
| `vibecoder-out/<agent>/` | les journaux des processus et des recettes d'un agent |
| `vibecoder-plugin/` | la copie du plugin livré |
| `metrics/metrics.json` | le relevé des coûts : des nombres et des noms, aucun message |
| `whisper/`, `pocket-tts/` | le modèle de dictée, la voix |
| `sons-a-retablir.json` | les applications dont le son reste à rétablir |
| `agents.log` | le journal des agents |

`<projet>` est le hachage du dossier git commun : un dépôt et ses worktrees
partagent le même dossier.

## 3. Dictée

- **Geste.** On **maintient** le micro d'un champ, on parle, on relâche. Bip aigu
  une fois le micro ouvert, bip grave au relâché. Au plus 5 minutes.
- **Où va le texte.** Dans la zone qui a le clavier, sinon dans le champ de la
  conversation. Rien ne part tout seul : on relit, puis on envoie.
- **Transcription.** `whisper-cli` en local, sur une seule ligne, délai 120 s.
  Moins de 0,4 s ou un silence : rien n'est envoyé à whisper, qui invente du
  texte sur du silence.
- **Modèle.** Absent au premier lancement, il est téléchargé (548 Mo) ;
  l'avancement est en tête de la fenêtre et dans les réglages.
- **Son des autres.** Au choix, le micro Discord et le son des autres
  applications sont coupés le temps de la dictée, puis rétablis. Un flux disparu
  entre-temps est rétabli au retour de son application. *Rétablir le son et le
  micro Discord* répare à la main.

## 4. Lecture à voix haute

*Écouter*, sous une réponse, lit son résumé (le bloc `<audio>` que la consigne
demande à l'agent), sinon son texte. Pocket TTS s'installe seul au premier usage,
en local, sur le processeur. La langue est détectée sur le texte entier. Pendant la
lecture, ce texte s'affiche sous la réponse, la phrase dite surlignée ; *Arrêter* ou
une dictée la coupe.

## 5. Les agents

- **Un agent = un dossier de projet**, avec son modèle, son effort, son mode et
  sa session. Ajouter un dossier jamais choisi demande de lui faire confiance.
- **Familles.** L'agent d'un worktree est l'enfant de celui du dossier principal :
  même couleur, rangé juste après lui.
- **Claude Code est celui de la machine** (`agentCommand`). Il reçoit le plugin, la
  consigne, une règle courte sur l'appli (`core/vibecoder/rule`), le dossier des
  artefacts et les outils de l'appli. Ses réglages (utilisateur, projet, local)
  restent les siens.
- **Un tour.** *Arrêter* l'interrompt ; après 5 s sans réponse, le processus est tué.
- **Écrire pendant un tour.** L'agent lit le message à sa prochaine étape, sinon il
  en fait son tour suivant, même arrêté. Tant qu'il ne l'a pas lu, le fil le dit et
  *Retirer* le remet dans le champ.
- **Question à part.** `/btw`, ou Ctrl+Entrée : l'agent répond sans s'interrompre,
  d'après la conversation et sans outil. La réponse se lit au bas du fil, jusqu'à ce
  qu'on la ferme ; la conversation n'en garde rien.
- **Tâches de fond.** Le processus d'un agent survit à la fin de son tour, et ce
  qu'il a lancé aussi. Le bloc *Tâches* les montre, avec la fin de leur sortie.
- **Attente.** Un agent attend pour une question, une autorisation, une réponse non
  lue ou un tour en échec : c'est écrit sous son nom, chaque motif à sa couleur.
  L'icône de l'appli les compte, une notification du système et un bip le disent une
  fois. L'agent affiché, fenêtre au premier plan, ne notifie pas.
- **Échec.** Un tour en échec dit pourquoi, dans le fil : la limite d'usage et
  l'heure où elle se libère, ou l'erreur de Claude Code. Le message envoyé reste
  affiché. Une conversation que Claude Code a effacée est remplacée par une neuve,
  et le message repart.
- **Conversation refroidie.** Après une heure sans échange, au-delà de 100 000
  jetons, l'appli dit ce que coûte la reprise et propose de compacter, ou de
  repartir à neuf, sur la note de la branche s'il y en a une.
- **Anciennes conversations** du dossier : on les lit, on les reprend.

### Demandes de l'agent

- **Autorisation** : pourquoi elle se pose, si Claude Code ou le garde-fou le
  dit ; ce qui va s'exécuter, en entier ; *Autoriser*, *Toujours* (pour la
  session), *Refuser*.
- **Questions** (AskUserQuestion) : un **formulaire**, toutes ses questions
  ensemble, chaque choix avec son explication et son aperçu, une réponse libre
  toujours possible, dictée comprise. Une question qui cite la note entre
  guillemets : *Voir dans la note* encadre le passage, sans perdre les réponses,
  et la note porte à cet endroit le numéro de la question, qui y ramène.
- **Plan** (ExitPlanMode) : le plan mis en forme ; approuvé, l'agent reprend son
  mode d'avant.

### Garde-fou

Vérifié avant chaque outil, quel que soit le mode, même automatique
(`core/vibecoder/guard`) :

- refusé : `git push --force` sans `--force-with-lease` ;
- demandé à l'utilisateur : fusionner une PR, publier ou supprimer une release,
  supprimer une branche ou un tag distant, supprimer un dépôt, modifier un test
  d'invariant que la branche n'a pas créé.

### Les outils que l'appli donne à l'agent

`screen` (ce que montre la fenêtre, avec les erreurs des panneaux et de la
disposition), `capture` (son image), `journal`, `log`, `guide` : sans autorisation. `process`
(lancer, arrêter, relancer une commande du projet) et `worktree` (ouvrir un autre
ticket à côté) : selon le mode de l'agent.

**Montrer du doigt** (`guide`). « Où est… ? », « montre-moi comment… » : l'agent
désigne les contrôles de la fenêtre, une étape à la fois. Un anneau entoure le
contrôle, une bulle l'explique, ce qui le cache s'ouvre ; l'agent ne clique jamais.
*Suivant* ou un clic sur le contrôle avance, Échap ferme. Les contrôles qu'il peut
montrer sont une liste fermée (`shared/guide`).

Il montre aussi un **passage de la note**, cité mot pour mot : sa rubrique s'ouvre,
l'anneau l'entoure. Un passage absent de la note est refusé ; s'il change pendant la
visite, la bulle le dit.

**Le journal d'une branche** (`journal`). Claude Code écrit tout dans ses
transcriptions, et les efface au bout de trente jours. L'appli en garde l'essentiel,
par branche, dans `journal/<branche>.jsonl` des artefacts : les demandes, les étapes,
les questions et leurs réponses, les commandes, les fichiers changés ou lus, les
échecs, de l'agent et de ses sous-agents. Les textes sont coupés. Le relevé se fait au
lancement, puis quand on ouvre le panneau *Journal* ou que l'agent le demande ; une
conversation en cours se lit à partir d'où l'on s'était arrêté. Au-delà de 2 Mo, les
lectures de fichiers partent, puis les plus anciens. L'agent en reçoit un résumé.

## 6. L'écran

- **Espaces**, à gauche : chaque projet et sa branche, ses worktrees dessous, ce que
  chaque agent fait ou attend, combien attendent. Clic : le montrer ; ⋯ ou clic
  droit : son menu. Ctrl+B les réduit aux robots, et ce choix reste.
- **En-tête** : la branche, avec ce qu'il y a à récupérer et à pousser (un clic montre
  *Branches*), *Chercher* (Ctrl+K), la conversation montrée ou non, les réglages.
- **Blocs** : *Conversation*, *Note*, *Artefacts*, *Branches*, *Tâches*,
  *Processus*, et les panneaux. Chacun se ferme, se rouvre, se déplace contre un
  bord et se redimensionne. La conversation ne se ferme pas.
- **Disposition.** Une par projet, dans `panels/layout.json` : l'utilisateur la
  change à la souris, l'agent en écrivant le fichier. Un fichier fautif garde la
  dernière bonne disposition et dit ce qui ne va pas.
- **Barre d'état** : le modèle, l'effort, le mode, le contexte occupé,
  les fichiers modifiés.
- **Raccourcis** : Ctrl+K chercher, Ctrl+N nouvel agent, Ctrl+Tab l'agent d'avant,
  Ctrl+J le prochain qui attend, Ctrl+B les espaces, Ctrl+1 à 9 un bloc, Ctrl + / − / 0 la taille du
  texte, Échap arrêter ou fermer.
- **Apparence** : sombre ou clair, jamais celle du système ; taille de 80 à 150 %.

Un texte coupé par « … » se lit en entier dans une bulle, au survol ou quand le clavier est
dessus. Une bande trop étroite pour ses onglets défile, un bord estompé du côté des autres.

### La note

Le `.md` de `docs/tickets/` que la branche change, nommé comme elle ou portant
son ticket ou sa version ; une note hors du projet (ignorée par git) compte si
elle est nommée comme la branche. Elle est mise en forme, ce qui a changé depuis
le dernier *Vu* est surligné, et elle se modifie sur place, sauf pendant un tour de
l'agent : *Enregistrer* est alors refusé.

Un passage ou une sélection se **cite** : 💬 le met dans le champ de la
conversation, pour en parler à l'agent.

### Les artefacts

Les documents du projet qui ne vont pas dans le dépôt. Markdown et texte
s'affichent, et se modifient par l'agent ou dans l'éditeur ; une page HTML ou un SVG s'affiche sans script ni
réseau ; images, PDF, sons et vidéos se montrent. Créer, renommer, déplacer,
dupliquer, déposer des fichiers, mettre à la corbeille, copier dans le projet.
Jamais d'écrasement : un nom pris reçoit un numéro.

### Les branches et les worktrees

Les opérations de l'appli, sans agent, une à la fois par agent : actualiser
(`git fetch`), tirer (avance rapide seulement), pousser, rebaser (un conflit annule
tout ; ce qui n'est pas commité est mis de côté, puis remis), changer de branche
(dossier propre, agent au repos), créer une branche ici ou dans un worktree avec
son agent, retirer un worktree sans modification.

Ce qu'il y a à récupérer et à pousser est compté d'après le dernier *Actualiser* ;
*Rebase* commence par récupérer. *Pull* et *Pousser* sont grisés sans rien à faire.

### Les processus

Les commandes qui lancent le projet, dans `<projet>/.vibecoder/project.json`, que
git ignore :

```json
{ "commands": [{ "name": "dev", "run": "npm run dev", "cwd": "web" }],
  "shell": ["bash", "-ic"], "prefix": "distrobox enter dev --",
  "setup": ["npm ci"],
  "worktree": { "create": "…", "remove": "…", "dir": "../projet-worktrees/{branch}" } }
```

`setup` prépare une copie neuve ; sans `worktree`, l'appli utilise `git worktree`.
Une commande ne tourne qu'à un endroit de la famille. Le skill `lancement` écrit ce
fichier.

## 7. Les panneaux

Un panneau est `panels/<nom>/index.html` dans le dossier des artefacts du projet,
avec `panel.json` (`{ "title", "titles": { "en" }, "reads" }`). L'agent l'écrit (skill `panneau`), la
fenêtre le montre aussitôt et le recharge à chaque changement.

Il reçoit `window.vibe` :

| | |
|---|---|
| `read(source)`, `watch(source, rappel)` | un fichier des artefacts déclaré dans `reads`, `app:metrics` ou `app:journal` (celui de la branche affichée) ; `{branch}` y vaut la branche affichée (`feat/x` → `feat-x`) |
| `save(état)` | son `state.json`, lisible par l'agent |
| `propose(texte)` | après un clic dans le panneau : un texte dans le champ, que l'utilisateur relit et envoie |
| `open(nom)` | un artefact, un bloc ou un autre panneau |
| `lang` | `fr` ou `en`, la langue de l'écran |

Le thème de l'appli arrive dans `data-theme` et les variables `--vc-*`. Une erreur
de son code s'affiche au-dessus de lui et se lit par l'outil `screen`. Un panneau qui
ne répond plus depuis une douzaine de secondes est arrêté, sans gêner les autres :
*Réessayer* le relance.

Livrés : **À faire** (la liste `a-faire.md` : un clic propose la demande),
**Invariants** (`invariants/<branche>.md` : les règles du ticket, leurs tests en
pseudo-code, leur état et leurs alertes), **Journal** (ce qui s'est passé sur la
branche, demande par demande) et **Métriques** (le coût de Claude Code sur la machine,
par projet, branche, skill et action, aux prix de l'API ; une bulle dit à quoi sert chaque
commande). Un panneau du même nom dans le projet les remplace.

## 8. Le parcours d'un ticket

Des skills que l'agent suit, ou que l'on lance au-dessus du champ. Aucun n'est
obligatoire ; un petit correctif s'en passe.

| Skill | Ce qu'il fait |
|---|---|
| `note` | la demande, même dictée, devient la note ; les questions passent par le formulaire |
| `conception` | un sous-agent au regard neuf vérifie la note ; ses remarques passent par le formulaire, puis il relit ce qui a changé, jusqu'à « rien de bloquant » ; la note n'est validée que par l'utilisateur |
| `forme` | les modules et leurs contrats, dans la note |
| `invariants` | les tests rouges de ce qui ne doit jamais arriver, lus en pseudo-code dans le panneau *Invariants* par un sous-agent qui ne les a pas écrits ; le code là, chaque règle est cassée exprès pour prouver que son test rougit |
| `coder` | le code, par vagues de sous-agents, chaque diff relu (Opus reprend après deux échecs), puis l'utilisateur teste |
| `revue` | la relecture par des sous-agents au contexte neuf, avec celle de Claude Code sur un changement risqué, puis un second passage sur les corrections |
| `audit` | proposé avant la livraison : un sous-agent au regard neuf compare le journal et le diff à la note ; oublis, hors périmètre, étapes sautées, échecs restés là |
| `livrer` | commits, PR, CI |
| `panneau`, `mesure`, `lancement` | une vue, un coût, les commandes du projet |

## 9. Réglages (`config.json`)

Changés dans la page des réglages, relus à chaque usage ; un champ vide y dit ce qui
vaut alors. Une valeur que la lecture refuserait n'est pas écrite ; une clé inconnue
reste, sans effet.

| Clé | Défaut | |
|---|---|---|
| `lang`, `vocabulary` | `fr`, `''` | dictée ; 300 caractères de vocabulaire |
| `sound`, `muteOthers`, `discordMute` | `true`, `false`, `false` | bips, coupures |
| `deviceId`, `deviceLabel` | `''` | le micro |
| `speakLang`, `speakVoices`, `speakVolume` | `auto`, estelle et jane, `1` | la voix |
| `vibeLang`, `agentLang` | `fr`, celle de l'écran | la langue de l'écran ; celle de ce qu'écrivent les agents (le réglage `language` de Claude Code), dès la prochaine demande |
| `vibeTheme`, `vibeZoom` | `dark`, `100` | l'apparence |
| `artifactTextMax` | 10 Mo | au-delà, un texte affiché est coupé |
| `agentCommand` | `''` → `claude` | ex. `distrobox enter dev -- claude` |
| `editorCommand`, `terminalCommand` | `''` → le premier trouvé | `{dir}` : le dossier |
| `vibeCommandPrefix` | `''` → la box de `agentCommand` | ce qui précède git et les commandes du projet |
| `agents`, `agentFolders`, `agentSelected`, `vibeSize` | | gérés par l'appli |

## 10. Cycle de vie

Une seule instance. Au lancement : l'agent affiché la dernière fois, la vérification
du modèle, le plugin recopié, le relevé des coûts. En quittant : le son rendu, les
agents interrompus (6 s au plus), les processus et la voix arrêtés.

## 11. Invariants

Ce que l'appli ne doit jamais faire. Chacun est tenu par un test de
`tests/invariants/`, ou par une règle de `tests/structure/`.

**Le texte et la page**

- **I-2** Rien n'est envoyé à un agent que ce que l'utilisateur a envoyé : le texte
  du champ, ses pièces jointes. Un panneau ne fait que proposer un texte.
- **I-3** Aucun canal « lis ce texte » ni « copie ce texte » : *Écouter* désigne une
  réponse par son rang.
- **I-20** Un message n'est accepté que de la fenêtre, sur ses propres canaux.
- **I-21** La page n'a pas accès à Node, ne navigue pas, n'ouvre aucune fenêtre. Un
  lien ne s'ouvre qu'en `http(s)`, dans le navigateur ; un fichier est montré dans
  le gestionnaire, jamais ouvert.
- **I-34** Un fichier de sortie lu est un de ceux que Claude Code a nommés, jamais
  un chemin venu de la page.
- **I-37** La page désigne un fichier, une branche, une commande par son rang ou son
  id du dernier relevé, jamais par un chemin ni un texte à lancer.

**Les panneaux**

- **I-60** Un panneau n'a aucun réseau, ne navigue pas, n'ouvre rien : sa politique
  de sécurité, son bac à sable et la fenêtre le lui refusent.
- **I-61** Il ne lit que les sources de son `panel.json`, sous le dossier des
  artefacts, sans suivre de lien ; il n'écrit que son `state.json`.

**Vie privée**

- **I-7** Rien ne quitte la machine, sauf ce qui va à un agent, git et le
  téléchargement des modèles.
- **I-9** Le micro n'est autorisé qu'à notre page, en audio seul.
- **I-62** Le relevé des coûts ne garde aucun message.
- **I-65** Le journal d'une branche ne garde aucun secret reconnaissable (jeton, mot de
  passe, clé), et ne perd pas les événements d'une transcription effacée : illisible, il
  n'est jamais remplacé.

**Son**

- **I-11** La fin d'une dictée rétablit toujours ce qui a été coupé, fermeture
  comprise.
- **I-12** On ne rétablit que ce que l'appli a coupé, sauf au dépannage demandé.

**Agents**

- **I-13** Une demande d'autorisation montre ce qui va s'exécuter, en entier et tel
  quel ; une coupure au-delà de 20 000 caractères est dite.
- **I-14** *Toujours* n'accorde que des règles, pour la session en cours.
- **I-15** Une réponse ne vaut que pour la demande affichée.
- **I-16** Un clic dans les 600 ms qui suivent une nouvelle demande est ignoré.
- **I-17** Aucune demande ne se perd : en file, l'une après l'autre.
- **I-64** Un message envoyé pendant un tour n'est jamais perdu sans le dire tant que
  l'appli tourne : lu, ou encore affiché.
- **I-22** Seules les conversations du dossier de l'agent s'ouvrent ou se
  reprennent.
- **I-23** Un nouveau dossier passe par la question de confiance.
- **I-33** Le processus d'un agent n'est fermé qu'à *Nouvelle session*, *Retirer*,
  *Reprendre*, à la sortie, ou pour être relancé.
- **I-63** Le garde-fou (§ 5) s'applique dans tous les modes.

**Disque et git**

- **I-27** Aucun programme n'est lancé par un shell, sauf les commandes que
  l'utilisateur a écrites dans le fichier du projet.
- **I-29** L'échec d'un service annexe ne bloque ni la dictée ni un agent.
- **I-32** *Ouvrir sur GitHub* n'ouvre que l'adresse du dépôt de l'agent.
- **I-39** Le relevé ne lance git qu'en lecture ; ce qui écrit part d'un clic, et
  n'écrase jamais ce qu'un autre a poussé.
- **I-40** Un fichier existant n'est jamais écrasé : ni un artefact, ni le fichier
  du projet, ni le relevé des coûts illisible.
- **I-41** Un agent enfant est la racine d'un worktree du même dépôt, et rien
  d'autre ; un worktree avec des modifications n'est jamais retiré.
- **I-42** Un processus du projet n'est lancé que par un clic ou par l'outil de
  l'agent, d'après le fichier du projet.

## 12. Paquets et CI

PR et `master` (Linux, Windows) : typage, tests, construction. Un tag `vX.Y.Z` crée
la release (AppImage, exe portable) ; `vX.Y.Z-rc.N`, une pré-version. L'exécutable
du SDK (230 Mo) n'est pas livré : Claude Code est celui de la machine.

## 13. Limites connues

- Windows : la dictée est essayée, les agents non.
- Un processus Claude Code par agent utilisé : quelques centaines de Mo chacun.
- Les tâches de fond d'un lancement précédent ne sont pas montrées.
- Le dossier d'un agent est supposé à la racine de son dépôt.
- Le journal des agents (`agents.log`) est en français. Les mots repères de `a-faire.md` et des fichiers
  d'invariants, et les trois rubriques de la note, aussi : l'écran les traduit, sauf dans la note.
- Une commande de lancement qui a son propre `--settings` perd ce fichier : l'appli passe le sien.
- Une commande du projet qui attend une réponse au clavier échoue : `yes | …`.
- L'appli tuée net laisse tourner les processus qu'elle a lancés.
- Les coûts viennent des transcriptions de Claude Code, aux prix de l'API : un
  abonnement se compte autrement, les proportions restent justes.
