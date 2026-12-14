# Déploiement du connecteur ON2GO

Application Clover Canada `N4NYCJCZ17FF4`. Le journal portail du 30 octobre 2026 indique une fiche en brouillon, les permissions Merchant Read et Inventory Read et les plans Free, Base 50 CAD, Premium 100 CAD et VIP 150 CAD. Vérifier les plans existants avant toute modification.

## Hébergement

Candidat PostgreSQL uniquement, non autorisé en production. Utiliser le Dockerfile depuis la racine, port 3000, avec une base PostgreSQL dédiée, durable et sauvegardée. Appliquer explicitement migrations/001_connector.sql avant le démarrage. Conserver hors ligne la sauvegarde SQLite cohérente et la même clé de chiffrement. Voir docs/POSTGRES-CUTOVER.md. Terminer TLS au proxy. Passer le SHA Git réellement construit en argument SOURCE_COMMIT. Dans Coolify, activer l’inclusion du commit source. Conserver la vitrine on2go.ca servie par son dépôt et affecter une origine HTTPS dédiée au connecteur, ou configurer explicitement les routes au proxy en vérifiant les conflits. Le domaine de production du connecteur est à confirmer.

Configurer les valeurs de .env.example dans le coffre du service. CLOVER_TOKEN_KEY contient 32 octets aléatoires encodés en base64 et doit être conservée entre les déploiements. CLOVER_APP_ID est le client OAuth. CLOVER_CLIENT_ID est accepté comme alias. DATABASE_URL est obligatoire et doit désigner PostgreSQL. SQLite reste uniquement la source de migration hors ligne et un outil de tests; ON2GO_DB_PATH ne sélectionne pas le moteur de production. Pour le bac à sable, utiliser le client TE77CFFZC9394, les secrets correspondants, une base séparée et https://apisandbox.dev.clover.com.

ON2GO_LISTINGS associe en privé chaque marchand à ses renseignements approuvés. Une installation seule ne publie aucun article. Les heures, la cuisine, la marque et le lien sont fournis par le marchand. Les noms et les prix des plats disponibles sont lus dans Clover. Exemple fictif de structure :

```json
{"123456789ABCD":{"brand":"Restaurant exemple","kitchen":"Montréal","hours":"12 h–20 h","orderUrl":"https://example.invalid/commander","items":["ITEM_APPROUVE"]}}
```

## Portail Clover

1. Définir Site URL sur APP_BASE_URL, Alternate Launch Path sur /api/clover/connect/start et le retour OAuth sur /api/clover/connect/callback. Le serveur utilise le flux Code pour application confidentielle.
2. Pour valider le webhook, démarrer temporairement avec CLOVER_VERIFY_WEBHOOK=true. Enregistrer /api/clover/webhooks au portail. Lire le code arrivé dans la table PostgreSQL setup, uniquement dans la console privée du service. Après validation, affecter le code d’authentification de Clover à CLOVER_WEBHOOK_AUTH, désactiver le mode de vérification, redémarrer. La valeur de vérification et le secret des notifications ont des rôles distincts.
3. Abonner I, M et A. Le service valide les notifications et enregistre le besoin de resynchronisation avant de répondre. La désinstallation supprime les jetons et la fiche. Le processus relit les fiches configurées au plus toutes les cinq minutes hors changements, retire immédiatement une fiche invalidée et exclut toute projection de plus de dix minutes.
4. Configurer le proxy et la collecte de journaux pour exclure les requêtes OAuth complètes, les cookies et les en-têtes d’autorisation.

## Preuves à recueillir

- Depuis l’extérieur, GET /api/health doit retourner ON2GO-CLOVER et le SHA construit.
- Installer l’app sur un établissement autorisé. Valider le nom, les articles approuvés, le prix en cents et le lien du marchand dans /api/public/directory. Ce flux propre au connecteur nécessite un arrimage explicite avec la vitrine.
- Modifier un article de test dans Clover, constater la réception du webhook et la mise à jour du flux, puis remettre l’article à sa valeur initiale. Vérifier la désinstallation sur l’établissement de test et sa disparition du flux.
- Pour l’App Market, compléter les éléments français et anglais, les captures et la vidéo, puis faire approuver les textes juridiques et renseigner les URL avant la soumission. Valider chaque prestation commerciale annoncée avant de l’activer.

## Tests

Node.js 24. Exécuter npm test. Le workflow PostgreSQL validation a réussi 9/9 tests sur 1a4acda (49006618963). Le workflow Connector a réussi les tests applicatifs, mais échoue au démarrage HTTP (49006619052) : DATABASE_URL et service PostgreSQL manquent dans son environnement. Ne pas modifier ce workflow sans autorisation explicite. Une CI verte complète et un essai pg_dump/pg_restore restent obligatoires avant la bascule.

Pour plusieurs marques dans une cuisine Clover, la valeur associée au marchand peut aussi être une liste de fiches. Chaque fiche conserve ses propres articles autorisés, son lien, ses heures et son nom de marque. Une requête GET /api/public/directory?q=terme filtre sur la marque, l’établissement ou la cuisine, sans égard aux accents ni à la casse. La vitrine on2go.ca et son alias www peuvent lire ce flux dans le navigateur. Le flux exclut les identifiants Clover.

Si Clover a renouvelé un jeton avant une interruption du stockage, le connecteur réessaie avec le dernier jeton enregistré et utilise le flux de récupération uniquement lorsque Clover le propose explicitement.


## Candidate verification update — 2026-12-14

The latest PostgreSQL candidate is `feat/postgres-schema-20261211` at `f9156ce4c092be4b2ba4c8c15ecc76720966af81`. Both candidate workflows now pass:
- PostgreSQL validation run 49295975596: 10/10 tests passed, including an actual disposable PostgreSQL 16.16 `pg_dump -Fc` / `pg_restore` rehearsal, matching four-table fingerprints, AES-GCM decryptability, BIGINT and index checks.
- Connector run 49295975594: 12 application tests passed (8 PostgreSQL-only tests skipped in the no-DB npm invocation); Docker image smoke passed with an ephemeral PostgreSQL 16 service, applied schema, explicit DATABASE_URL, Sandbox-only Clover fixtures, exact SHA health, empty directory and HTTP 303 OAuth start.
- The smoke workflow change is candidate-branch-only. Main is unchanged. No merge or deployment is implied by CI success.

**Production remains NO-GO.** The connector's dedicated HTTPS origin, Coolify resource, PostgreSQL target, production backup and original encryption-key access are not confirmed. `on2go.ca` is a separate static directory site/repository, not the connector origin. Its DNS currently resolves, but fresh public probes on 2026-12-14 returned HTTP 503 on apex/www and release/health/directory routes. Do not interpret the Docker fixture as a production deployment or real Clover merchant certification.


## 2026-12-14 08:55 HNE — current verification and release gate

The final candidate is `feat/postgres-schema-20261211` at `b831266abfb316af57faea61066cb4c6be12c6cc`. Relative to implementation SHA `f9156ce4c092be4b2ba4c8c15ecc76720966af81`, the final three commits are documentation-only. Main remains `fb338a6344cea069281b564dd94a135b4e160e7d`; candidate/main are diverged (28 ahead, 1 behind).

- PostgreSQL validation [49297927861](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49297927861): SUCCESS, 10/10 pass, 0 fail, 0 skip; PostgreSQL, pg_dump and pg_restore 16.16; fixture archive SHA-256 `70ecc74bebd54e21eea649083eb577f0d3e9a039e92520bc451d058577726366`; four fixture-table fingerprints match after restore.
- Connector [49297927529](https://github.com/takatakca/ON2GO-CLOVER/actions/runs/49297927529): SUCCESS; npm test 21 total, 12 pass, 9 skipped, 0 fail; Docker smoke passed with disposable PostgreSQL 16 and Clover Sandbox fixtures. Exact-release health, empty directory and OAuth-start 303 passed.
- No real merchant OAuth, webhook, production database import, backup/restore, or POS/order acceptance has been certified. PR #6 and #7 remain open drafts; candidate branch has no PR.

**Production remains NO-GO.** The connector-specific HTTPS origin, dedicated Coolify resource, production PostgreSQL target/credentials, original SQLite volume, encryption key, immutable backup and owner-approved cutover window are not available. Coolify is reported HTTP 503. Do not use `on2go.ca` as the connector origin; it belongs to the separate static directory. No merge, deployment, production write or Clover merchant action is authorized by this note.


## 2026-12-14 09:48 HNE — compatibilité de l’URL Clover et de l’origine du connecteur

**État du portail connu par preuve historique, à revalider en lecture seule avant toute action :** la note Drive du 2026-10-30 pour l’App ID production `N4NYCJCZ17FF4` indique Site URL `https://on2go.ca/`, réponse OAuth `Code`, app toujours `DRAFT` et aucune soumission. L’inventaire Clover du 2026-10-28 indique aucun webhook configuré pour ON2GO; la note du 2026-10-30 dit que les webhooks ont été laissés intacts. Permissions visées : Merchant Read et Inventory Read.

Le code construit `redirect_uri` à partir de `APP_BASE_URL`. Clover exige que le `redirect_uri` soit un sous-chemin valide du Site URL enregistré et que le domaine et le schéma correspondent exactement ([documentation OAuth Clover](https://docs.clover.com/dev/docs/oauth-flows-in-clover)). Or `on2go.ca` est servi par le dépôt distinct de l’annuaire statique `takatakca/on2goca`; aucune preuve ne confirme qu’un reverse proxy y route actuellement `/api/clover/*` vers ce connecteur. Le domaine dédié du connecteur reste non identifié.

**Décision propriétaire requise avant configuration LIVE :** soit conserver `https://on2go.ca/` comme Site URL et prouver/configurer explicitement le routage proxy des routes OAuth et webhook vers le service dédié; soit autoriser le changement du Site URL, de l’Alternate Launch Path et de l’URL webhook vers l’origine HTTPS dédiée. Ne pas deviner `APP_BASE_URL`, ne pas modifier le portail, DNS ou Coolify sans autorisation. Le lecteur web n’a pas pu récupérer les routes publiques testées pendant cette reprise; aucun nouveau code HTTP n’est revendiqué.
