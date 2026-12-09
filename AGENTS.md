# Agent instructions — ON2GO-CLOVER

## Reprise obligatoire
1. Lire `README.md`, `DEPLOY.md`, `.env.example`, `docs/listing/PACKAGE.md`, ce fichier et `WORKLOG.md`.
2. Lire l'issue [#2 — Mise en production du connecteur marchand ON2GO](https://github.com/takatakca/ON2GO-CLOVER/issues/2), les dernières notes du tableau global [foodhubca#105](https://github.com/takatakca/foodhubca/issues/105), et les notes Drive ON2GO Hub pertinentes.
3. Vérifier `main`, les PR, les workflows exacts et les preuves LIVE avant chaque tâche. Ne pas supposer que les états historiques sont actuels.
4. Ne pas refaire une tâche CLAIM/UPDATE de moins de 24 h; reprendre son « next step » ou choisir un lot indépendant.

## Règles de changement
- Ne jamais pousser directement sur `main`, ne jamais force-push; créer une branche et une PR.
- Ne fusionner que sa propre PR après revue et vérifications sur le SHA exact, conformément aux autorisations du propriétaire. Toute fusion peut déclencher Coolify.
- Ne jamais déployer la persistance SQLite actuelle : l'exigence du projet est PostgreSQL auto-hébergé sur Coolify. La migration doit être transactionnelle, testée et réversible.
- Préserver AES-256-GCM, l'AAD liée à l'identifiant marchand et les blobs de jetons chiffrés byte-for-byte lors de la migration.
- Ne jamais afficher, copier dans GitHub ou transmettre les secrets, jetons, cookies, codes OTP ou valeurs du coffre.
- Aucun achat, commande, paiement, changement de prix, installation Clover réelle, soumission App Market, modification DNS/Coolify ou envoi externe sans autorisation explicite de Matt pour cet item.
- Tests simulés ne sont pas des preuves d'installation, webhook, caisse, commande ou cuisine réels. N'annoncer LIVE que sur preuve datée et SHA exact.
- La vitrine statique `takatakca/on2goca` et le connecteur `takatakca/ON2GO-CLOVER` sont deux applications distinctes; ne pas confondre leurs domaines, marqueurs SHA ou flux.

## Journalisation
- Ajouter une ligne CLAIM avant le travail, UPDATE avant toute étape longue et environ toutes les 20 minutes, puis PAUSED/DONE avec la prochaine action exacte dans le tableau global #105.
- Ajouter une entrée newest-first dans `WORKLOG.md` pour chaque lot, avec branche/PR, statut, preuves et prochaine étape.
- Maintenir les notes Google Drive ON2GO Hub, sans écraser les entrées précédentes; conserver les cinq rubriques Connecté / Fait / Reste / Fichiers / Journal quand applicable.
- Signature obligatoire : `— signé : <agent> @ <où> · <AAAA-MM-JJ HH:MM HNE>`.

## Architecture et sécurité
- Node.js 24; port 3000; instance unique; origine HTTPS dédiée à confirmer; volume persistant et sauvegarde/restauration vérifiée.
- PostgreSQL est la cible; SQLite n'est pas acceptable pour la production.
- Le flux public expose uniquement les champs de répertoire approuvés; aucune donnée de commande, client, jeton ou identifiant privé Clover.
- Les permissions Clover visées restent Merchant Read et Inventory Read sauf approbation documentée.
- Garder les événements webhook validés, idempotents et persistés avant accusé de réception; ne jamais traiter les robots comme opérateurs de commande.
