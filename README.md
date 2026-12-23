# Whisper — VibeCoder

Une fenêtre autour de [Claude Code](https://claude.com/claude-code) : lire,
répondre, tester, dicter. Claude Code fait le travail, avec tous ses moyens ;
VibeCoder montre ce qu'un terminal montre mal.

- **Plusieurs agents**, un par dossier de projet ou par worktree, rangés à gauche de
  la fenêtre. On y lit ce que chacun fait, et ce qu'il attend de vous.
- **La note du ticket** mise en forme à côté de la conversation, ce qui vient de
  changer surligné. Une ligne se commente, une phrase se corrige sur place.
- **Les questions de l'agent en formulaire**, chaque choix expliqué.
- **Des panneaux** : de petites pages web que l'agent écrit pour vous, propres au
  projet. Quatre sont livrés : *À faire*, *Invariants*, *Journal* et *Métriques*.
- **À la voix** : maintenez le micro d'un champ, parlez, relâchez. *Écouter* lit le
  résumé d'une réponse. Tout est local
  ([whisper.cpp](https://github.com/ggml-org/whisper.cpp),
  [Pocket TTS](https://github.com/kyutai-labs/pocket-tts)).

Le comportement attendu : [SPEC.md](SPEC.md).

## Installation

### Paquet autonome (recommandé)

Dans les [Releases](https://github.com/GearProductions/whisper/releases) :

- **Windows** : `whisper-dictation-<version>-win.exe`, exécutable portable, sans
  installation (il se décompresse à chaque lancement : quelques secondes).
- **Linux** : `whisper-dictation-<version>-linux.AppImage`, à rendre exécutable
  (`chmod +x`) puis lancer.

Le paquet contient l'appli, whisper-cli (accéléré sur toute carte graphique
par Vulkan, sinon sur le processeur) et `uv`. Les modèles, trop lourds pour le
paquet, se téléchargent **au premier usage**, une seule fois, dans les données
de l'appli (tableau ci-dessous) :

- **au premier lancement**, le modèle de dictée (548 Mo) ; le message en tête
  de la fenêtre et la page *⚙ Réglages* en montrent l'avancement ;
- **à la première lecture à voix haute**, Pocket TTS et son Python (~400 Mo à
  télécharger, 1,2 Go sur le disque), puis ses modèles.

Paquets non signés : Windows affiche un avertissement SmartScreen (*Informations
complémentaires* → *Exécuter quand même*).

### Depuis les sources

```bash
npm install
npm start          # construit les pages et le principal (out/) puis lance l'appli
```

Pour qui modifie le code (règles : [AGENTS.md](AGENTS.md)) :

```bash
npm run typecheck    # TypeScript des pages et du principal
npm test             # tests (npm run test:invariants : les invariants seuls)
```

**Itérer sans attendre une release.** Lancée depuis les sources
(`app.isPackaged` faux), l'appli compare toutes les 2 s ce qui est construit
dans `out/` à ce qu'elle a chargé (par empreinte du contenu) et le montre dans
l'en-tête de VibeCoder, à côté de Chercher :

- les pages seules ont changé : **Recharger l'interface** recharge la
  fenêtre ; le principal et les agents continuent ;
- le principal ou un pont a changé : **Redémarrer**, avec une pastille,
  relance l'appli (des pages neuves face à l'ancien principal pourraient
  casser) ; si des agents travaillent, l'appli le demande d'abord ;
- `package.json` demande une version du SDK de Claude qui n'est pas celle
  installée (un `git pull` sans `npm install`) : l'en-tête le dit, et l'appli
  tourne avec l'ancienne d'ici là ;
- rien : aucun bouton.

Pour que `out/` suive les sources, les reconstruire en continu à côté de
l'appli :

```bash
npx vite build --watch                            # les pages (src/renderer)
npx vite build -c vite.main.config.mts --watch    # le principal et les ponts
```

La version publiée n'a rien de tout cela.

### whisper.cpp (depuis les sources)

`npm run build:whisper` compile whisper-cli dans `resources/bin/` (git, cmake,
un compilateur C++ et le SDK Vulkan), comme le paquet ; il ne reste que le
modèle, téléchargé au premier lancement. Sinon, placez `whisper-cli`
(`whisper-cli.exe` sous Windows) et un modèle `ggml-*.bin` dans le dossier
whisper (*⚙ Réglages* → *Général* → *Ouvrir le dossier whisper*) :

| OS      | Dossier                                    |
|---------|--------------------------------------------|
| Windows | `%APPDATA%\whisper-dictation\whisper\`     |
| Linux   | `~/.config/whisper-dictation/whisper/`     |

Le modèle se pose à la racine du dossier ; l'exécutable peut être jusqu'à deux
niveaux plus bas (`bin/Release/` d'une release Windows, `build/bin/` d'un build
Linux). L'exécutable et le modèle sont cherchés séparément : dans ce dossier,
puis dans `resources/bin/` (paquet), puis dans l'installation de **Cockpit**
(`…/cockpit/whisper/`).

### Lecture à voix haute (Pocket TTS)

*▶ Écouter*, sous chaque réponse d'un agent, lit à voix haute son résumé
audio (le bloc `<audio>` de la réponse, plus bas) ; une autre lecture prend
la place de celle en cours. Le texte lu s'affiche dessous, la phrase dite
surlignée ; *Arrêter* coupe. Commencer une dictée arrête la lecture (sinon le
micro la capterait).
*⚙ Réglages* → *Lecture à voix haute* : langue du texte, voix, **volume**
(de 0 à 1, appliqué aussitôt, y compris à une lecture en cours).

La voix est produite en local, sur le processeur, par
[Pocket TTS](https://github.com/kyutai-labs/pocket-tts) de Kyutai. S'il manque,
l'appli l'installe elle-même au premier clic sur *Écouter* (ou *⚙ Réglages* →
*Lecture à voix haute* → *Installer Pocket TTS*), avec `uv`, dans ses données : Python, Pocket TTS et PyTorch en
version processeur (~400 Mo à télécharger, 1,2 Go sur le disque). Rien n'est
installé dans le système. `uv` est livré avec le paquet ; depuis les sources,
`npm run fetch:uv` le télécharge dans `resources/bin/` (ou celui du système
sert). Une installation faite à la main sert aussi :

```bash
uv tool install pocket-tts==3.3.0 --index https://download.pytorch.org/whl/cpu
```

Les modèles se téléchargent à la première lecture (cache Hugging Face).

L'audio arrive au fil de la génération : la lecture commence peu après le
clic. Le modèle se charge à la première lecture (~3 s, ~1,5 Go de mémoire par
langue) et se décharge après 10 min sans lecture.

**Langues et voix.** Le texte est lu en français ou en anglais, selon la
langue détectée sur l'ensemble du texte (*⚙ Réglages* → *Lecture à voix
haute* → *Langue du texte* pour l'imposer). La voix française dit très bien les termes techniques anglais.
Trois voix par langue, fournies par Kyutai (*Voix française* / *Voix
anglaise*, même menu) : Estelle, Mary, Marius (homme) ; Jane, Anna, Alba (homme).
Toutes sous licence libre (CC0 ou CC-BY 4.0) ; le clonage d'une autre voix
demande des poids à accès restreint, non utilisés ici.

## Utiliser VibeCoder

Il faut Claude Code installé et connecté sur la machine : l'appli lance **le vôtre**,
avec vos réglages (rien d'embarqué, pas de clé API). S'il vit dans une distrobox :
*⚙ Réglages* → *Agents* → `distrobox enter dev -- claude`.

### Les agents

À gauche, les **espaces** : chaque projet, ses worktrees dessous.

- **+** (Ctrl+N) : un nouvel agent, dans un dossier déjà choisi ou un autre.
- **Clic** : il s'affiche. **Ctrl+Tab** : celui d'avant. **Ctrl+J** : le prochain qui
  vous attend. **Ctrl+K** : chercher.
- **⋯** ou **clic droit** : ouvrir le dossier, un terminal, l'éditeur, GitHub ; ses
  worktrees ; nouvelle session ; retirer.
- Son robot clignote quand il travaille. Quand il vous attend, ce qu'il attend s'écrit
  sous son nom : une question, une autorisation, une réponse à lire, un échec. Une
  notification et un bip le disent aussi.
- **Ctrl+B** réduit les espaces aux robots.

Un agent travaille ? Parlez-lui quand même.

- **Entrée** : il lira votre message à sa prochaine étape. *Retirer* le reprend tant
  qu'il ne l'a pas lu.
- **Ctrl+Entrée**, ou `/btw …` : une question à part. Il répond tout de suite sans
  s'interrompre, et la conversation n'en garde rien.
- **Arrêter**, en bas : il s'arrête, puis lit ce qui l'attendait.

### L'écran

L'écran est fait de **blocs** : conversation, note, artefacts, branches, tâches,
processus, et vos panneaux. Chacun se déplace (⋯), se redimensionne, se ferme et se
rouvre (**+**). La disposition est propre au projet. Vous pouvez aussi la demander :
« mets la note à gauche et les processus en bas ».

Perdu ? Demandez « montre-moi où… » ou « fais-moi visiter » : l'agent entoure les
boutons un par un, avec une explication. Rien ne se clique à votre place.

« Fais-moi visiter la note » marche pareil : l'agent entoure les passages qui comptent
et les explique. Quand il pose une question sur la note, *Voir dans la note* montre de
quoi il parle.

### Un ticket

Les boutons au-dessus du champ écrivent la commande d'une étape. Vous relisez, vous
envoyez. Rien n'est obligatoire : pour un petit correctif, demandez-le simplement.

| | |
|---|---|
| **Note** | dictez ce que vous voulez : l'agent en fait la note, et pose ses questions en formulaire |
| **Conception** | un regard neuf vérifie la note avant vous : cas oubliés, contradictions, trop compliqué. Vous acceptez ou refusez en formulaire, il recommence jusqu'à « rien de bloquant » |
| **Forme** | les modules et ce que chacun expose |
| **Invariants** | les tests de ce qui ne doit jamais arriver, écrits avant le code. L'onglet *Invariants* les montre en pseudo-code, avec leur état |
| **Coder** | le code, chaque module relu, puis vous testez |
| **Revue** | une relecture par des agents au regard neuf, puis un second passage sur les corrections |
| **Audit** | un regard neuf compare ce qui a été fait à ce qui était demandé : oublis, hors périmètre, étapes sautées |
| **Livrer** | commits, PR, CI |

Pour relire la PR de quelqu'un, demandez-le : « relis la PR 12 ».

L'agent garde ses modes habituels (demander, modifications acceptées, automatique,
plan), choisis en bas de la fenêtre. Quel que soit le mode, fusionner une PR,
publier, supprimer une branche distante ou toucher un test d'invariant vous est
demandé, et un `push --force` nu est refusé.

### Les branches

La branche est en haut, avec ce qu'il y a à récupérer (↓) et à pousser (↑). Un clic
montre le bloc *Branches* : *Pull*, *Pousser*, *Rebase*, changer de branche, en créer
une ici, ou ouvrir un **worktree** avec son agent, un second ticket sans toucher au
premier.

### Lancer le projet

Demandez « prépare le lancement du projet » : l'agent écrit
`.vibecoder/project.json`, que git ignore. Le bloc *Processus* montre alors chaque
commande, son état et la fin de son journal. L'agent peut les lire et les relancer.

### Les artefacts

Des documents du projet hors du dépôt : maquettes, rapports, comptes rendus.
Demandez-les à l'agent, déposez-en, ouvrez-les dans votre éditeur. Écrivez `@` dans le champ pour en
citer un. *Copier dans le projet* en fait un fichier du dépôt.

### Les panneaux

Demandez une vue : « fais-moi un panneau qui montre l'avancement des tests ». L'agent
écrit une page dans `panels/`, elle s'affiche à côté du reste et se met à jour
seule. Un panneau n'a pas de réseau et n'écrit que son propre état.

- **À faire** montre `a-faire.md`, la liste du projet. Dépliez un élément :
  *Commencer ici* ou *Dans un worktree* prépare la demande dans le champ.
- **Invariants** montre les règles du ticket qui ne doivent jamais casser : ce que chaque
  test vérifie, en pseudo-code, s'il est rouge, vert ou prouvé, et s'il est trop faible.
- **Journal** montre tout ce qui s'est passé sur la branche, demande par demande : étapes,
  décisions, commandes, fichiers, échecs, sous-agents compris. Il reste quand Claude Code
  efface ses conversations, au bout de trente jours. *Auditer* propose l'audit.
- **Métriques** montre ce que Claude Code coûte sur la machine : par projet, branche,
  skill, action, et ce qui pèse le plus. Aux prix de l'API. Au survol d'une commande, une
  bulle dit à quoi elle sert.

## Son pendant la dictée

### Son des autres applications

Sur haut-parleurs, une vidéo ou un appel seraient captés par le micro et
transcrits avec la dictée. *⚙ Réglages* → *Dictée* → *Couper le son des autres applications
pendant la dictée* (désactivé par défaut) : leur son est coupé le temps de
l'enregistrement, puis rétabli. Les bips de l'appli restent audibles ; une
application déjà muette le reste. Même mécanisme que pour le micro Discord
ci-dessous (PipeWire sous Linux, Core Audio sous Windows).

Un son ou le micro Discord resté coupé (par exemple après un arrêt brutal de
l'appli) : *⚙ Réglages* → *Dictée* → *Rétablir le son et le micro Discord (dépannage)*.
Sous Linux, une application dont le son s'est arrêté pendant la dictée
retrouve d'elle-même le son quand elle rejoue (WirePlumber retient la
coupure de chaque application ; l'appli la lève).

### Micro Discord

*⚙ Réglages* → *Dictée* → *Autoriser la coupure du micro Discord* (désactivé par défaut) :
en appel Discord, le micro est coupé le temps de l'enregistrement, puis
rétabli. Un micro déjà coupé le reste.

C'est le flux de capture de Discord qui est coupé, pas le bouton « muet » de
Discord : son icône ne change pas. À la place, *Micro Discord coupé* s'affiche
en tête de la fenêtre le temps de l'enregistrement, une fois la coupure
confirmée.

- **Linux** : dans PipeWire, par `wpctl` (livré avec WirePlumber, installé
  d'office avec PipeWire).
- **Windows** : la session de capture de Discord, par l'API audio de Windows
  (Core Audio). Rien à installer.

## Configuration

*⚙ Réglages* change tout sans ouvrir de fichier. Les clés de `config.json` :
[SPEC.md § 9](SPEC.md#9-réglages-configjson).

## Paquets

Construits par la CI (`.github/workflows/ci.yml`) pour chaque nouvelle version.
Pousser un tag crée la Release :

```bash
git tag v0.2.0 && git push origin v0.2.0
```

La CI construit alors l'exe et l'AppImage (version prise sur le tag) et les
publie dans la Release GitHub de ce tag.

Pour essayer une version avant de la publier : un tag de **pré-version**
(`v0.3.0-rc.1`, depuis la branche de la PR). Même construction, mais la
Release est marquée pré-version : la version officielle (« Latest ») ne change
pas. Une fois validée et la PR fusionnée, le tag `v0.3.0` sur `master`.

Les PR ne font que les vérifications rapides ; *Actions* → *CI* → *Run workflow* construit les paquets sans rien
publier (artefacts).

En local, sur le système visé (`dist/`) :

```bash
npm run build:whisper && npm run fetch:uv   # binaires embarqués (resources/bin/)
npm run dist:linux                          # AppImage
npm run dist:win                            # exe portable (sous Windows)
```
