# LibreHU Toolbox · GitHub Pages

Sources dans `LibreHU/librehu.github.io`, dossier `tools/toolbox`. Les rapports chiffrés
vont uniquement dans le dépôt privé de diagnostic. [Configuration du relais](DEPLOYMENT.md).

The website repository owns the Toolbox and relay source. The private diagnostics repository
stores encrypted reports. [Relay configuration](DEPLOYMENT.md).

## Français

Ouvrir **index.html** dans un navigateur moderne. Aucun compte, service distant ou fichier de firmware n’est requis.
Les calculs et le traitement des fichiers se font dans le navigateur. Aucune commande d’écriture eMMC ni de flash.
Les valeurs initiales et la sélection d’un profil chargent un **exemple**, jamais une mesure. Conserver les sauvegardes hors ligne.

- **Readback** — Lire un scatter texte MediaTek eMMC, saisir les valeurs réelles ou reprendre le diagnostic ADB.
  Les nombres décimaux et hexadécimaux sont acceptés. Une unité secteur vaut 512 octets. Vérifier la capacité
  dans le sysfs de l’appareil. Les capacités commerciales et certains scatters sont approximatifs.
  La ligne emmc_user.bin s’arrête juste avant userdata. L’adresse de fin est inclusive. Les zones de démarrage
  sont distinctes de EMMC_USER. En mode générique, seule la première plage EMMC_USER est calculée.
  Une sauvegarde sans userdata peut néanmoins contenir des identifiants et réglages privés.
- **AC8227L** — Profil JCAC10003. La copie séparée du recovery est également dans emmc_user.bin.
  **AC8257** — Profil UJC201. Les deux tables boot 10/32 Mio ont le même début de userdata.
  Seule une taille de userdata cohérente avec la fin de disque connue donne la ligne supplémentaire.
  Le calcul UJC201 réserve exactement 0x3B04200 octets (OTP, flashinfo et GPT secondaire).
- **SP Flash Tool v5** — L’export CSV sert de relevé. Le XML expérimental contient des entrées Readback
  uniquement. La v5.2404 peut ignorer ce format sur MT8127. Dans l’onglet Readback,
  vérifier le profil, la région, Start Address et Length de chaque ligne. Les noms et tailles des fichiers
  lus peuvent être comparés au plan. Le navigateur n’implémente pas le Download Agent.
- **Diagnostic ADB** — Chrome ou Edge de bureau avec WebUSB, appareil déjà sous Android, débogage USB actif,
  pilote adapté et accès à mmcblk0. Autoriser la connexion sur l’appareil. Le relevé n’utilise ni root ni shell
  interactif. Il lance une commande fixe de lecture puis referme la connexion. La clé ADB reste dans les données
  locales du navigateur. Sur poste partagé, révoquer les autorisations de débogage sur l’appareil et effacer
  les données du site. Si l’ouverture du fichier local ne permet pas WebUSB, servir ce dossier sur localhost
  ou utiliser le relevé manuel dans adb shell. L’accès USB réel et les pilotes restent à valider sur matériel.
- **LK** — Le moteur de `lkpatch.py` (`assets/lkpatch.js` du site, mêmes fichiers que le script) avec ses
  options en cases à cocher : `--keep-orange` (garder l’écran « Orange State » de 5 s), `--keep-counter` (garder le
  compteur de démarrages, utile seulement avec l’Android de Jancar), `--logo-wait` (essai : attendre le logo, 2 s au
  plus), `--check` (lister les modifications sans rien fabriquer) et `-o` (nom du fichier produit, `lk-librehu.bin`
  par défaut, mêmes refus que le script). Une option sans effet sur le LK chargé est grisée. Uniquement les LK stock
  reconnus par SHA-256 (`src/lk-builds.mjs`) : JCAC10003 21R7 et 80R6, JCAC10S08 « CMLPLAY 9010A », deux LK UJC201
  (AC8257). L’empreinte du fichier produit est contrôlée pour chaque combinaison d’options (calculée avec
  `lkpatch.py`). Accepte un LK ou une sauvegarde EMMC_USER commençant à zéro (partition LK trouvée par la table GPT).
  L’empreinte vérifie la reproductibilité, elle ne garantit pas le démarrage. UJC201 : pas essayé sur une unité, voir
  l’avertissement affiché. Aucun LK n’est fourni.

## English

Open **index.html** in a modern browser. All computations and file handling run locally. No flash writes or
Download Agent. Profiles are examples. Check the real device map before using any numbers. Sector size is
512 bytes. The last byte is inclusive. Use Start Address and Length for SP Flash Tool readback.
The eMMC range ends before userdata. A separate tail is included only when the reported userdata size matches
the known layout. The backup can still contain private identifiers. The XML export is experimental and may be
ignored by SP Flash Tool v5.2404 on MT8127. File checks compare names and lengths only.

ADB requires desktop Chrome or Edge, WebUSB, USB debugging, a compatible driver and device authorization.
A fixed query reads the Android properties and eMMC layout. The connection closes afterwards. The browser
stores an ADB key locally. Revoke USB debugging permissions and clear site data on shared computers.
Use localhost or the manual adb shell report if local file mode lacks USB support. Real hardware is untested.

The optional LK patch runs the engine of `lkpatch.py` (the site's `assets/lkpatch.js`, the same files as the
script) with its options as checkboxes: `--keep-orange`, `--keep-counter`, `--logo-wait`, `--check` and `-o` (output
name, same refusals). An option that changes nothing in the loaded LK is greyed. It is restricted to the known stock
LKs of `src/lk-builds.mjs` (JCAC10003 21R7 and 80R6, JCAC10S08, two UJC201 / AC8257 ones), and the output digest of
each option set is pinned (computed with `lkpatch.py`). A digest checks that the file is reproducible, not that it
starts: no patched UJC201 LK has been tried on a unit. No LK is provided.

## Logs LibreHU

Ouvrir **Logs** (ou `/#logs`). Reproduire le problème, choisir un profil puis **Récupérer les logs**.
Le profil de base prend dmesg et logcat en priorité, la date et l’uptime, l’état de
`org.librehu.service`, les versions et la taille des buffers. Profils ciblés pour la veille et le
tactile, l’audio et les appels Bluetooth, la FM/RDS, la connectivité et le démarrage/TWRP.
Selon la ROM ou le recovery, certaines commandes sont absentes ou protégées. L’option adb root est activée
par défaut dans Logs et peut redémarrer adbd. Le PC attend avec adb wait-for-device. WebUSB
recherche la même unité puis vérifie id -u. En cas de refus, certaines lectures seront limitées.
Si adbd redémarre avant de répondre, la collecte tente de retrouver la même unité sans répéter
adb root. En cas d’échec, utiliser **Réessayer sans adb root** et sélectionner à nouveau l’appareil.
Une autorisation Android et la disponibilité du port USB sur le PC sont deux vérifications distinctes.
Le diagnostic affiche l’étape (sélection, ouverture, autorisation, reconnexion ou fichier en cours)
et la catégorie d’erreur. En cas de port occupé, fermer les clients ADB puis lancer adb kill-server
sur le PC avant de retenter WebUSB. Cette commande interrompt les autres sessions ADB du PC.
Une fois le diagnostic terminé, lancer adb unroot sur le PC pour quitter le mode privilégié.
Aucun effacement de logcat, changement de buffer ou enregistrement PCM.
Le profil étendu ne reproduit pas toutes les opérations de maxlogs.sh.

Avec un PC, ouvrir PowerShell 7 ou un terminal dans un dossier vide puis **Copier le profil**.
Les commandes PC créent des fichiers bruts. Pour une panne intermittente, utiliser les deux commandes
de suivi dans deux terminaux avant de reproduire le problème. Arrêter avec Ctrl+C.
Lancer adb root et adb wait-for-device une seule fois avant les deux captures. Le noyau doit accepter dmesg -w.

Firefox ne propose pas WebUSB nativement. Télécharger le script .cmd (Windows) ou .sh (Linux/macOS)
du profil, puis l’exécuter avec adb dans le PATH et une seule unité autorisée. Ouvrir le ZIP ou les
TXT produits dans le lecteur, puis utiliser Masquer pour partager. Les scripts ne font aucun envoi.
En option expérimentale, [fox-webusb](https://addons.mozilla.org/firefox/addon/fox-webusb/)
nécessite l’installation séparée et l’enregistrement de fox-webusb-host. Cette extension tierce demande
des permissions étendues. Utiliser un profil dédié. Le contrôle WebUSB vérifie la présence de l’API
et la réponse de getDevices, sans valider le matériel. Aucune extension n’est installée automatiquement.

Le ZIP contient les journaux texte et le manifeste (commandes, état, dates UTC du PC, troncature,
code de sortie si ADB le fournit). Le contenu peut suivre l’heure locale de l’unité.
Chaque commande dispose de 25 secondes. Conservation des derniers 8 Mio par sortie, 64 Kio pour stderr
et 32 Mio au total. Un arrêt laisse disponibles les résultats déjà reçus. Le lecteur accepte les ZIP
de l’outil et les fichiers TXT ou LOG UTF-8 (64 Mio au total). Il filtre toutes les lignes et affiche
les 500 dernières correspondances, jusqu’à 1 200 caractères par ligne. Le ZIP conserve le texte collecté.
Les rapports ouverts sont en mémoire jusqu’à fermeture ou rechargement. Pour garder une copie,
télécharger le ZIP ou le fichier privé avant de quitter.

Le masquage par motifs laisse potentiellement des identifiants, des positions GPS, des contacts ou
des numéros dans les traces. Relire le contenu avant envoi. Pour des journaux importés depuis le PC,
utiliser **Masquer pour partager**, puis vérifier la version affichée. Les noms de fichiers inconnus
sont remplacés. Les rapports USB collectés sans masquage ne sont pas directement envoyables.

### GitHub Pages et dépôt privé

**Sur le site**, ouvrir [Logs](https://librehu.github.io/toolbox/index.html#logs). Après la collecte ou l’import et le masquage, vérifier le contenu, le modèle et le firmware. Remplir le pseudo et la description puis cliquer sur **Envoyer à LibreHU**. Aucun compte GitHub ni installation pour transmettre un rapport. Une référence confirme la réception. Si le relais est indisponible, **Enregistrer le rapport chiffré** garde une copie locale pour LibreHU. **Réessayer** vérifie la connexion en conservant le formulaire. L’envoi nécessite toujours un clic explicite.

Le navigateur chiffre chaque rapport pour LibreHU. Le CAPTCHA s’exécute dans un cadre séparé. Le relais Cloudflare ne conserve pas les rapports. Les membres du dépôt privé voient le classement, la date et la référence. Pour lire un rapport reçu, ouvrir le fichier `.lhu` ou l’archive du dépôt dans **Ouvrir des logs**, puis choisir le JSON privé du mainteneur sur son appareil. Ne jamais transmettre ce JSON.


**Mode GitHub sur PC** — Le titulaire d’un accès en écriture à `LibreHU/LibreHU-diagnostics` peut envoyer sa collecte ou un rapport reçu directement sur GitHub. Installer Node.js 22+ et GitHub CLI. Lancer `gh auth login --hostname github.com` une fois. Télécharger et extraire [la Toolbox](https://librehu.github.io/toolbox/LibreHU-Toolbox.zip). Lancer `LibreHU-GitHub.cmd` sous Windows ou `node LibreHU-GitHub.mjs` dans le dossier extrait. Utiliser uniquement le programme téléchargé depuis LibreHU. Ne jamais exécuter un programme reçu avec des logs.

Dans la fenêtre locale, ouvrir un `.lhu` avec son code, vérifier le chemin et cliquer sur **Envoyer sur GitHub**. Pour une nouvelle collecte, choisir **Rapport privé**, renseigner les champs, garder le code, remplir le CAPTCHA et confirmer l’envoi. Le lien du rapport apparaît après confirmation par GitHub. En cas de coupure, réessayer depuis la même fenêtre. Un fichier identique déjà présent est reconnu. Un fichier différent au même chemin est conservé. Pour terminer, fermer le terminal avec Ctrl+C.

Le programme écoute sur une adresse aléatoire de la boucle locale du PC. La page communique uniquement avec ce processus. Seul celui-ci demande les identifiants à GitHub CLI. Il contrôle l’identité et le statut privé du dépôt avant de créer le fichier sur `main`. Il ne conserve ni journal ni jeton sur disque. Le code de déchiffrement ne quitte pas le navigateur.

**Export hors ligne depuis le ZIP**

1. Dans **Logs**, collecter ou importer puis masquer les journaux. Vérifier le résultat avant de cliquer sur **Rapport privé**.
2. Corriger le modèle et le firmware, saisir un pseudo et décrire la panne. Conserver le code généré hors du dépôt. Remplir le CAPTCHA et télécharger le fichier `.lhu` (12 Mio maximum). Aucune transmission automatique.
3. Remettre le fichier en privé à un mainteneur et le code par un canal privé distinct. Ne publier ni le fichier ni le code dans une issue.
4. Le mainteneur utilise le mode GitHub ci-dessus. Pour un ajout manuel, il ouvre le `.lhu` dans **Ouvrir des logs**, le déchiffre, contrôle le chemin puis choisit **Préparer le ZIP GitHub**. Le ZIP contient le fichier chiffré original sous `reports/<plateforme>/<modèle>/<firmware>/<date UTC>_<référence>.lhu`. Aucun journal en clair ni code dans ce ZIP.
5. Extraire ce ZIP dans un dossier vide. Suivre le lien d’ajout de fichier. Vérifier le dépôt privé **LibreHU/LibreHU-diagnostics**, glisser uniquement le dossier `reports` à sa racine et confirmer le commit. Pour relire, télécharger le ZIP du dépôt privé via **Rapports reçus** puis l’ouvrir dans la Toolbox.

Le CAPTCHA fonctionne dans le navigateur. La lecture audio utilise une voix locale si disponible. Il n’autorise aucun accès GitHub. Seuls les comptes disposant des droits d’écriture peuvent ajouter un fichier. La copie hors ligne ne peut pas faire d’envoi.

### Ancien relais sur invitation (hors site)

Avec un [lien privé](DEPLOYMENT.md#envoi-direct-sur-invitation), récupérer les logs masqués. Indiquer un pseudo et décrire la panne. Vérifier le modèle et la version puis cliquer sur **Envoyer à LibreHU**. La référence confirme la réception. Le lien remplace la saisie du code et ne doit pas être publié.

Dans l’aperçu propriétaire, **Créer mon invitation** enregistre une invitation de 48 heures
et télécharge son fichier TXT. Si vous venez de générer un code local dans cette fenêtre, le même
code est conservé. Cette action seule n’envoie aucun rapport. Vérifier le modèle, la version du firmware,
le pseudo et le bug décrit, conserver le TXT, cocher la confirmation et cliquer sur **Envoyer à LibreHU**.
Un envoi réussi affiche la référence du rapport. Les droits root ne conditionnent pas son envoi.
Les utilisateurs du relais standard doivent charger le TXT transmis par le mainteneur ou saisir son code.

**Rapport privé** permet d’enregistrer un fichier chiffré .lhu. Générer un code pour un téléchargement
local et le garder séparément. Pour l’envoi à LibreHU, utiliser le code d’invitation du mainteneur.
Un code généré localement ne donne aucun droit d’envoi. Le mainteneur récupère le fichier
`reports/<plateforme>/<modèle>/<firmware>/<date>_<référence>.lhu` dans le dépôt privé, clique sur **Ouvrir des logs** et saisit le code original.
Le pseudo et la description sont obligatoires pour un envoi et sont chiffrés dans signalement.txt.
Seuls le chemin de classement, la date et la référence sont visibles dans le dépôt sans déchiffrement.
Le code reste nécessaire après expiration de l’invitation. Sa perte est définitive.

Le HTML autonome et le ZIP distribué sont hors ligne. Pour connecter la maquette à GitHub, servir la racine
avec `relay.mjs`, Node 22+ et un proxy HTTPS. Servir uniquement les routes gérées par le relais.
Ne pas exposer le dossier source, les invitations ou un fichier de configuration. Ne jamais journaliser
le corps ni les en-têtes de soumission. Fixer la limite du proxy à 12 Mio et limiter le débit par adresse.
Le relais est prévu pour une seule instance et un répertoire privé persistant.

1. Préparer `LibreHU/LibreHU-diagnostics` privé, initialisé, sans accès public, en contrôlant les droits
   par défaut de l’organisation. Le relais vérifie la visibilité privée et le droit d’écriture avant chaque
   création. Il ne consulte pas les anciens rapports. Les fichiers chiffrés restent dans l’historique Git.
2. Côté serveur uniquement, injecter via un gestionnaire de secrets `LIBREHU_GITHUB_TOKEN`, jeton limité
   à ce dépôt avec Contents lecture/écriture et Metadata lecture. Configurer `LIBREHU_ORIGIN`
   (origine HTTPS exacte sans barre finale), `LIBREHU_INVITES` (chemin absolu vers un dossier privé existant hors du dépôt et de la zone servie), `PORT` et
   `HOST` (par défaut 3000 et 127.0.0.1). Démarrer avec `node relay.mjs`. Sans jeton, l’envoi est désactivé.
3. En terminal administrateur privé, exécuter `node relay.mjs invite` avec le même dossier d’invitations.
   Conserver `ticket` et `code` dans un gestionnaire de secrets et transmettre le code par canal privé.
   Valable 48 h pour un seul dépôt de fichier. Le serveur stocke une empreinte et la date d’expiration.
   Le navigateur chiffre le ZIP en AES-256-GCM avec IV aléatoire et le secret aléatoire de 256 bits.
   Le relais reçoit le chemin, un justificatif dérivé du code et l’enveloppe chiffrée, jamais le code.
4. Si une réponse réseau est perdue, vérifier la référence sur GitHub avant de renouveler l’invitation.
   Une interruption du processus peut laisser un fichier .pending. Ne renouveler qu’après rapprochement.
   Ne pas déployer sur le site public sans validation des droits, de la rétention et des tests réels.

### Consulter les rapports reçus

Dans **Logs → Rapports reçus**, filtrer par plateforme, modèle puis firmware. La référence de l’invitation,
la date et la version sont recherchables. Pour ouvrir un résultat, choisir **Charger l’invitation**
et sélectionner le TXT de cette référence ou saisir le code. Valider le déchiffrement dans le navigateur.
Le pseudo et la description apparaissent au-dessus du lecteur. **Fermer** retire le rapport ouvert de la
mémoire de l’interface. **Vider la liste** retire le catalogue local sans modifier GitHub.

- L’aperçu propriétaire, protégé par la connexion personnelle, charge uniquement les chemins de rapports
  valides de la branche main. Le fichier chiffré sélectionné est récupéré après contrôle de la référence.
  L’accès à cette vue et à la création d’invitations nécessite un contrôle d’accès en amont. Ne jamais
  activer ownerPreview sur un serveur accessible aux déclarants. Le relais standard désactive ces routes.
- Hors ligne, télécharger le ZIP du dépôt privé sur GitHub puis choisir **Archive du dépôt** (128 Mio maximum).
  Seul le fichier choisi est extrait. Le code est indispensable dans les deux modes.
- L’aperçu personnel ne peut pas être utilisé par un autre testeur. Hors connexion, un testeur peut ouvrir
  le HTML autonome, charger une invitation dans **Rapport privé**, remplir le signalement et remettre
  le .lhu chiffré séparément. Ne jamais joindre le TXT de l’invitation au rapport. Ce mode ne pousse rien.
- Le serveur de l’aperçu peut redémarrer sans accès à GitHub. Si le relais est absent, utiliser
  l’archive locale ou un fichier .lhu. Le jeton GitHub ne fait pas partie du paquet.

## Log capture and private reports

**Online** — Check your masked logs, device and firmware. Enter your nickname and bug description, complete the anti-bot check if requested, then choose **Send to LibreHU**. No GitHub account or extra software is required for submission. Keep the receipt reference. If sending is unavailable, save an encrypted copy. Retry checks the connection without transmitting any report. The browser encrypts each report for LibreHU before submission. Open received reports locally using the private reader JSON. Never share that file.

**GitHub mode on a computer.** With write access to the private repository, install Node.js 22+ and GitHub CLI. Run `gh auth login --hostname github.com` once. Extract [the official Toolbox ZIP](https://librehu.github.io/toolbox/LibreHU-Toolbox.zip) and open `LibreHU-GitHub.cmd` on Windows or run `node LibreHU-GitHub.mjs`. Never run programs supplied by a reporter. In the local window, open an encrypted report with its code or capture logs and choose **Private report**. Review the destination, keep the code separately, then choose **Send to GitHub**. A link confirms receipt. Retry in the same window if interrupted. An identical file is recognized, and other files are never replaced. Stop the local session with Ctrl+C. Only the local process uses GitHub CLI credentials. The decryption code stays in the browser.

On a connected installation with a private test link, capture masked logs, enter a nickname and description, check the device details and choose **Send to LibreHU**. The receipt confirms delivery. Keep the link private. It contains the decryption code.

**Offline ZIP** — The offline copy cannot upload. Create a private report, keep the generated code, complete the local CAPTCHA and give the encrypted file to a maintainer. Send the code separately. Only GitHub write permissions authorize uploads. The maintainer opens the .lhu with its code, checks the path, selects **Prepare GitHub ZIP**, extracts it and drags the encrypted `reports` directory to the root of the private repository. Commit the files, then use **Received reports** to download and read the private repository ZIP. No external hosting is needed.

Choose **Logs**, reproduce the issue and capture a snapshot or copy the raw desktop ADB commands.
Review the results and any permission, timeout or clipping warnings. Masking is partial. Review the
actual files before sharing. Open a ZIP, TXT, LOG or encrypted LHU in the viewer. Keep the report
code separately. Downloads are local. Only the optional HTTPS relay accepts explicit submissions.
The maintainer issues a single-use 48-hour code with `node relay.mjs invite` and keeps it to open the
encrypted file later. Run `node relay.mjs` with the exact `LIBREHU_ORIGIN`, an existing persistent
`LIBREHU_INVITES` directory outside the site (absolute path) and a server-only `LIBREHU_GITHUB_TOKEN` scoped to Contents read/write
on the private LibreHU/LibreHU-diagnostics repository. See the operating notes above.
Use Logs → Received reports to filter by device and firmware. Load a private repository ZIP up to 128 MiB
or use the authenticated owner's preview. Unlock a report with its invitation TXT or code. The optional
owner mode must only be enabled behind owner-only authentication. Standard relay mode excludes it.
Logs are not sent automatically. Encrypted submissions remain in Git history.

## Local server / Serveur local

Run the following commands in `tools/toolbox` after the build.
Lancer ces commandes dans `tools/toolbox` après la compilation.

    python3 -m http.server 3000 --bind 127.0.0.1 --directory dist

Open / Ouvrir http://127.0.0.1:3000/

## Build and tests / Compilation et tests

From the source repository or the unpacked ZIP, run in `tools/toolbox` with Node 22+, npm and Python 3.12+.
The browser needs only the resulting `dist/index.html`. The ZIP includes the website assets required to rebuild.

Depuis le dépôt ou le ZIP extrait, se placer dans `tools/toolbox` avec Node 22+, npm et Python 3.12+.
La page autonome est générée dans `dist/index.html`. Le ZIP inclut les ressources du site nécessaires à la compilation.

    npm ci
    npm test
    npm run build
    python3 package.py
    node --test relay-test.mjs

The optional browser simulator usb-test.cjs expects Playwright, /usr/bin/chromium and a local server
serving dist on 127.0.0.1:3000 (or set TEST_PORT). It simulates authorized ADB v1/v2 devices. Run TEST_BROWSER=1 node --test relay-test.mjs
for a Chromium round trip with a simulated GitHub endpoint on a temporary loopback port.
Use TEST_BROWSER=firefox for the Firefox tests with a Playwright Firefox installation.
For the optional browser-side fox-webusb check, point FOX_WEBUSB_XPI to a verified local copy of the
Mozilla Add-ons package (tested with 0.0.0.3) when running usb-test.cjs. It loads the two page scripts
in the temporary test browser only. The native messaging bridge and USB device are simulated.
It tests detection, missing host, ADB selection, capture and close. A real head unit, native host and
driver are still required to establish physical compatibility. No third-party extension is bundled.

## Interface / Theme

Basé sur LibreHU – https://github.com/LibreHU · Version modifiée autonome.
La Toolbox intègre les feuilles de style, les polices et le logo du site. Les menus ouvrent les pages du site
dans un nouvel onglet. La langue et le thème sont enregistrés pour cette origine. Enregistrez les journaux
avant de recharger la page. La version téléchargée fonctionne hors ligne, sans accès au relais privé.

Based on LibreHU – https://github.com/LibreHU · Standalone modified version.
The Toolbox embeds the site stylesheets, fonts and logo. Site links open a new tab. Language and theme
preferences apply to this origin. Save your logs before reloading. The offline download has no private relay.

## Sources

- [LibreHU website](https://github.com/LibreHU/librehu.github.io/tree/f211cbbd5a1cfc47568bbf8c5d633d078d9555e6)
  shared styles and shapes, Roboto Flex, site icon, adapted navigation, footer and language/theme controls.
  See ../../LICENSE-ADDITIONAL-TERMS.md. Toolbox-specific styling is in src/style.css.

- LibreHU diagnostic recipes adapted from tools/maxlogs.sh, tools/diag/librehu-wake-logs.sh,
  tools/appels-bt/librehu-appels.sh, librehu-fm.sh and librehu-logs-test.sh.

- [AC8227L scatter](https://github.com/LibreHU/android_device_alps_8227l_demo/tree/main/scatter)
- [AC8257 layouts](https://github.com/LibreHU/android_device_alps_ac8257_demo/tree/twrp/scatter)
- [LibreHU LK engine](https://github.com/LibreHU/librehu.github.io/blob/main/assets/lkpatch.js), used as is (same output as
  [lkpatch.py](https://github.com/LibreHU/android_device_alps_8227l_demo/tree/main/tools/lkpatch)).
- AGPL-3.0-or-later. Individual third-party notices for Roboto Flex, Lucide, fflate and the Tango ADB libraries
  are embedded in the HTML under About & licenses.
