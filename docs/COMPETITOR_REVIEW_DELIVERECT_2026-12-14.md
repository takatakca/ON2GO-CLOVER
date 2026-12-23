# Deliverect — analyse concurrentielle Clover (Canada)
Date de recherche : 2026-12-14
Périmètre : connecteur ON2GO Clover / annuaire et commande directe. Il s'agit d'un addendum Clover-spécifique au benchmark Deliverect déjà présent dans le NOTEPAD ON2GO Hub, pas d'une nouvelle analyse générale Food Hub.

## 1. Pourquoi Deliverect est un concurrent direct
La page officielle Deliverect Canada décrit une intégration Clover bidirectionnelle : agrégation des commandes des plateformes vers Clover, et synchronisation des menus depuis Clover vers Deliverect. La page précise que le service est disponible au Canada et nécessite un abonnement Clover ainsi qu'un abonnement Deliverect.
Source : https://www.deliverect.com/en-ca/integrations/clover

L'article publié sur le blogue officiel Clover précise les fonctions opérationnelles annoncées :
- commandes Uber Eats, DoorDash, Skip et autres canaux regroupées sur un seul appareil;
- envoi de la commande acceptée directement dans Clover, puis vers la cuisine;
- synchronisation multicanale des menus;
- ajustement automatique de l'inventaire à l'acceptation d'une commande et possibilité de mettre un article en pause;
- menus multiples selon des périodes différentes et rapports par canal, emplacement et article.
Clover publie dans cet article une fourchette de 69 à 149 $ par mois, plus des frais d'installation uniques, calculée selon le volume de commandes par emplacement. La devise et les conditions commerciales actuelles ne sont pas précisées dans l'article; il faut obtenir une soumission à jour avant comparaison tarifaire.
Source : https://blog.clover.com/ca/track-and-manage-your-online-orders-with-deliverect

Le site canadien de Deliverect présente aussi, à l'échelle de sa plateforme, la commande directe par site et application de marque, la commande QR, la restauration d'entreprise et la gestion des marketplaces. La page Clover ne prouve pas que chaque module est inclus dans l'intégration Clover standard : distinguer les modules et les abonnements.
Source : https://www.deliverect.com/en-ca/integrations/clover

## 2. Position documentée d'ON2GO
Le package Clover ON2GO décrit une couche de découverte publique : annuaire de restaurants et de marques, recherche par cuisine/établissement, heures, plats publics et lien de commande du marchand. Le contrat public doit rester en lecture seule et exclure commandes, clients, paiements, identifiants marchands et jetons.
Le README prévoit Base 50 $/mois, Premium 100 $/mois et VIP 150 $/mois. La note de portail du 2026-10-30 indique les montants Canada CAD correspondants, mais l'application N4NYCJCZ17FF4 était encore DRAFT et non soumise. Ces montants ne sont donc pas une preuve de disponibilité commerciale actuelle.

Les paramètres Clover historiques indiquent uniquement Merchant Read et Inventory Read; Orders, Customers et Payments n'étaient pas demandés. Le VIP décrit une commande directe qui deviendrait une commande Clover via Food Hub, mais ce flux ne peut pas être promis avec les permissions actuellement documentées : il exige une décision de portée et une validation Clover supplémentaires.

## 3. Comparaison utile
| Dimension | Deliverect + Clover | ON2GO Clover — état documenté |
|---|---|---|
| Agrégation Uber/DoorDash/Skip vers Clover | Fonction publiée | Pas démontrée par le connecteur actuel |
| Menu Clover vers canaux externes | Synchronisation bidirectionnelle annoncée | Projection publique approuvée et synchronisation d'inventaire prévues; disponibilité LIVE non certifiée |
| Stock / articles épuisés | Ajustement d'inventaire et mise en pause annoncés | Webhooks et retrait des articles indisponibles prévus; webhook réel non certifié |
| Menus multiples / horaires par canal | Menus multiples et plages horaires annoncés | Annuaire multi-marques et cuisines documenté; parité multicanale non démontrée |
| Analytique par canal/emplacement/article | Rapports annoncés | Tendances publiques envisagées; pas de reporting opérationnel certifié |
| Découverte locale multi-marques | Pas le centre de la page d'intégration Clover | Différenciateur central de l'annuaire ON2GO |
| Commande directe | Deliverect commercialise aussi des modules 1P de site/app et QR; périmètre Clover standard à confirmer | Liens directs documentés; commande créée dans Clover non certifiée |
| Prix | Article Clover : 69–149 $/mois + frais d'installation; devis actuel à confirmer | Plans projetés : 50/100/150 CAD/mois; app encore en brouillon |

## 4. Avantage défendable pour ON2GO
Ne pas tenter de battre Deliverect uniquement sur l'agrégation des marketplaces : Deliverect a déjà une intégration Clover reconnue, un éventail de canaux, la synchronisation de menus, les contrôles d'indisponibilité et des rapports. Le positionnement différenciant d'ON2GO devrait être :
1. découverte locale bilingue et annuaire public multi-marques;
2. parcours de commande direct du consommateur vers la marque et la succursale choisies;
3. gestion cohérente de plusieurs marques/cuisines d'un même opérateur ou d'une cuisine partagée;
4. liaison native et maîtrisée à Clover/Food Hub, avec prix, disponibilité et provenance vérifiables;
5. forfaits simples par marchand/emplacement, si le modèle économique et les fonctions sont réellement livrés.

Le prix n'est pas à comparer comme une équivalence stricte : le modèle Deliverect publié est lié au volume de commandes par emplacement et à des frais d'installation; les paliers ON2GO sont des forfaits d'application encore non publiés. Définir clairement l'unité de facturation, le nombre de succursales, les limites de volume, les frais d'installation et les fonctions incluses avant d'afficher un avantage tarifaire.

## 5. Écarts bloquants avant toute promesse de parité
- Connecteur : origine HTTPS et ressource Coolify dédiées non identifiées; aucun SHA de production servi ni déploiement natif Coolify prouvé.
- Base : main utilise encore SQLite; la branche PostgreSQL est candidate et non fusionnée/non déployée.
- Clover : l'état du portail n'a pas été relu aujourd'hui; la dernière note connue le décrit en DRAFT, Site URL https://on2go.ca/, OAuth Code et aucun webhook ON2GO configuré dans le dernier inventaire.
- OAuth : la documentation Clover exige que redirect_uri soit un sous-chemin valide du Site URL et que schéma/domaine correspondent exactement. L'Alternate Launch Path utilise également le même domaine de base. Choisir soit le proxy explicite depuis on2go.ca, soit une origine dédiée avec mise à jour autorisée du portail.
- Permissions : Merchant Read + Inventory Read seulement dans la dernière note; ne pas annoncer la création de commandes ou le paiement Clover tant que les permissions Orders/Ecommerce/Payments nécessaires n'ont pas été approuvées et validées.
- Acceptation : aucune installation réelle, aucun webhook marchand réel, aucune commande test autorisée, aucun ticket KDS/bon d'impression ni remboursement bout en bout certifié.

## 6. Recommandation
Positionner ON2GO comme une couche de découverte locale et de commande directe multi-marques connectée à Clover, plutôt que comme un agrégateur de livraison généraliste. Priorité technique : finir la base PostgreSQL et la restauration, identifier l'origine et le service du connecteur, prouver OAuth + webhooks + disponibilité, puis faire approuver le périmètre Orders et valider une commande autorisée jusqu'à Clover et la cuisine. Tant que ces preuves n'existent pas, l'application reste NON FINALISÉE / NO-GO LIVE et le discours commercial doit rester au stade des fonctions prévues.

## Sources externes
- Deliverect Canada, intégration Clover : https://www.deliverect.com/en-ca/integrations/clover
- Clover Blog, Deliverect et Clover : https://blog.clover.com/ca/track-and-manage-your-online-orders-with-deliverect
- Clover OAuth flow overview : https://docs.clover.com/dev/docs/oauth-flows-in-clover

— signé : GPT-6.2 @ ChatGPT · 2026-12-14 16:00 HNE
