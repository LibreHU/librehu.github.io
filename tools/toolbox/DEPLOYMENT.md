# Relais de diagnostic LibreHU — configuration serveur

Ce relais facultatif reste désactivé sur GitHub Pages. Le parcours publié est décrit dans [README.md](README.md#github-pages-et-dépôt-privé).

## Service

- Node 22 ou 24, HTTPS, stockage persistant pour les invitations, une instance. Seuls relay.mjs, src/github.mjs, src/report.mjs, src/private.mjs et leurs licences sont nécessaires au service. Ne jamais copier le dossier de travail, les fichiers de test, la session de prévisualisation ou un jeton de développement sur un serveur.
- Configurer LIBREHU_ORIGIN=https://librehu.github.io sans barre finale, LIBREHU_INVITES avec le chemin absolu d’un répertoire privé existant (mode 0700, hors du dépôt et de la zone servie), PORT et HOST en fonction du proxy. Le secret LIBREHU_GITHUB_TOKEN doit être un jeton dédié au seul dépôt privé LibreHU/LibreHU-diagnostics avec Contents en lecture/écriture et lecture des métadonnées. Le fournir via le gestionnaire de secrets de l’hébergeur.
- Lancer node relay.mjs api. N’exposer via HTTPS que POST et OPTIONS /api/reports. Limiter le débit et les tailles (12 Mio). Ne pas journaliser corps, identifiants, en-têtes ou chemins de classement. L’origine vérifiée limite les navigateurs. Chaque dépôt exige aussi une invitation à usage unique.
- Créer une invitation depuis une console privée avec node relay.mjs invite et le même volume. Conserver le code privé pour déchiffrer le rapport. Il expire pour l’envoi après 48 h. Ne jamais le copier dans un ticket, une commande shell ou un journal de déploiement. Une invitation de la maquette ne fonctionne pas sur un autre stockage.
- Vérifier la persistance après redémarrage, la rotation du secret et les limites du proxy. Après un incident, rapprocher les fichiers .pending du stockage privé et les rapports du dépôt avant toute réactivation. Archiver ou supprimer les invitations expirées.

## Envoi direct sur invitation

Sur une installation déjà reliée au dépôt, définir `LIBREHU_TOOLBOX_URL` avec l’URL complète de la page HTTPS configurée pour ce relais. Son origine doit correspondre à `LIBREHU_ORIGIN`. Depuis la console privée, exécuter `node relay.mjs invite`. Conserver le lien dans le gestionnaire de mots de passe et le transmettre en privé à une seule personne. La partie qui suit `#logs/` est aussi le code de déchiffrement. Ne jamais le publier ni le raccourcir. La page l’efface de la barre d’adresse. Après un rechargement, rouvrir le lien d’origine.

Le testeur récupère ses logs masqués, renseigne son pseudo et le problème, vérifie les informations détectées puis clique sur **Envoyer à LibreHU**. Le lien donne droit à un seul fichier sous 48 h. En cas de coupure, réessayer sans modifier les champs. Le relais accepte la preuve du même envoi jusqu’à expiration et refuse un autre contenu. Le dépôt ne reçoit ni lien ni code. Cette fonction exige une page connectée. Elle est inactive dans la version autonome.

## Site

La fonction reportsPage(html, origin) de reports-page.mjs configure une copie de la page pour le domaine HTTPS du relais, sans secret. Conserver index.html hors ligne intact, sans réseau. Aucun lien utilisateur ne définit la destination. Ne jamais activer owner-preview sur un site public. Conserver le guide LK historique. Intégrer le menu, les liens des tutos, les versions FR/EN et les mentions de confidentialité avec le générateur du site avant mise en ligne.

La notice doit couvrir le traitement local, la clé ADB du navigateur, l’accès invité, la conservation en historique Git, les destinataires et l’hébergeur, les durées, les demandes de suppression et le contact. Le pseudo, la description et les logs sont chiffrés. Plateforme, modèle, firmware, date et référence restent lisibles. Vérifier les règles de conservation et de suppression avec le propriétaire avant lancement.

## Recette

npm test et node build.mjs, puis TEST_BROWSER=chromium node --test relay-test.mjs et TEST_BROWSER=firefox node --test relay-test.mjs avec Playwright. GitHub simulé. Avant publication, valider le vrai relais HTTPS avec un rapport synthétique autorisé, sa réception, son classement, son déchiffrement et le refus d'une deuxième utilisation. Vérifier l’absence de secrets dans les fichiers statiques. Conserver une copie hors ligne pour revenir au mode local.

## Server setup

GitHub Pages serves static assets. Run the separate upload service with Node 22+ behind HTTPS.
In `tools/toolbox`, run `node relay.mjs api` with `LIBREHU_ORIGIN=https://librehu.github.io`,
`LIBREHU_INVITES` set to an existing private persistent directory outside the checkout (absolute path,
mode 0700), and a dedicated server-side `LIBREHU_GITHUB_TOKEN` limited to the private diagnostics
repository. Only POST and OPTIONS on `/api/reports` are exposed. Disable body and header logging.
Keep owner routes behind authentication on a separate private host. Never store invitation codes,
credentials or user reports in the website repository. The offline build cannot upload.
Before launch, test the real relay with a consented synthetic report, check replay protection
and document the processing, retention and deletion policy on the site.
