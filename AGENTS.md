# AGENTS.md

## Commandes (dans la box `dev`)

- Lancer : `npm start` (construit les pages puis lance Electron)
- Typage : `npm run typecheck` · Tests : `npm test` · invariants seuls :
  `npm run test:invariants`
- Paquets : `npm run dist:linux`, `npm run dist:win`

## L'idée

VibeCoder est une fenêtre autour de Claude Code (SPEC § 1). Avant d'ajouter à
l'appli : Claude Code le fait-il déjà ? Un skill, ou un panneau écrit par l'agent,
suffit-il ? Une étape du travail n'est jamais un moteur de l'appli.

## Règles d'architecture

- Comportement attendu : `SPEC.md`. Un changement de comportement met à jour
  `SPEC.md` et le README.
- `src/renderer/` (la page) et `src/main/` (le principal), rangés comme les
  plugins Gear ; `src/preload/` (le pont) ; `src/shared/` (partagé par les
  trois : `bridge`, le contrat du pont ; `layout`, la disposition ; `guide`, la carte des
  contrôles que l'agent peut montrer).
- Pages (`src/renderer/`) :
  - `app/` : la fenêtre (`panel`), ses composants et ses hooks ;
  - `core/` : les modules métier (`dictation`, `speech`, `conversation`,
    `links`, `switcher`, `layout`, `panels`, `vibecoder`, `ui` : dont le
    thème) ;
  - `helpers/` : fonctions pures sans lien avec le métier ;
  - `technicals/` : ce que fournit la plateforme (`bridge` : types des ponts ;
    `audio` : micro, bips, PCM ; `dom` ; `codemirror` : réglages de
    l'éditeur, sans métier).
- Principal (`src/main/`) :
  - `app/` : ce qui connaît Electron et les fenêtres (`state`, `settings`,
    `windows`, `controllers`, `menus`, `ipc`, `dev`, `lifecycle`) ;
  - `core/` : le métier, sans Electron (`config`, `dictation`, `sound`,
    `agents`, `conversation`, `switcher`, `vibecoder`, `runner`, `metrics`…) ;
    outils, SDK et disque injectés ;
  - `helpers/` : fonctions pures, et `say`, le texte dans la langue de l'écran ;
  - `technicals/` : ce que fournit le système (`ipc`, `whisper-cli`,
    `pipewire`, `pocket-tts`, `claude`, `git`, `direct`…).
- Un module = un dossier avec son `index.ts` (barrel) ; on importe le module,
  jamais un de ses fichiers (`import … from 'core/conversation'`). Imports
  absolus depuis la racine de son processus (`src/renderer/` ou `src/main/`),
  plus `shared/`. Fichiers en kebab-case.
- `core/` et `helpers/` ne dépendent pas de `app/` ; `technicals/` ne dépend
  que de lui-même, de `helpers/` et de `shared/`.
- Le principal n'écoute les pages que par `technicals/ipc` (`listenFrom`) :
  la table de gestionnaires de la fenêtre, typée par ses canaux.
- La page ne parle au principal que par son pont (`src/preload/panel.ts`,
  typé par `shared/bridge`). Un seul fichier connaît le pont :
  `panel-app.tsx`. Les composants reçoivent des props et des rappels.
- Rien n'est envoyé à un agent que ce que l'utilisateur envoie (I-2) ; aucun canal
  ne lit ni ne copie un texte fourni par la page (I-3) ; la page désigne par un id
  ou un rang du dernier relevé, jamais par un chemin (I-37) ; le principal vérifie
  l'expéditeur de chaque message (`sentBy`, I-20).
- Un panneau est du code non fiable : cadre isolé, sans réseau, sources déclarées,
  messages vérifiés par la page (I-60, I-61).
- git : lire par `technicals/git` (liste fermée), écrire par `technicals/direct`, au
  clic seulement (I-39).
- Logique dans des fonctions pures (`*.ts`), testées ; composants sans logique
  métier.
- Le plugin (`resources/vibecoder/plugin`) : `skills/` (en anglais, courts : ils se
  paient à chaque lecture), `agents/`, `panels/` (les panneaux livrés). Un skill dit
  le but et les règles, pas la marche à suivre pas à pas.
- Pas de code propre à un bureau (KDE, KWin…) : une limite d'un gestionnaire de
  fenêtres se contourne à la main et se documente.
- Rien d'installé dans le système : Pocket TTS et son Python vont dans les données
  de l'appli, aucun paquet système requis.
- Pas de shell pour lancer un programme (I-27, `tests/structure/no-shell.test.ts`).
- En-tête de chaque fichier : ce qu'il fait, ce qu'il ne connaît pas, qui
  l'utilise. À tenir à jour.

## Tests

- `**/tests/invariants/` : ce que l'appli ne doit jamais faire (disque,
  permissions, fuites, processus, vie privée, frontière de la page, irréversible) ;
  le reste est un variant (`tests/variants/`).
- `tests/structure/` : les règles de structure, des tests qui lisent le code source
  (pas de shell, un seul module écoute la page, aucune insertion de HTML, le thème,
  le plugin livré).
- `src/main/app/tests/harness/` : le décor des tests qui démarrent le principal réel
  sans fenêtre (faux d'Electron et du SDK, dépôt git d'essai) ; import
  `app/tests/harness`. Sans aucune vérification.

## Ne pas modifier sans demander

- `**/tests/invariants/**` : protégés. Si un invariant échoue, corriger le
  code, pas le test.
- `src/preload/` et `src/shared/bridge/channels.ts` : les ponts et leurs
  canaux, frontière de sécurité.

## PR

- Une note par ticket : `docs/tickets/<type>/<ticket>-<slug>.md`.
- Commits simples : le code, puis des corrections ordinaires « revue : … » ; la PR est
  fusionnée en squash.
