# VibeCoder — les réglages

Ce dossier, `userData/vibecoder/` (`~/.config/whisper-dictation/vibecoder/`
sous Linux, `%APPDATA%\whisper-dictation\vibecoder\` sous Windows ; menu
*⚙ Réglages* de l'en-tête : *Agents Claude Code → Dossier de VibeCoder*), contient tout ce que
VibeCoder fait dire aux agents : ses boutons et ses skills. L'appli l'écrit au
premier usage, d'après sa copie d'origine.

**Un fichier modifié n'est jamais remplacé ; supprimez-le pour retrouver la
version d'origine.** Un fichier jamais modifié suit les mises à jour de
l'appli.

## Les fichiers

| Fichier | Rôle |
|---|---|
| `actions.fr.json`, `actions.en.json` | les boutons, dans l'ordre d'affichage, pour chaque langue de l'écran (*FR* / *EN*) |
| `commands.json` | la table des commandes de VibeCoder (nom, arguments, réponse, ouverte ou non aux agents) : ce que lit la commande `vibecoder` pour `commands` et `schema` |
| `plugin/.claude-plugin/plugin.json` | le plugin `vibecoder` que l'appli donne à Claude Code |
| `plugin/bin/vibecoder.mjs`, `plugin/bin/cli.mjs` | la commande `vibecoder`, que les skills appellent (`node "${CLAUDE_SKILL_DIR}/../../bin/vibecoder.mjs" …`) : un client du socket de l'appli, en JS lancé par node, sans construction ; `cli.mjs` en est le pur (la ligne de commande, la réponse). Lien dans `~/.local/bin` : voir le README du dépôt |
| `plugin/skills/<nom>/SKILL.md` | un skill : son modèle, son effort, ses instructions |
| `plugin/skills/<nom>--<modèle>/SKILL.md` | une variante générée d'un skill, sur un autre modèle (voir plus bas) : réécrite à chaque démarrage |
| `projets/<dossier>.json` | l'ancien fichier du projet d'un dossier, d'avant la 0.12.0 : recopié dans `.vibecoder/project.json` du dossier (voir plus bas), gardé, sans effet ensuite |
| `README.md` | ce fichier |

## Les boutons : `actions.<langue>.json`

Un tableau, dans l'ordre d'affichage. Chaque bouton :

| Champ | Contenu |
|---|---|
| `id` | identifiant unique, le même dans les deux langues ; ceux livrés sont **fixes** (voir plus bas) |
| `flow` | `create` (*Créer*), `review` (*Relire*) ou `both` |
| `step` | l'étape où il apparaît : `note`, `forme`, `invariants`, `modules`, `revue`, `pr` ; `null` : partout |
| `kind` | `send` : envoyé aussitôt à l'agent ; `prefill` : préparé dans le champ, à compléter puis envoyer |
| `needs` | `text` : il exige le texte de son champ — celui de son étape, ou celui de la conversation sans étape (vide : le bouton le demande) ; sinon `none` |
| `reads` | `true` : l'action ne fait que lire (relectures, vérifications…) ; absent : elle modifie la branche (le cas sûr pour un bouton ajouté) |
| `label` | le libellé : court, un verbe |
| `hint` | l'aide : une phrase, ce que ça fait et ce que ça coûte si c'est notable |
| `text` | le message, avec ses variables (`\n` pour aller à la ligne) |

Un bouton envoie un message écrit comme s'il avait été tapé : un skill
`/vibecoder:<nom>` et ses arguments, ou du texte. Celui d'une étape (`step`
renseigné) part dans **sa propre conversation**, à côté de celle de l'agent :
on la suit dans l'onglet *Actions*, on peut l'arrêter, puis garder ce qu'elle a
écrit ou l'annuler. Les autres (`vibe`, `guide`, `ask`, `propose-run`,
`new-request`) vont à la conversation, dans le fil.

Une action qui modifie la branche attend toute autre action en cours ; une
lecture (`reads`) n'attend qu'une modification, et les lectures tournent
ensemble. Le bouton qui doit attendre est grisé, avec la raison ; celui qui
n'a pas encore de sens (pas de note, pas de commit préparé, pas de PR…)
n'est pas affiché.

La conversation (l'orchestrateur, skill `actions`) suit et commande les
actions par la commande `vibecoder` (`plugin/bin/`), qui parle à l'appli par son
socket : plus de fichier de `{{out}}`.

| Commande | Rôle |
|---|---|
| `vibecoder status`, `run list` | l'état : l'étape, ce qui court ; les courses (`state` : `running`, `asking`, `stopped` — arrêtée, à garder ou annuler —, `done` — son tour fini et plus de tâche de fond, sans limite de temps —, `failed`, `kept`, `undone`), puis les demandes en attente (`queued`, avec `by`) |
| `vibecoder run start <id> [clé=valeur…]` | demande de lancement, avec ses arguments (`text`, `module`, `commit`, `file`, `pr`, `check`, `model`, `effort`, `answers`) |
| `vibecoder run stop <id>` | demande d'arrêt |
| `vibecoder run wait <id>` | garde la connexion jusqu'à la fin de la course (un robot n'en a pas besoin pour être réveillé : l'avis de fin de l'appli le fait ; un agent extérieur le lance en tâche de fond) |

Un lancement qui doit attendre une autre action est mis en attente : la commande
répond aussitôt `{ queued: true, by }` (code de sortie 0), et l'appli le lance
d'elle-même dès que la voie est libre. À la fin de chaque action, la conversation
reçoit une ligne « VibeCoder : « <libellé> » … » (pas pour une action arrêtée). Une
demande que l'appli ne lance ni ne met en attente (inconnue, pas proposée, déjà
en cours, argument invalide, ou le moteur arrêté par l'utilisateur ou à une pause : tout lancement,
jusqu'au repos) est refusée tout de suite : la commande sort en 1 avec la raison ;
un argument que l'action ne lit pas (ou un modèle ou un effort qu'elle ne propose
pas) ne la fait pas refuser : elle part, et la réponse dit « arguments ignorés :
<noms> ». (Les fichiers `actions.json`, `actions/<id>.start`, `.stop` et
`run/<nom>.stop`, `.restart` de l'ancienne boîte aux lettres ne sont plus lus.)

**Ce qui se personnalise : `label`, `hint` et `text`** (le libellé, l'aide, le
message). Les `id` livrés sont un contrat : l'écran et le parcours s'appuient
sur eux (l'action mise en avant de l'étape en cours, les boutons propres à une vue : *✓ Commiter*,
*Relire le diff* d'un module, *Publier la revue*…) ; un `id` changé est un
bouton retiré suivi d'un bouton ajouté. `ponytail` n'a pas de bouton : `checks`
(skill `verifier`) la demande ; `align` n'a pas de bouton : en *Créer*, `invariants` le suit une fois ; en *Relire*, *Préparer la revue* le lance avec les autres lectures. `align` n'a plus
`reads` : en *Créer* il corrige les tests (la branche change, 3 tours au plus), mais
seulement les fichiers de tests d'invariants que la branche crée : l'appli lui refuse
d'écrire dans ceux d'avant la branche, et fait échouer la course (en effaçant `align.md`)
si l'un d'eux a changé à sa fin ; en *Relire* il liste sans rien corriger, et écrit aussi `liens.md` (quel test garde quelle ligne, tests d'avant la branche compris) dans le dossier de sorties seulement, rien dans la branche. `design-check` (flow `create`, étape
`note`, `reads`, skill `conception`) est la vérification de conception de la note :
une seule passe, elle n'écrit que des suggestions à la suite de `questions.md`,
jamais la note, et ne la valide jamais : c'est *Vérifier* (l'ancien *Revérifier*) qui la
lance, à volonté ; sa fin retient seulement si elle n'a rien trouvé, et sans rien de bloquant
l'écran propose *Valider la note*, geste de l'utilisateur qui lance le moteur (la première
validation ; une revalidation en cours de parcours ne le relance que s'il enchaînait quand
la note a changé, sinon *Reprendre*). Proposée à
l'étape Note dès que la note est rédigée.
`prove` (flow `create`, étape `modules`, `reads`, skill `prouver`, entre `modules` et
`commit-modules`) est la preuve des invariants par mutation : pour chaque ligne
« → invariant » de la note, une copie du code hors du dossier de travail, la règle
cassée, le test relancé seul, qui doit échouer. Elle écrit `preuve.md` (voir plus bas)
et ne modifie rien dans le projet : son `reads` lui ferme l'écriture, et l'appli
compare le dossier de travail et l'index à ceux de son départ, la course échoue et
efface `preuve.md` à la moindre différence. Masquée sans ligne « → invariant ».
`express-fix` (flow `create`, sans étape ni bouton, `text` requis, skill `correctif`)
est le correctif express : l'agent la lance par la CLI quand l'utilisateur demande
un petit changement sans note. Seulement depuis la base, rien en cours, le moteur
arrêté (grisée avec sa raison sinon, la CLI la dit) : une branche neuve, un test
rouge d'abord, le code, les vérifications du projet, la PR. Ses étapes (*Test*,
*Code*, *Vérifications*, *PR*) sont dites par `TodoWrite` et deviennent l'étape de
sa course ; comme `align`, l'appli lui refuse d'écrire dans les tests d'invariants
d'avant la branche et fait échouer la course si l'un d'eux a changé. Ses droits :
`git switch -c`, `git add`, `git commit -m`, `git push -u origin HEAD`,
`gh pr create` ; jamais de fusion. Les skills de VibeCoder reçoivent toujours d'abord
`{{lang}} {{out}}`, puis, pour ceux dont le gabarit les passe, leurs arguments nommés
`note=<chemin>` et `base=<réf>` (voir *Les variables*). Le bouton `guide` n'apparaît que si le skill `gear-guide`
existe (dans le projet ou chez l'utilisateur).

Dix-neuf boutons ont aussi une voie **directe**, sans agent : `commit`,
`publish`, `load-pr`, `base`, `pr-here`, `pr-worktree`, `remove-worktree`,
`stash`, `unload-pr`, `new-here`, `new-worktree`, `switch-branch`, `pull`,
`rebase`, `push`, `fetch`, `request-review`, `copy-artifact` et `add-artifact`. Le bouton « direct »
lance lui-même des commandes fixes (`git commit -F`, `gh pr review`, `gh pr
view` puis `git fetch origin <tête>` (la PR se relit dans le dossier de
l'agent), `git switch` / `pull --ff-only` / `branch -d` si la PR est
fusionnée et le dossier sans modifications ; *Changer de branche* : `git
fetch` et `git switch` de la branche de la PR ; *Aller sur la branche* :
`git switch` d'une branche locale ; *Créer ici* : `git switch -c` de la
branche d'une nouvelle demande, ou du nom saisi depuis le départ choisi ;
*Revenir sur la branche principale* : `git switch` de la branche
principale ; ces quatre-là, le dossier sans modifications ; *Mettre de
côté* : `git stash push -u`, rien d'autre ; *Pull* : `git pull --ff-only
--autostash` ; *Rebase* : `git rebase --autostash <sur>`, et `git rebase
--abort` aussitôt s'il échoue ; *Pousser* : `git push --force-with-lease`,
jamais `--force` ; *Actualiser* : `git fetch origin`, seulement à son
clic ; *Copier dans le projet* (panneau *Artefacts*) : copie l'artefact
affiché dans le dossier choisi dans une boîte de dialogue, un fichier du
même nom remplacé seulement si vous l'acceptez), écrites dans l'appli et inscrites
dans `direct.log` des sorties, ou la recette du fichier du projet (*Dans un
nouveau worktree*, *Retirer le worktree* ; voir plus bas, `recipe.log` ; la
PR d'un worktree retiré perd aussi sa branche `pr-<n>`, `git branch -D`) ;
leur `text` reste le message du petit *via* à côté (le skill ou le message,
dans la conversation). Personnaliser leur `text` ne change donc que le
*via*. `remove-worktree`, `stash`, `unload-pr`, `new-here`,
`new-worktree`, `switch-branch`, `pull`, `rebase`, `push`, `fetch`, `request-review`,
`copy-artifact` et `add-artifact` n'ont pas de *via* : seule l'appli les fait. Les actions de branche sont
dans la vue des branches, qu'ouvre la branche de l'en-tête (*Pull*,
*Rebase*, *Pousser* : à côté d'elle).

### Les variables

Liste fermée : une variable inconnue fait refuser l'action. Seuls `{{text}}`,
`{{answers}}` et `{{draft}}`, écrits par vous, sont libres : toute autre valeur
qui contiendrait un saut de ligne (un chemin de fichier piégé…) refuse aussi
l'action.

| Variable | Valeur |
|---|---|
| `{{text}}` | le texte de la demande (à l'écran : celui du champ de la conversation, jamais pour Poser la forme ni Écrire les invariants ; par la CLI : celui qu'elle passe) ; requis quand `needs` vaut `text`, sinon il peut être vide ; 20 000 caractères au plus |
| `{{out}}` | le dossier de sorties de l'agent : `userData/vibecoder-out/<agent>` |
| `{{lang}}` | `fr` ou `en` |
| `{{branch}}`, `{{base}}` | la branche et sa base (il faut un dépôt git) |
| `{{note}}` | le chemin de la note du ticket (il en faut une) |
| `{{ref}}` | `WORKTREE` (*Créer*) ou `HEAD` (*Relire* : la PR est la branche du dossier) |
| `{{files}}` | les tests d'invariants pas encore lus : `chemin@blob`, séparés par des espaces (il en faut un) |
| `{{module}}` | le module choisi, sinon le premier pas commencé (un fichier a changé depuis son squelette) : `chemin — contrat` |
| `{{commit}}` | le commit choisi parmi ceux de la branche ; sans choix : `WORKTREE` (les changements en cours) |
| `{{pr}}` | le numéro de la PR choisie, sinon celui de la PR de la branche |
| `{{answers}}` | les réponses aux questions ouvertes, une par ligne : « 1. … » |
| `{{verdict}}` | `approve`, `comment` ou `request-changes` |
| `{{draft}}` | le brouillon de revue : une ligne « - [cible] texte » par remarque (il en faut une) |
| `{{check}}` | le rang d'une vérification de `checks.json` (*Relancer* sur l'une d'elles) ; sans choix : `*` (toutes) |
| `{{quote}}` | (`prefill` seulement) ce qu'on cite |
| `{{prefix}}` | le préfixe des commandes du projet vu de l'agent (sans la box où il tourne déjà) ; peut être vide |

**La note et la base, données aux skills.** L'appli sait déjà le chemin de la
note et la branche de base : les gabarits livrés les passent par des arguments
nommés, juste après `{{out}}`, au lieu que chaque skill les cherche
(`/vibecoder:forme {{lang}} {{out}} note={{note}} {{text}}`). `note={{note}}` :
*Vérifier la conception*, *Poser la forme*, *Écrire les invariants (rouges)*,
*Reprendre* (`vibe`), *Générer les modules* et *Prouver les invariants* (les actions qui n'ont pas de sens sans note : un
gabarit qui porte `{{note}}` est refusé quand il n'y en a pas, donc *Rédiger la
note* et toute action lancée sans note ne le portent pas et gardent la recherche
du skill). `base={{base}}` : *Générer les modules* et *Prouver les invariants* (avec `note=`, dans cet ordre),
*Générer ce module*, *Commiter les modules*, *Vérifier l'alignement*, *Préparer
le commit*, *Relire le diff*, *Ponytail review*, *Replier les fixups*, *Plan de
test à l'écran* et *Valider la feature*. Un skill qui reçoit `note=` ou `base=`
ne cherche pas ; lancé à la main, ou par un gabarit que vous avez retouché sans
ces arguments, il cherche comme avant. Un `actions.<langue>.json` modifié n'est
jamais remplacé : ses gabarits ne passent donc pas ces valeurs, et les skills les
cherchent. Les arguments libres (`{{text}}`, `{{prefix}}`, le module, le commit,
la référence) viennent après les arguments nommés.

### Ajouter un bouton

1. Ajoutez une entrée, à la place voulue, dans `actions.fr.json` **et** dans
   `actions.en.json`, avec le même `id`.
2. S'il appelle un nouveau skill : créez `plugin/skills/<nom>/SKILL.md` (en-tête
   ci-dessous), et appelez-le par `/vibecoder:<nom> {{lang}} {{out}} …`.

```json
{
  "id": "lint",
  "flow": "create",
  "step": "revue",
  "kind": "send",
  "needs": "none",
  "label": "Corriger le lint",
  "hint": "L'agent lance le lint du projet et en corrige les erreurs, en fixups.",
  "text": "Lance le lint du projet et corrige ses erreurs, chacune en fixup du commit qui possède le code."
}
```

Pour retirer un bouton : supprimez son entrée ; il disparaît de l'écran (et
n'est plus mis en avant). Un fichier vide (`[]`) : aucun
bouton ; un fichier illisible : les boutons d'origine.

## Les skills : `plugin/skills/<nom>/SKILL.md`

Ils arrivent dans Claude Code comme le plugin `vibecoder` : chacun s'appelle
`/vibecoder:<nom>`. Avec `disable-model-invocation: true`, seul un bouton (ou
vous, en tapant la commande) les lance : ils ne coûtent rien tant qu'on ne les
appelle pas. Ils suivent les skills du projet quand ils existent
(`gear-prompt-specs-to-feature-note`, `gear-commit-message`, `gear-fix-up`,
`ponytail`, `ponytail-review`), pas ceux de l'utilisateur (une action ne charge que
les réglages du projet), sinon le guide du dépôt
(`docs/dev_guide/`), sinon leurs propres règles.

L'en-tête d'un skill :

```yaml
---
name: relire
description: "Une phrase : ce que fait le skill."
argument-hint: "<lang> <out> <commit | WORKTREE>"
disable-model-invocation: true
model: opus
effort: high
allowed-tools: "Read, Glob, Grep, Write"
---
```

| Ligne | Effet |
|---|---|
| `context: fork` | le skill tourne dans un sous-contexte, sans relire la conversation : son coût ne dépend pas de la longueur de celle-ci ; sans cette ligne, il tourne dans la conversation. Réservé aux skills envoyés à la conversation de l'agent (`charger-pr`, `nouvelle-demande`, `lancement`) : un bouton d'étape part déjà dans sa propre conversation, ses skills ne l'ont pas |
| `model` | `haiku`, `sonnet` ou `opus` ; sans cette ligne, le modèle de l'agent |
| `effort` | `low`, `medium`, `high`, `xhigh` ou `max` ; sans cette ligne, celui de l'agent |
| `allowed-tools` | les **outils** de l'action, plus `Bash` entier (elle ne demande jamais) ; une règle `Bash(…)` n'y sert qu'à rouvrir une commande de la liste de refus (`git push`, `git commit`, `gh pr create`… : voir le README principal ; `git push --force`, `-f` et `git commit --amend` restent refusés quoi que le skill ouvre) ; un refus ne la fait pas échouer ; elle n'écrit jamais `AGENTS.md`, `package.json`, `.claude/`, `.git/` ni `.husky/` |

### Changer le modèle ou l'effort d'un skill

Modifiez les lignes `model:` et `effort:` de son en-tête. Le bouton affiche qui
travaille d'après elles (« haiku », « opus · élevé »… ou « agent » sans
`model`). Un bouton d'étape part dans sa propre course, qui prend ce modèle et
cet effort, que le skill ait `context: fork` ou non. Un skill envoyé à la
conversation de l'agent (`vibe`, `actions`, `processus`, `mesure`…) garde le modèle de
l'agent : changer de modèle en cours de conversation en perd le cache. `note`
et `forme` restent sans `model` : *Envoyer les réponses* reprend la
conversation de la note.

### Un modèle plus léger (ou plus fort) pour une étape

Un bouton dont le skill fixe son modèle (`haiku`, `sonnet` ou `opus`) propose
d'en choisir un autre, le conseillé (celui de l'en-tête) d'abord, s'il part
dans sa propre course (un bouton d'étape) ou si le skill tourne en
sous-contexte (`context: fork`) ; envoyé sans sous-contexte à la conversation
de l'agent, il garde le modèle de l'agent. Pour cela, VibeCoder écrit à chaque
démarrage, à côté de chaque skill `<nom>` qui fixe son modèle, avec ou sans
`context: fork`, une variante par autre modèle :
`plugin/skills/<nom>--<modèle>/SKILL.md` — même en-tête (`context: fork`
seulement si le skill l'a : `modules--sonnet` lance encore ses sous-agents),
ce modèle, son effort par défaut (haiku `low`, sonnet `medium`, opus
`high`), et un corps qui suit `<nom>/SKILL.md`. Ces variantes sont
**générées** : réécrites à chaque démarrage, ne les modifiez pas (modifiez le
skill lui-même) ; les noms finissant par `--haiku`, `--sonnet` ou `--opus`, suivis ou non d'un `--<effort>`, leur sont réservés. Jamais Fable.

**L'effort**, lui, se choisit aussi sur le bouton, à côté du modèle, pour toute
action dont le skill fixe son modèle : la liste du menu de l'agent. Sans choix,
rien ne change : l'effort de l'en-tête du skill, ou celui de la variante du
modèle choisi. Le choix vaut pour cette action tant qu'on reste sur cet agent.

### Langue

Tout ce qui touche au code est en anglais, quel que soit *FR* / *EN* : le
pseudo-code des invariants (et ses `Edge cases:`, `Guarantees:`, `Warning:`),
les relectures de diff et de code, la ponytail review, la CI,
l'alignement, les vérifications, les réponses techniques ; les messages de
commit et de PR suivent la convention du projet. Dans la langue choisie : la
note, les questions ouvertes, le plan de test à l'écran, la relecture de la
note.

Si vous modifiez ce qu'un skill écrit dans `{{out}}`, gardez le nom et le
format du fichier : VibeCoder ne lit ses sorties que sous ces noms. Chaque ligne
de `align.md` (en tête de chaque titre `##`), `ponytail.md` (après l'adresse
`<fichier>:L<ligne>`, qui reste en tête), `review.md`, `ci.md` et du `detail` de
chaque item de `checks.json` (le créateur seulement) porte `[toi]` (une décision de
l'utilisateur : un changement de contrat) ou `[agent]` (le reste) ; `vibe` ne
s'arrête que sur `[toi]` (et aux pauses de son rythme). `preuve.md` : une rubrique `##`
par ligne « → invariant » de la note, `[prouvé]` (`[proved]`) et son mutant, ou `[toi]` et
sa raison (une rubrique sans étiquette connue compte pour pas prouvée) ; sans ligne :
« Rien à prouver. ». L'étape Modules n'est pas faite sans une preuve qui passe.

« conversation » : sans sous-contexte, là où le bouton l'envoie — la
conversation propre à l'action pour un bouton d'étape, celle de l'agent
sinon.

| Skill | Où | Modèle · effort | Écrit dans `{{out}}` |
|---|---|---|---|
| `note` | conversation | agent | `questions.md` |
| `conception` | conversation | opus · high | `questions.md` (ses suggestions à la suite ; ne modifie jamais la note ; lecture, `git` en lecture et `Write` pour ce fichier seul ; ne la valide jamais : lancée par *Vérifier*, à volonté) |
| `forme` | conversation | agent | — (les squelettes dans le code, avec les signatures typées, puis la forme dans la note, en prose : sans signatures ; `note=<chemin>` reçu, sinon cherché) |
| `invariants` | conversation | opus · high | `align.md` (suit `aligner` une fois : il corrige les tests lui-même) |
| `lire-invariants` | conversation | sonnet · medium | `invariants/<blob>.md` |
| `aligner` | conversation | opus · high | `align.md`, et `liens.md` (quel test garde quelle ligne « → invariant » : c'est ce qui range les tests sous leur règle à l'écran) (les invariants seuls : corrige les tests, 3 tours, seulement les fichiers de tests d'invariants que la branche crée, l'appli lui refuse les autres ; lit `preuve.md` s'il existe ; relecteur, `HEAD` : une liste, rien de corrigé, et `liens.md` dans le dossier de sorties seulement) |
| `prouver` | conversation | opus · high | `preuve.md` (en lecture : une rubrique par ligne « → invariant », `## [prouvé]` et son mutant ou `## [toi]` et sa raison, « Rien à prouver. » sans ligne ; sa copie du code dans son dossier temporaire, aucune commande git qui écrit ; `note=` et `base=` reçus) |
| `module` | conversation | opus · high | — (la boucle de `modules` pour un seul module, `developpeur` sonnet · high ; plus de `review-diff` en seconde course) |
| `modules` | conversation | opus · high, `developpeur` sonnet · high (opus au second échec) : un seul agent pour au plus 4 modules de code, sans compter ceux qui n'ont pas de variants, sinon des sous-agents en vagues parallèles | — (ne commite pas ; son contrôle de chaque diff est une lecture de conformité, les défauts sont ceux de `ponytail` ; `note=` et `base=` reçus, sinon cherchés) |
| `commiter-modules` | conversation | sonnet · medium | — (un module, ou tous ceux qui ont des changements : un commit chacun, un fixup pour un module déjà commité ; historique simple : un seul commit pour tout le code, ses fichiers hors Forme nommés dans la réponse, puis des commits ordinaires ; son message, `commit-message.txt`, écrit à neuf à chaque commit — l'appli l'efface au départ ; `base=` reçu) |
| `relire` | conversation | opus · high | `review.md` |
| `commit-preparer` | conversation | sonnet · low | `commit.md` (un fichier déjà commité : un fixup ; historique simple : un commit ordinaire ; `base=` reçu) |
| `commit` | conversation | haiku · low | (l'appli efface `commit.md` à la fin de la course si le commit est passé) |
| `verifier` | conversation | haiku · low | `checks.json` (la ponytail review est lancée par l'appli, pas par lui) |
| `ponytail` | conversation | opus · high | `ponytail.md` |
| `appliquer-revue` | conversation | sonnet · high | `ponytail-applied.json` (chaque remarque en fixup du commit qui possède le code ; historique simple : un commit ordinaire « revue : … », son droit `git commit -m` en plus) |
| `fixups` | conversation | sonnet · medium | — (historique simple : « Rien à replier » sans commit `fixup!`, sinon le repli habituel ; `base=` reçu) |
| `ci` | conversation | sonnet · medium | `ci.md` (lancé seulement sur une CI rouge de gh, une fois par commit de tête de la PR) |
| `base` | conversation | haiku · low | — |
| `charger-pr` | sous-contexte | haiku · low | `pr-<n>.json` |
| `relire-note` | conversation | opus · high | `pr-<n>-note.md` |
| `relire-commits` | conversation | opus · high | `pr-<n>-commits.md` (la relecture du code, en une seule passe sur tout le diff de la PR, l'action `review-commits` : un titre `##` par constat, ou une ligne sans titre s'il n'y en a pas ; rien sur l'histoire des commits) |
| `ecran` | conversation | sonnet · medium | `ecran.md` |
| `publier-revue` | conversation | haiku · low | `pr-<n>-review.json` |
| `correctif` | conversation | agent | — (l'action `express-fix`, sans note ni Forme : depuis la base, une branche neuve, un test rouge d'abord, le code, les vérifications, la PR ; ses étapes par `TodoWrite` ; `base=` reçu ; jamais un test protégé, fusionner, pousser en force ni `--amend`) |
| `vibe` | conversation | agent ; le moteur des trois rythmes (à l'écran, le bouton *Arrêter* / *Reprendre*) : lancé seul ou repris, il reprend à la première étape pas faite et enchaîne les actions (historique simple : saute *Replier les fixups*) ; un refus `halted` (arrêté, ou une pause tenue) : il dit où il en est et quoi regarder, puis rend la main ; ne valide ni la Forme ni les invariants (l'appli le fait), valide les modules une fois la preuve passée, jamais la note ; `note=` reçu | `vibecoder run start <id>` |
| `actions` | conversation (l'agent l'appelle de lui-même) | agent | `vibecoder run start`, `run stop`, `run wait`, `run list` |
| `nouvelle-demande` | sous-contexte | haiku · low | `new-request.json` (`{ "branch" }` : le nom proposé pour la branche d'une nouvelle demande, ou de *Rédiger la note* sur la branche principale ; l'appli le montre prérempli, l'utilisateur le valide ou le change, puis la crée ici ou dans un worktree ; la demande n'y est pas) |
| `lancement` | sous-contexte | haiku · low | `lancement.json` (les commandes ; `setup` et `worktree`, une seule fois par projet) |
| `processus` | conversation (l'agent l'appelle de lui-même) | agent | `vibecoder proc list`, `proc logs`, `proc stop`, `proc restart` |
| `artefact` | conversation (l'agent l'appelle de lui-même, sans bouton ; aussi par « / ») | agent | `<artefacts>/<nom>` (un fichier par artefact, montré dans le panneau *Artefacts* ; jamais le projet) |
| `mesure` | conversation (« / » ou l'agent, sans bouton) | agent | `<artefacts>/rapport/gains.html` (coût et temps par branche et par action, d'après les transcriptions de Claude Code, lues seulement ; l'écart à la médiane des branches de `rapport/references.txt`, écrit à la main, jamais par le skill ; rien d'autre n'est écrit) |

**L'historique, choix du projet.** Par défaut (sans réglage) : un commit par module,
les corrections en fixups du commit qui possède le code, repliés avant la PR. Les skills
de commit (`commiter-modules`, `commit-preparer`, `appliquer-revue`, `fixups`, `vibe`)
cherchent dans la convention de commit du projet (`AGENTS.md`, `CLAUDE.md`, déjà dans leur contexte) les mots
« Historique simple » (« Simple history » dans un projet en anglais) : ils passent alors à un
seul commit pour le code de tous les modules, puis des commits ordinaires, jamais un fixup.
Rien dans l'appli ni dans `.vibecoder/project.json` : le mot est dans le dépôt, partagé par
l'équipe. Le parcours de l'écran convient aux deux. La PR (*Valider la feature*, `pr`) n'a plus de skill : l'appli la fait seule, sans modèle, et lit ces mêmes mots (`AGENTS.md`, `CLAUDE.md` à `HEAD`) pour savoir si des fixups doivent être repliés.

`<artefacts>` : `userData/vibecoder-artifacts/<projet>/`, **un seul dossier par
projet** — le dépôt, ses worktrees et leurs robots y lisent et y écrivent les
mêmes fichiers (deux robots qui écrivent le même nom écrivent le même fichier) ;
Claude Code le reçoit en dossier supplémentaire. Retirer un agent, un robot ou
un worktree n'y touche pas. Un dossier hors git est son propre projet.

`checks.json` : `{"items":[{"name","ok","level","detail"}],"time"}`, un
élément par commande ; `level` vaut `ok`, `warning` (des avertissements
seulement : la vérification passe, en orange à l'écran) ou `error` (`ok` :
`false` pour `error` seulement). Un fichier sans `level` se lit d'après `ok`.
`verifier` reçoit `{{lang}} {{out}} {{check}} {{prefix}}` et lance chaque commande
derrière ce préfixe (vide : telle quelle) ; `modules` et `module` (et leur sous-agent `developpeur`) le reçoivent aussi (`module` : sur la ligne après le module) ; `{{check}}` un rang : cette
vérification seule, les autres éléments de `checks.json` gardés tels quels,
sans ponytail review. Un `checks.json` dont le `time`
précède le départ de la course de vérifications (ou sans `time`) est ignoré ;
appli relancée, sans course connue, il compte.

`ponytail-applied.json` : `{"applied":["<fichier>:L<ligne>",…]}`, écrit par
*Appliquer la revue* (`apply`, skill `appliquer-revue`) : les remarques de `ponytail.md`
appliquées, marquées ✓ à l'écran ; plus vieux que `ponytail.md`, ignoré.

## Le fichier du projet : `.vibecoder/project.json`

L'onglet *Processus* lance, arrête et relance les commandes qui font tourner
le projet d'un agent (serveur, front, services), et l'appli y prend la
**recette** du projet : le préparer, créer et retirer un worktree. Tout est
dans `.vibecoder/project.json` à la racine du dossier du parent (l'agent de
la copie principale du dépôt ; un robot enfant prend celui de son parent,
jamais celui de son worktree), propre à cette machine et jamais remplacé par
l'appli. L'appli ajoute `.vibecoder/` à `.git/info/exclude` (rien à
commiter) et, la première fois, y recopie l'ancien
`userData/vibecoder/projets/<dossier>.json` s'il existe.

```json
{
  "commands": [
    { "name": "gear", "run": "gear" },
    { "name": "front", "run": "npm run dev", "cwd": "frontend" }
  ],
  "setup": ["yarn install"],
  "worktree": {
    "create": "yarn setup-worktree \"$VIBECODER_BRANCH\" \"$VIBECODER_BASE\"",
    "remove": "yarn cleanup-worktree \"$VIBECODER_BRANCH\"",
    "dir": "../gt-plugins-worktrees/{branch}"
  }
}
```

| Champ | Contenu |
|---|---|
| `name` | court, unique : lettres, chiffres, `.`, `_`, `-` (il nomme le journal) |
| `run` | la commande, telle que tapée dans un terminal au dossier de l'agent |
| `cwd` | facultatif : le dossier où la lancer, relatif à celui de l'agent |
| `shell` | facultatif, pour tout le fichier : `["bash", "-ic"]` par défaut — vos alias et fonctions du `.bashrc` marchent |
| `prefix` | facultatif : ce qui précède chaque commande et `gh` (`""` : rien) ; sinon le réglage `vibeCommandPrefix`, sinon la box de `agentCommand` |
| `setup` | facultatif : les commandes qui préparent une copie neuve, dans l'ordre (*Préparer le projet*, et dans chaque worktree que l'appli vient de créer) ; une entrée mal formée : toute la liste ignorée |
| `worktree.create` | facultatif : la commande qui crée un worktree, lancée au dossier du parent ; sans elle, `git worktree add -b <branche> <dossier> <départ>` puis `setup` dans le worktree (avec elle, le script prépare son worktree) |
| `worktree.remove` | facultatif : la commande qui le retire ; sans elle, `git worktree remove <dossier>` (jamais `--force`) |
| `worktree.dir` | facultatif : où `create` met le worktree d'une branche (l'appli y vérifie qu'il est bien né, puis y ouvre le robot), relatif au dossier du parent, `{branch}` pour la branche ; par défaut `../<dossier>-worktrees/{branch}` |

Chaque commande passe par ce shell, derrière le préfixe. Son
journal : `userData/vibecoder-out/<agent>/run/<nom>.log` (le précédent en
`.log.old`). *Proposer les commandes* (skill `lancement`) écrit le fichier s'il
n'existe pas encore, sinon y ajoute les commandes dont le nom n'y est pas, et
`setup`, `worktree` seulement si le fichier n'a pas encore la clé (les autres
restent telles quelles ; jamais `prefix`) ;
*Modifier les commandes* l'ouvre dans l'éditeur (créé d'un exemple s'il
manque). Quitter l'appli arrête tout ce qu'elle a lancé.

**La recette** est lancée par l'appli, sans IA : une commande après l'autre,
l'entrée fermée (une question y/N lit une fin de fichier et échoue :
répondez-la d'avance dans la commande), 15 min au plus chacune, arrêt au
premier échec, dont la dernière ligne s'affiche ; une à la fois par famille ;
le journal : `userData/vibecoder-out/<agent>/recipe.log`. La branche et la
base n'y sont jamais écrites : elles arrivent par l'environnement,
`VIBECODER_BRANCH` (la branche du worktree) et `VIBECODER_BASE` (celle d'où
il part) — entre guillemets dans la commande, comme ci-dessus. Un worktree
n'est retiré que si `git status --porcelain` n'y affiche rien.
