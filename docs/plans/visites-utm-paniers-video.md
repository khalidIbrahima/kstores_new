# Plan — Visites, campagnes UTM, paniers et vidéos motion pour KapitalStores

> Fichier de suivi : tout agent ou compte peut reprendre le travail à partir d'ici. Le mettre à jour à chaque découverte
> importante et à la fin de chaque lot (section « Avancement » en bas).
> Rédigé le 17 déc. 2026 à partir du système déjà en production sur Maison Kodda.
> Dépôt de référence : `khalidIbrahima/maison-kodda` (Vite + React). Ici : `khalidIbrahima/kstores_new` (Next.js 16).

## Demande de Khalidou

« Je veux mettre en place le même système UTM et vue sur KapitalStores, et les vidéos motion. »

Ses réponses (17 déc.) :
- **Périmètre** : les quatre blocs.
  - Provenance et campagnes UTM.
  - Villes et régions.
  - Suivi des paniers.
  - Vidéos motion.
- **Vidéos** : de **nouveaux styles « tech »**, pensés pour l'électronique (pas les styles de Kodda : Éditorial, Rythmé, Atelier). **Prototypes avant** de construire.
- **Historique** : on **garde** les ~7 550 visites déjà enregistrées (`page_visits`) dans les nouvelles statistiques.

## Règles de travail (Khalidou)

- **Plan d'abord**, puis tenir ce fichier à jour.
- **Décisions** : les petits détails, tu les tranches toi-même en privilégiant l'esthétique, la performance, la fiabilité et la sécurité, puis tu le lui dis. Les **choix produit**, tu les lui demandes.
- **Affichage** : mobile d'abord, et très bon aussi sur grand écran.
- **Regarder ce qu'on produit** avant de le montrer : captures 390 px et 1440 px, images clés des vidéos.
- **Vérifier la réalité** (reproduire, regarder la prod) avant d'affirmer quoi que ce soit sur le comportement de l'app.
- **Tests (e-mails, commandes, connexions)** : uniquement avec **sa propre adresse e-mail** (la lui demander si besoin). Jamais de commande, d'e-mail ou de WhatsApp de test envoyé à quelqu'un d'autre.
- **Base de données** :
  - tester d'abord sur un Postgres jetable ou un Supabase local ;
  - SQL rejouable, sans DELETE ni DROP de données existantes ;
  - **demander avant** d'appliquer en prod.
- **Déploiements** : regroupés, peu nombreux, **avec son accord** à chaque fois (« slow down … juste sur les déploiements »).
- **Secrets** : jamais dans le dépôt ni dans le chat. Khalidou pose lui-même les secrets (Vercel, Supabase).
- **Code tiers** : ne pas exécuter de code téléchargé sans l'avoir lu.

## Repères techniques KapitalStores

- **Stack et hébergement**
  - Next.js 16.1.6, React 19, Tailwind 4, `@supabase/supabase-js`. Nom du paquet : `technova`.
  - Prod : kapitalstores.com. Vercel : projet `kstores-new` (prj_fXJeWvX7MxI0qvLwmaVAkiwoe6EK), équipe team_h3ZStexhTUmwANATjEgGSSGf.
  - Supabase : `prszfxibvgjeqxadzbfo` (« kstores »). SQL manuel dans `db/*.sql` (pas de dossier de migrations).
- **Admin**
  - Pages sous `/admin`, sur le même domaine que la boutique.
  - Admin = `profiles.is_admin = true`.
  - Les routes `/api/admin/*` vérifient la session avec `src/lib/admin-auth.ts` (clé service côté serveur). Il n'y a pas de fonction SQL `is_admin()`.
- **Suivi actuel**
  - `src/lib/analytics.ts` insère directement depuis le navigateur (clé publique) dans :
    - `page_visits` : page_path, session_id (sessionStorage `ks-session-id`), user_agent, referrer ; colonnes `ip_address`, `location`, `user_id` présentes ;
    - `product_views` : ~2 440 lignes.
  - `src/components/AnalyticsTracker.tsx` ignore `/admin`.
  - Page admin `src/app/admin/analytics/page.tsx` (« Statistiques », 7/30/90 j).
  - `src/app/api/analytics/route.ts` est vide ; PostHog a été retiré.
  - Première visite le 23 juil. 2025 ; 200 visites sur les 30 derniers jours.
- **Panier**
  - `src/context/CartContext.tsx`, localStorage `technova-cart`, lignes `{ product, quantity }`. Le coloris n'est pas gardé dans le panier.
  - Les tables `abandoned_carts` et `abandoned_cart_items` existent avec 0 ligne. Elles sont prévues pour la relance (nom, e-mail, téléphone) et ne sont pas utilisées. Ne pas s'en servir pour ce suivi anonyme, et ne pas les supprimer.
- **Commande**
  - `src/app/checkout/page.tsx` insère **directement** dans `orders` et `order_items` depuis le navigateur.
  - Le `total` et les `price` sont calculés par le navigateur.
  - Ensuite : Wave (`/api/wave`) et les notifications.
- **Produit** (`src/lib/types.ts`)
  - Prix : `price`, `old_price`.
  - Images : `image_url`, `image_url1..4`.
  - Promotion : `promotion_active`, `promotion_start_date`, `promotion_end_date`, `promotion_percentage`.
  - Autres : `colors`, `properties` (caractéristiques), `slug`, `stock`/`inventory`.
  - Vérifier dans `ProductCard` / `PromotionBadge` quel champ porte le prix réellement payé.
- **Partage** : `src/components/SocialShareButtons.tsx` (Facebook, X, WhatsApp, copier le lien), sans UTM.
- **Marque**
  - Logo « C » : K sombre plein sur badge vert `#22c55e`, éclair blanc (`public/logo.svg`, `docs/plans/logo-c.md`).
  - Instagram k.stores.sn. Monnaie : F CFA.

---

## Lot 0 — Sécurité des commandes (À FAIRE EN PREMIER, avant tout le reste)

Constat du 17 déc. 2026, vérifié en base en se plaçant dans le rôle `anon` à l'intérieur d'une transaction annulée. Seuls des comptages ont été lus, aucune donnée.

| Table | Problème | Effet |
|---|---|---|
| `orders` | Politique SELECT « Admins can view all orders » avec condition `true` (rôle public) | **N'importe quel visiteur, avec la clé publique, lit les 52 commandes, toutes avec nom, téléphone, e-mail et adresse** |
| `orders` | Politique UPDATE « OrderUpdate » avec `true` / `true` | N'importe qui peut modifier n'importe quelle commande, y compris `status`, `payment_status` et `total` |
| `order_items` | SELECT `true`, DELETE `true` | Toutes les lignes sont lisibles, et supprimables par n'importe qui |
| `newsletter_subscribers` | SELECT, UPDATE et DELETE `true` | La liste est lisible et effaçable par n'importe qui (0 ligne aujourd'hui) |
| `supplier_orders`, `supplier_product` | RLS désactivé, tous les droits pour `anon` | 12 commandes fournisseur lisibles et modifiables par n'importe qui |
| Commande | `total` et prix des lignes envoyés par le navigateur | Commande possible à un prix choisi par le client |

**Attention : une partie du site dépend de ces failles.** Fermer les politiques sans rien changer d'autre casserait le site :
- **Commande** : `checkout/page.tsx` fait `insert(...).select().single()` en anonyme, ce qui a besoin du SELECT.
- **Suivi de commande** :
  - `orders/track/page.tsx` charge jusqu'à **200 commandes récentes** côté navigateur, puis filtre. Toutes les commandes partent donc chez chaque visiteur qui cherche la sienne.
  - `orders/track/[id]`, `checkout/confirmation/[orderId]` et `checkout/success` lisent aussi en anonyme.
- **Admin** : ces pages lisent `orders` avec le client navigateur au lieu de `/api/admin/*` :
  - `admin/page.tsx`, `admin/orders`, `admin/orders/[id]`, `admin/reports`, `admin/guest-customers`, `admin/support` ;
  - `admin/products/[id]` pour `order_items`.

À faire, sur une branche dédiée, après validation de Khalidou :

1. **Créer la commande côté serveur** : route `/api/orders` (clé service) ou RPC `security definer` `create_order`.
   - Recalculer les prix depuis `products`, promotion en cours comprise. Ignorer le prix du navigateur.
   - Contrôler les quantités (1..N), que le produit est actif et qu'il est en stock.
   - Brancher Turnstile s'il n'y est pas déjà (`src/components/Turnstile.tsx` et `src/lib/turnstile.ts` existent).
   - Renvoyer seulement l'id et ce qu'il faut pour Wave.
   - Garder la suite telle quelle : Wave, notifications, Telegram, WhatsApp, e-mail.
2. **Suivi de commande** : une RPC ou une route qui renvoie **une** commande.
   - Entrée : id de la commande (uuid) et téléphone ou e-mail du client.
   - Sortie : seulement les champs utiles au suivi.
   - Supprimer la lecture des 200 commandes.
3. **Admin** : toutes les lectures et écritures passent par `/api/admin/*` (déjà en place pour une partie), ou par une politique `exists(select 1 from profiles where id = auth.uid() and is_admin)`.
4. **Politiques**
   - `orders` et `order_items` :
     - SELECT réservé au propriétaire (`user_id = auth.uid()`, sans le cas `user_id is null`) et aux admins ;
     - UPDATE et DELETE réservés aux admins ;
     - INSERT anonyme retiré une fois l'étape 1 en ligne.
   - `newsletter_subscribers` : INSERT seul pour le public (via `/api/newsletter`), tout le reste pour les admins.
   - `supplier_*` : activer le RLS, accès admin et service seulement.
5. **Ordre de mise en ligne** :
   1. le code, qui n'a plus besoin des droits anonymes ;
   2. une commande de test passée en prod par Khalidou avec sa propre adresse ;
   3. seulement ensuite, le SQL qui ferme les politiques.
6. **Tests**
   - Postgres jetable : `anon` ne lit aucune commande et son UPDATE est refusé.
   - Une commande envoyée avec un faux prix est enregistrée au prix réel.
   - Parcours complet en local : panier, commande, Wave en mode test si possible, suivi, admin.

> Après la fermeture, prévenir Khalidou que ces données étaient lisibles jusque-là. C'est à lui de juger s'il y a quelque chose à faire au-delà.

### Lot 0 — constats complémentaires (lecture du code, 17 déc.)

Rien n'a été lu en prod. Ce qui suit vient du code ; les points marqués « à vérifier » demandent la requête en lecture seule plus bas.

- **`auth.uid()` ne sert à rien ici**
  - Les clients et les admins connectés avec Google n'ont **pas de session Supabase** : pour la base, ils sont `anon`.
  - Les comptes e-mail ont une session, mais `profiles.id` est tiré au hasard à la création du profil, et `orders.user_id` vaut `profiles.id`. Donc `user_id = auth.uid()` ne correspond à personne.
  - **Conséquence** : la politique « propriétaire » du point 4 ne marcherait pas. Toutes les lectures de commandes (client, suivi, admin) doivent passer par le serveur, et la base ne donne **aucun** droit à `anon` ni à `authenticated` sur ces tables.
- **`profiles` (à vérifier, probablement grave)**
  - `AuthContext` lit, crée et modifie les profils Google **en anonyme**, et `admin/users` change `is_admin` depuis le navigateur.
  - Si la politique UPDATE de `profiles` est ouverte comme celle d'`orders`, **n'importe qui peut se donner `is_admin = true`**, puis utiliser toutes les routes `/api/admin/*` (clé service). C'est plus grave que la lecture des commandes.
- **Relais ouverts**
  - `/api/order-confirmation` : envoie un e-mail depuis `noreply@kapitalstores.com`, avec le contenu reçu, à l'adresse reçue, sans contrôle. Envoie aussi une alerte Telegram.
  - `/api/order-status` : même chose pour les e-mails de statut.
  - `/api/whatsapp` : envoie n'importe quel message WhatsApp à n'importe quel numéro avec le compte Twilio. Aucun code ne l'appelle.
- **Jeton Twilio public (à vérifier)** : `src/lib/whatsapp.ts` lit `NEXT_PUBLIC_TWILIO_AUTH_TOKEN` et appelle Twilio **depuis le navigateur**. Si cette variable est remplie dans Vercel, le jeton est dans le JavaScript public du site, et il faudra le changer chez Twilio une fois le code corrigé.
- **Prix** : le prix payé est `products.price` (`ProductCard` barre `old_price`). Les dates de promotion ne sont appliquées nulle part : l'admin change `price` lui-même. Le serveur prendra donc `products.price`.
- **Stock** : la boutique n'affiche ni ne contrôle le stock (`inventory` / `stock`). Seul `isActive` filtre les produits.
- **Retour Wave** : `success_url` mène à `/orders?success=true&order=…`, une page réservée aux clients connectés, qui ignore ces paramètres. Un client invité qui vient de payer arrive sur une page vide.
- **Newsletter** : `/api/newsletter` écrit avec la clé publique (upsert). Il faut passer à la clé service avant de fermer la table.
- **Admin dans le navigateur** : en plus des lectures listées plus haut, `admin/orders/[id]` **modifie** `orders` directement (remise, frais de livraison, lignes), et `supplier-orders`, `suppliers`, `newsletter`, `users` et `customers` lisent leurs tables directement.
- **Postgres** : un Postgres 16 est disponible dans l'espace de travail pour les tests. Le réseau de l'espace de travail ne joint ni kapitalstores.com ni Supabase.

### Lot 0 — état réel de la base (lu le 17 déc. avec le connecteur Supabase, lecture seule)

Seuls des comptages et la structure ont été lus, aucune donnée personnelle.

- **`profiles` — confirmé, grave** : politique UPDATE « Enable update for users based on id » avec `true`, DELETE `true`, SELECT `true`. N'importe qui peut lire les 44 profils (e-mails), les supprimer, ou **se donner `is_admin = true`** (4 admins aujourd'hui).
- **Création de profil cassée depuis le 2 avr. 2026** : `profiles.id` n'a pas de valeur par défaut, et le navigateur insère sans id. Aucun profil n'a été créé depuis : les nouveaux clients Google n'ont pas de profil, et leurs commandes n'ont pas de `user_id`. La route serveur corrige ça.
- **Fonctions `SECURITY DEFINER` appelables avec la clé publique** :
  - sans contrôle : `create_guest_order` (crée une commande au prix choisi), `update_store_settings` (version à 18 paramètres : moyens de paiement, coordonnées de la boutique…), `update_whatsapp_settings`, `create_abandoned_cart_notification`, `mark_notification_*` ;
  - avec un contrôle, mais inutiles à exposer : `toggle_admin`, `get_*_stats`, `test_delivery_items_access`.
  - Aucune n'est appelée par le site.
- **Autres tables ouvertes à tous** : `deliveries` et `shipping_agencies` (tous droits), `payments` (lecture et modification). Elles sont ajoutées au Lot 0 (seul l'admin s'en sert). Restent ouvertes pour un lot suivant : `favorites` et `notifications` (utilisées par la boutique dans le navigateur), et `page_visits` / `product_views` (Lot 1).
- `orders."userGeolocation"` est de type **text** (le JSON y est rangé en texte).
- Prix : un trigger (`calculate_promotion_price`) recalcule `products.price` depuis `old_price` et `promotion_percentage`. `products.price` est donc bien le prix à payer.
- Aucun trigger de stock à la création de commande. Le stock est rendu à l'annulation et décompté à la livraison.
- **Jeton Twilio** : vérifié au build. Sur `main`, `NEXT_PUBLIC_TWILIO_AUTH_TOKEN` se retrouve dans 2 fichiers JavaScript publics ; sur la branche, dans aucun.

### Lot 0 — solution proposée (en attente de l'accord de Khalidou)

Principe : **la base ne fait confiance qu'au serveur.** Les tables sensibles n'ont plus aucun droit pour `anon` ni pour `authenticated`. Seules les routes Next.js, avec la clé service, y accèdent, après leurs propres contrôles.

1. **`POST /api/orders`** : création de commande.
   - Reçoit : nom, téléphone, e-mail facultatif, adresse, position facultative, lignes `{product_id, quantity}`, jeton Turnstile. **Aucun prix.**
   - Contrôles :
     - champs bornés en longueur ;
     - 1 à 30 lignes, quantité entière de 1 à 50 ;
     - produits existants et `isActive` ;
     - Turnstile, comme sur Contact et Connexion.
   - Prix et total : recalculés depuis `products.price`. Les frais de livraison restent « à déterminer » par l'admin, comme aujourd'hui.
   - `user_id` : tiré de la session (cookie ou jeton), jamais du corps de la requête.
   - **Écriture atomique** : une fonction SQL `create_order(p jsonb)`, exécutable **seulement par `service_role`**, insère la commande et ses lignes dans la même transaction.
   - Notifications envoyées **par le serveur**, avec les valeurs de la base : e-mails client et admin, Telegram, WhatsApp. Le contenu des messages ne change pas.
   - Renvoie : l'id, le total et les lignes à afficher. Le navigateur appelle ensuite `/api/wave` comme aujourd'hui (cette route lit déjà le montant en base).
2. **Relais fermés**
   - `/api/order-confirmation` disparaît comme route publique : son code devient une fonction appelée par `/api/orders`.
   - `/api/order-status` exige une session admin et lit l'e-mail en base.
   - `/api/whatsapp` exige une session admin.
   - WhatsApp passe côté serveur, avec des variables **sans** `NEXT_PUBLIC_`. Khalidou les pose lui-même dans Vercel.
3. **Suivi de commande**
   - `POST /api/orders/track` : numéro court (8 caractères) ou complet, **plus** le téléphone ou l'e-mail de la commande. Renvoie seulement les commandes où les deux correspondent. Comparaison du téléphone sur les 9 derniers chiffres.
   - `GET /api/orders/[id]` : la page `/orders/track/<uuid>` et les pages de confirmation, avec seulement les champs du suivi et de la facture.
   - Fin de la lecture des 200 commandes.
   - Le retour Wave mène à `/orders/track/<id>`.
4. **Espace client** : `GET /api/me/orders` (session Google ou e-mail → profil → commandes) pour `/orders` et `/profile`.
5. **Admin** : routes `GET` sous `/api/admin/*` pour toutes les lectures listées. Les modifications faites dans le navigateur passent par les routes `PATCH` et `POST` qui existent déjà. `/api/newsletter` passe à la clé service.
6. **SQL `db/securite-commandes.sql`**
   - Rejouable, sans DELETE ni DROP de données.
   - Supprime les **politiques** existantes de `orders`, `order_items`, `newsletter_subscribers`, `supplier_orders`, `supplier_order_items` et `supplier_product`.
   - Active le RLS partout et retire les droits de table à `anon` et `authenticated`.
   - Ajoute `create_order`.
   - `profiles` : traité à part, après lecture des politiques réelles (lot 0 bis si besoin).
7. **Tests**
   - Postgres jetable : rôles `anon`, `authenticated` et `service_role` comme chez Supabase, politiques actuelles recopiées, SQL joué **deux fois**. Puis vérifier :
     - `anon` et `authenticated` ne lisent, ne modifient et ne suppriment rien ;
     - `create_order` refuse `anon` ;
     - un faux prix est remplacé par le prix réel ;
     - un produit inactif et une quantité hors bornes sont refusés.
   - Tests unitaires des routes (validation, correspondance du téléphone).
   - `npm run build` et `npm run lint` ; captures 390 et 1440 px du paiement et du suivi.
   - Parcours complet en local si un Supabase local peut tourner ici ; sinon, le dire à Khalidou.
8. **Mise en ligne** : inchangée (code, puis commande de test de Khalidou, puis SQL), chaque étape avec son accord.

**Requête en lecture seule demandée à Khalidou** (éditeur SQL Supabase). Elle donne les politiques et les colonnes réelles, pour le Postgres jetable et pour le SQL :
```sql
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies where schemaname = 'public' order by 1, 2;

select c.relname, c.relrowsecurity
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' order by 1;

select table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in ('orders','order_items','products','profiles','newsletter_subscribers',
                     'supplier_orders','supplier_order_items','supplier_product')
order by table_name, ordinal_position;
```

---

## Lot 1 — Visites, provenance, campagnes UTM, villes et régions

Reprendre l'architecture de Kodda, décrite dans ses docs `statistiques.md`, `visites-villes.md` et `campagnes-paniers.md` (dépôt maison-kodda).

### Principe
```
navigateur (src/lib/track.ts) ──POST /api/track (même origine)──▶ route Next.js src/app/api/track/route.ts
  {kind, path, product_id, source, campaign, device}               + IP (x-real-ip), pays/région/ville (en-têtes x-vercel-ip-*)
                                                                   + user-agent + sig = TRACK_SECRET (variable serveur)
                                                  ──rpc track(p)──▶ Supabase public.track(p) : n'écrit que si sig correspond
```

**Pourquoi** : aujourd'hui, n'importe qui peut insérer de fausses visites avec la clé publique, et l'IP comme le lieu ne sont pas fiables. Les en-têtes `x-vercel-*` sont posés par Vercel et le client ne peut pas les imposer.

### Route `/api/track` (Kodda : `api/track.ts`)
- **Origines acceptées** : `kapitalstores.com`, `www.`, les prévisualisations `kstores-new*.vercel.app`, `localhost`.
- **Corps** : 4 Ko au plus.
- **Réponse** : **toujours 204**, jamais d'erreur visible. Elle attend Supabase 2 s au plus.
- **Sans `TRACK_SECRET`** : 204, rien n'est envoyé.
- **Appareil de l'équipe** (voir plus bas) : rien n'est envoyé.

### Navigateur (Kodda : `src/track.ts`, `src/source.ts`)
- **Envoi** : un petit `fetch` keepalive, sans supabase-js.
  - Pages vues : au repos du navigateur (`requestIdleCallback`).
  - Actions (ajout au panier, commande) : tout de suite.
  - Rien sur `/admin`.
- Ce module remplace les insertions de `src/lib/analytics.ts` (`trackPageVisit`, `trackProductView`). `AnalyticsTracker` appelle le nouveau module.

### Provenance (copier `src/source.ts` de Kodda et ses tests)
- **Ordre de lecture** :
  1. `utm_source`, avec les alias ig → instagram, fb → facebook, wa → whatsapp, tg → telegram, twitter → x, msg → messenger, an → audience_network. Les valeurs Meta `{{site_source_name}}` sont couvertes par ces alias.
  2. Sinon un identifiant de clic : `fbclid` (instagram si le référent est instagram.com), `gclid`, `ttclid`.
  3. Sinon le domaine du référent, ou `direct`.
- **Moment** : lue à l'arrivée, avant toute navigation interne, puis gardée pour la session (sessionStorage).

### Campagne
- `utm_campaign` nettoyé : minuscules, sans accents, `[a-z0-9_-]`, 40 caractères. C'est la même règle que `slugCampaign` de Kodda.
- Gardée pour la session, comme la provenance.

### Types d'événements
- `view` : page vue. Sur une fiche produit, l'événement porte le `product_id`, ce qui remplace `product_views`.
- `cart` : ajout au panier.
- `checkout` : commande enregistrée.
- `panier` : état du panier (lot 2).

### Vie privée (comme Kodda)
- **IP** : jamais stockée. Visiteur = SHA-256(sel du jour + IP + user-agent). Le sel est aléatoire et supprimé après 2 jours.
- **Robots ignorés** : user-agent vide, ou contenant bot, crawl, spider, headless, lighthouse, preview, facebookexternalhit, whatsapp.
- **Limites** : 120 événements par heure et par visiteur ; rétention de 90 jours.
- **Attention** : `page_visits` a une colonne `ip_address`. Vérifier si elle est remplie et le signaler à Khalidou. Le nouveau système ne s'en sert pas.

### Appareil de l'équipe
- À l'ouverture de l'admin, si la session admin est valide, poser le cookie `ks_equipe=1` (Secure, SameSite=Lax, 400 jours, rien de personnel).
- Avec ce cookie, ni le navigateur ni `/api/track` n'envoient quoi que ce soit.
- Un interrupteur « Compter mes visites de la boutique » dans Statistiques permet de le retirer.

### Régions
- Enregistrer `x-vercel-ip-country-region`.
- **Sénégal** : noms des 14 régions, plus une table ville → région pour les lignes qui n'ont pas de région. Copier `private.norm_city`, `private.sn_region`, `private.region_name` et `private.visit_region` de la migration Kodda `20261216090000_visites_regions.sql`.
- **Centres de données** : copier la liste des villes (`private.dc_city`). Ces visites sont exclues des chiffres et comptées à part : « Centres de données (robots probables) : N ».
- Note sous la carte : « Lieu estimé d'après la connexion internet : la région est fiable, la ville peut correspondre à celle de l'opérateur. »

### Base
- **Stockage** : schéma `private` non exposé, avec `private.events` et `private.kv` (secret `track_secret`, sel du jour).
- **`public.track(p jsonb)`** : `security definer`, `search_path ''`, n'échoue jamais.
- **`public.admin_stats(from, to)`** :
  - réservé aux admins (`profiles.is_admin` de `auth.uid()`, sinon `FORBIDDEN`), période de 92 jours au plus ;
  - renvoie : totaux, série par heure ou par jour, provenances, appareils, pays, régions (avec leurs villes), centres de données, produits les plus vus, pages, `campaigns` [{campaign, source, visitors, carts, checkouts, orders}], commandes par provenance.
  - Variante possible : une route `/api/admin/stats` avec la clé service. Choisir la plus simple et la plus sûre, et noter le choix ici.
- **`orders`** : colonnes `source` et `campaign`, facultatives et validées, remplies par la création de commande côté serveur (lot 0).

### Historique conservé
- Copier une seule fois `page_visits` et `product_views` dans `private.events` :
  - provenance déduite du `referrer` quand il existe (même règle que `sourceOf`), sinon `direct` ;
  - visiteur = empreinte de `session_id` ;
  - pas de ville.
- Les tables d'origine ne sont **ni modifiées ni supprimées**.
- Copie rejouable sans doublon : garder la clé d'origine dans une colonne.
- Après la mise en ligne, et avec l'accord de Khalidou, retirer l'INSERT anonyme sur `page_visits` et `product_views`.

### Admin : page Statistiques (refonte de `admin/analytics/page.tsx`)
- Reprendre la carte Visites de Kodda, dans le style de l'admin KapitalStores.
- **Périodes** : Auj., Hier, 7 j, 30 j, Période (deux dates).
- **Contenu** : totaux et courbe, puis les blocs Provenance, Campagnes, Appareils, Pays, Régions (un toucher affiche les villes), Produits les plus vus, Pages.
- **Disposition** : une colonne sur téléphone, deux piles sur ordinateur.

### Générateur de liens de campagne (Kodda : « Lien de campagne »)
- Accessible depuis Statistiques et depuis la fiche produit de l'admin.
- **Champs** :
  - réseau : Instagram, Facebook, TikTok, WhatsApp, Google, Autre ;
  - nom de campagne libre, transformé (`noel-2026`) ;
  - page : l'accueil ou un produit.
- **Sortie** :
  - lien copié en un toucher ;
  - bloc « Paramètres pour Meta Ads » : `utm_source={{site_source_name}}&utm_medium=paid&utm_campaign=<nom>`.

### Partage
- `SocialShareButtons` ajoute `utm_source=<réseau>&utm_medium=social&utm_campaign=partage`.
- « Copier le lien » ne change pas.

### Variables
- `TRACK_SECRET` est posé par Khalidou lui-même : dans Vercel (Production et Preview) et dans `private.kv` en SQL.
- Lui donner la commande `openssl rand -hex 32`, sans générer ni manipuler le secret soi-même.

---

## Lot 2 — Suivi des paniers (anonyme)

Reprendre le V32 de Kodda (`campagnes-paniers.md`, `src/track.ts` `trackCart`, `api/track.ts` `cartOf`).

### Numéro de panier
- Un uuid aléatoire en localStorage `ks-panier`.
- Créé au premier ajout, effacé après la commande ou quand le panier est vidé.
- Il ne contient ni nom, ni téléphone, ni IP. Il n'est pas créé depuis l'admin ni sur un appareil de l'équipe.

### Envoi
- À chaque changement dans `CartContext` (ajout, retrait, quantité), l'état complet du panier part en type `panier` vers `/api/track`.
- Lignes envoyées : `{product_id, qty}`, plus `color` si le coloris est gardé un jour. **Aucun prix.**
- Envois regroupés sur 0,8 s, et envoyés tout de suite si la page est quittée.

### Table `private.carts`
- **Colonnes** : id, created_at, updated_at, items, value, region, source, campaign, country, city, device, status (`ouvert` | `commande`), order_id.
- **Montant (`value`)** : **calculé par la base** à partir du prix réel, promotion en cours comprise. Le prix du navigateur n'est jamais lu.
- **Contrôles** : lignes invalides ignorées ; 60 mises à jour par heure et par panier ; 10 nouveaux paniers par heure et par visiteur ; rétention de 90 jours.
- **Commande** : la création de commande côté serveur (lot 0) reçoit le numéro de panier, passe le panier à `commande` et y note l'id de la commande.

### Statuts
- **Commandé**.
- **En cours** : modifié il y a moins de 24 h.
- **Abandonné** : pas touché depuis 24 h ou plus.
- Un panier vidé par le client est supprimé ; il ne compte pas comme abandonné.
- Taux d'abandon = abandonnés / (abandonnés + commandés).

### Admin : page « Paniers » (`/admin/paniers`, admins seulement)
- **Périodes** : Auj., 7 j, 30 j, 90 j.
- **Totaux** : paniers, commandés, abandonnés, taux d'abandon, montant abandonné.
- **Blocs** : par campagne ; produits les plus abandonnés.
- **Liste** :
  - paginée par **20** : précédent / suivant, numéros de page sur ordinateur, « Page x sur n » sur téléphone ;
  - filtrable par statut ;
  - chaque ligne : vignette, produit, qté, montant, ville, provenance · campagne, statut.
- **Style** : **pas de bordure colorée à gauche** sur les cartes (Khalidou trouve ça « too AI slop »).
- **Boutons** : « Actualiser » sur Statistiques et Paniers ; « Revenir en haut » s'il n'existe pas déjà dans l'admin (`src/components/ScrollToTop.tsx` existe côté boutique, à vérifier).

---

## Lot 3 — Vidéos motion par produit (prototypes d'abord)

Référence : `docs/video-motion.md` de Kodda, le code `src/motion/` (moteur sans React) et `scripts/motion/` (rendu des prototypes et musique).

### Ce qu'on garde de Kodda (déjà validé par Khalidou)

**Format**
- Vertical 9:16, 1080×1920, 30 i/s, 12 à 15 s.
- MP4 H.264 + AAC, à −14 LUFS.
- Zones sûres des Reels : rien d'important dans les 250 px du haut ni dans les 400 px du bas.

**Fabrication dans le navigateur de l'admin**, sans serveur
- Encodage : WebCodecs `VideoEncoder` + `mp4-muxer` (licence MIT).
- Replis : 720p si l'appareil est lent ; `MediaRecorder` si WebCodecs manque.
- Musique **précalculée** en AAC (`public/motion/`), copiée telle quelle dans le MP4. Pas d'AudioEncoder, qui manque sur iOS. Le premier paquet AAC (amorce) est écarté à l'assemblage.

**Moteur à porter**
- Fichiers : `ease.ts`, `film.ts`, `draw.ts`, `layout.ts`, `load.ts`, `encode.ts`, `piece.ts`. Ils sont autonomes et ne dépendent pas de Vite.
- Dans Next.js : un composant client chargé à la demande (`dynamic(() => import(...), { ssr: false })`).

**Prix**
- Prix réel, en F CFA par défaut, ou « Sans prix ».
- Si une promotion est en cours : ancien prix barré, nouveau prix mis en valeur, badge « −NN % », et « Jusqu'au … » s'il y a une date de fin.
- Jamais de faux prix barré.

**Admin**
- Bouton « Vidéo » sur la fiche produit. Il ouvre une feuille avec :
  - le choix du style (vignettes) et les options ;
  - « Créer la vidéo », puis une barre de progression avec « Annuler » ;
  - un aperçu, « Télécharger » (fichier `kapitalstores-<slug>-<style>.mp4`) et « Partager » (`navigator.share` avec le fichier).
- CSP : ajouter `media-src 'self' blob:` si une CSP existe.

**Musique**
- Originale et libre de droits, composée en code (skill `music-composition`).
- Notes écrites en MIDI, rendues avec des instruments échantillonnés FluidR3_GM (licence MIT), mixées à −14 LUFS.
- Contrôler la justesse, l'harmonie et les bandes de fréquence avant de la faire écouter : Khalidou a déjà refusé une musique « synthé » mal accordée.
- Base de travail : `docs/musique-cours.md` de Kodda.

### Nouveau : 3 directions « tech » (à prototyper, Khalidou choisit)

**Matière disponible** : photos produit (`image_url`, `image_url1..4`), caractéristiques (`properties`), coloris, prix et promotion. **Pas de 3D** chez KapitalStores : tout part des photos.

Les directions ci-dessous sont un point de départ. Les ajuster si les vraies photos s'y prêtent mal, et rester loin des clichés (néon violet, glitch gratuit).

- **T1 « Fiche technique »**
  - Ambiance calme et précise, comme une fiche d'ingénieur.
  - Le produit est détouré sur un fond clair ou sombre de la marque.
  - Des lignes de cote se tracent vers des points du produit et font apparaître 3 ou 4 caractéristiques tirées de `properties` (autonomie, stockage, écran…).
  - Fin : le prix, puis « Commander sur kapitalstores.com ».
- **T2 « Drop rythmé »**
  - Musique afrobeats ou amapiano légère.
  - Coupes calées sur le temps, plans serrés sur les détails (photos recadrées et zoomées), coloris qui défilent sur le temps fort.
  - Le prix tombe sur la mesure clé ; s'il y a une promotion, elle arrive en tampon.
  - Fin sur le badge vert et l'éclair du logo.
- **T3 « Unboxing »**
  - Une boîte stylisée, dessinée en 2D sur canvas, s'ouvre.
  - Le produit en sort et se pose sur une ombre réelle ; les photos défilent ensuite comme des cartes.
  - Fin sur le prix et le logo.

**Règles communes aux trois styles**
- Le vert `#22c55e` du logo est le **seul** accent.
- Police du site (à vérifier dans `layout.tsx`).
- Les photos dont le fond n'est pas uni sont mises en cartes encadrées.
- Le style doit marcher de 1 à 6 coloris et avec des noms longs (repli à la ligne).

### Étapes
1. **Prototypes**, sur 2 vrais produits de la base dont au moins un en promotion.
   - Par direction : un MP4 et une planche de 8 images clés.
   - Rendu image par image dans Chrome sans écran (horloge avancée pas à pas), puis ffmpeg.
   - Regarder les images clés soi-même avant de les envoyer.
   - Envoyer à Khalidou et **attendre son choix** : une direction, plusieurs, ou des retouches.
2. **Intégration dans l'admin**, seulement après son choix.
3. **Tests**
   - ffprobe : H.264 1080×1920 à 30 i/s, durée à ±0,1 s, piste AAC présente.
   - Dans Chrome : lecture, nom du fichier téléchargé, 0 erreur console.
   - Les deux replis : 720p forcé, puis `MediaRecorder`.
   - Pour finir, un essai sur le téléphone de Khalidou (iOS et Android si possible).

---

## Ordre de travail et mises en ligne

1. **Lot 0 (sécurité)**
   - Branche `securite-commandes`, tests, accord de Khalidou.
   - Mise en ligne du code, commande de test par Khalidou, puis SQL des politiques, avec son accord.
2. **Lots 1 et 2 ensemble** (branche `visites-campagnes-paniers`)
   - SQL testé deux fois de suite sur un Postgres jetable :
     - il est rejouable et les données existantes restent intactes ;
     - `anon` ne lit rien de `private` ;
     - un faux `sig` n'écrit rien ;
     - un faux prix de panier est ignoré.
   - Tests unitaires de `sourceOf` et `campaignOf`, captures 390 et 1440 des nouvelles pages.
   - Mise en ligne, chaque étape avec l'accord de Khalidou : le SQL, puis le secret (posé par Khalidou), puis le site.
   - Vérifier en prod qu'une visite `?utm_source=instagram&utm_campaign=test`, faite par Khalidou en navigation privée, apparaît bien.
   - **Ne pas tester sur une prévisualisation Vercel** : elle écrit dans la base de prod.
3. **Lot 3** : prototypes, choix de Khalidou, intégration, puis mise en ligne avec son accord.

**Avant chaque mise en ligne** : `npm run build`, `npm run lint`, console sans erreur, captures regardées.
**Après** : `get_runtime_errors` sur Vercel et vérification réelle en prod.

## Avancement

- [ ] Lot 0 — sécurité des commandes
  - 17 déc. : constat en base (rien de modifié).
  - 17 déc. : code lu ; constats complémentaires notés (`profiles`, relais e-mail et WhatsApp, jeton Twilio, `auth.uid()` inutilisable). Solution proposée à Khalidou, **acceptée** (« Ok ») avec mes recommandations : le lien de suivi complet reste accessible seul, seul `isActive` est contrôlé (pas le stock), le périmètre est élargi (relais, WhatsApp, profils).
  - 17 déc. : base lue en lecture seule (voir « état réel »). Périmètre élargi à `profiles`, `deliveries`, `shipping_agencies`, `payments` et aux fonctions ouvertes.
  - 17 déc. : **code écrit sur la branche `securite-commandes`** (commit local, pas encore poussé).
    - Routes : `/api/orders`, `/api/orders/track`, `/api/orders/[orderId]`, `/api/me/orders`, `/api/me/profile`, `/api/admin/query` (lecture admin, liste de tables fixe).
    - Fermées : `/api/order-confirmation` (devenue `src/lib/order-emails.ts`) ; admin exigé pour `/api/order-status` et `/api/whatsapp`.
    - WhatsApp côté serveur, avec les variables `TWILIO_*`. **Khalidou n'envoie pas de WhatsApp via Twilio aujourd'hui** (17 déc.) : sans ces variables, rien n'est envoyé, sans erreur. Les anciens `NEXT_PUBLIC_TWILIO_*` ne sont plus lus du tout.
    - Le retour Wave mène à `/orders/track/<id>`.
    - Champ téléphone retiré de `/profile` : la colonne n'existe pas, l'enregistrement échouait toujours.
  - SQL : `db/securite-commandes-1-create-order.sql` (additif : `create_order`, `find_orders`) et `db/securite-commandes-2-fermeture.sql` (politiques et fonctions, copie de sauvegarde dans `private.politiques_avant_lot0`).
  - Tests :
    - `npm run test:db` (Postgres jetable, SQL joué deux fois) : 63 tests OK ;
    - `npm test` : 10 tests OK ;
    - `tsc` OK ; `npm run build` OK ;
    - lint : 14 erreurs et 31 avertissements, tous déjà présents sur `main` ;
    - captures 390 et 1440 px (paiement, erreur, succès, suivi, détail) regardées.
  - Parcours complet non testé en local : ni Supabase ni Google ne sont joignables depuis l'espace de travail. Ce sera la commande de test de Khalidou.
  - 17 déc. : branches `securite-commandes`, `visites-campagnes-paniers` et `video-motion` **poussées sur GitHub** avec l'accord de Khalidou (pas fusionnées, rien déployé).
  - 17 déc. : **SQL étape 1 appliqué en prod** avec l'accord de Khalidou (migration `securite_commandes_1_create_order`). Avant : aucune fonction `create_order` ni `find_orders`. Après : les deux existent, SECURITY DEFINER, `search_path` vide, exécutables par `service_role` seulement (anon et authenticated : non). Le site actuel ne les appelle pas encore : rien ne change pour les clients.
  - **Prochaines étapes, chacune avec l'accord de Khalidou** :
    1. ~~SQL étape 1 en prod (additif)~~ fait le 17 déc. ;
    2. déployer ;
    3. commande de test et connexion par Khalidou ;
    4. SQL étape 2 ;
    5. Khalidou regarde si des variables `NEXT_PUBLIC_TWILIO_*` existent dans Vercel et les supprime. Si un vrai jeton y était, il le change chez Twilio.
- [ ] Lot 1 — visites, provenance, campagnes, régions
- [ ] Lot 2 — paniers
  - 17 déc. : **Lots 1 et 2 codés ensemble** sur la branche `visites-campagnes-paniers`, partie de `securite-commandes` (commit local, pas poussé, rien en prod).
  - **Décisions prises** (petits détails techniques, à dire à Khalidou) :
    - **Pas de `TRACK_SECRET`.** `track()`, `admin_stats()`, `admin_carts()` et `create_order()` ne sont exécutables que par `service_role`. Seules les routes Next.js les appellent (`/api/track`, `/api/admin/stats`, `/api/admin/carts`, `/api/orders`) : rien à générer ni à poser, et la clé publique ne peut rien appeler. C'est la variante « route » du plan, plus simple et plus sûre que le secret partagé.
    - **Historique** :
      - copie de `page_visits` (6 977 lignes) et des vues de fiches de `product_views` (1 993, sans les doublons à 5 s) ;
      - écartés : robots, visites de développement (référent localhost), doublons ;
      - provenance déduite du référent (`l.wl.co` = WhatsApp, ancien domaine `kapital-stores.shop` = direct) ;
      - la colonne `location` (une ville) est gardée quand le pays est sûr (ville du Sénégal connue → Sénégal et région ; ville de centre de données) ;
      - l'historique n'est pas touché par la rétention de 90 jours. Dans Statistiques → « Période », on peut remonter jusqu'au 1er juillet 2025 (92 jours au plus par période).
    - Partage : Facebook, X et WhatsApp reçoivent `utm_source=<réseau>&utm_medium=social&utm_campaign=partage` ; « Copier le lien » ne change pas.
    - Le bouton « Revenir en haut » existait déjà dans l'admin (`ScrollToTop` est dans le layout racine) : rien ajouté.
  - **Constat : `page_visits` expose des IP.** 6 448 lignes ont une adresse IP, et la politique SELECT « user_id IS NULL » les rend lisibles par n'importe qui avec la clé publique, comme les villes et les user-agents. Le SQL `db/visites-campagnes-paniers-2-fermeture.sql` ferme ces deux tables après la mise en ligne (lignes gardées). Effacer les IP existantes serait une modification de données : à décider par Khalidou.
  - Fichiers :
    - SQL : `db/visites-campagnes-paniers.sql` (rejouable, après l'étape 1 du Lot 0) et `db/visites-campagnes-paniers-2-fermeture.sql` (après la vérification en prod) ;
    - navigateur : `src/lib/track.ts`, `src/lib/source.ts`, `src/lib/equipe.ts` ;
    - route : `src/app/api/track` ;
    - admin : `/admin/analytics` (refonte), `/admin/paniers` (nouveau), « Lien de campagne » (Statistiques et fiche produit de l'admin), cookie `ks_equipe` et interrupteur « Compter mes visites ».
    - `src/lib/analytics.ts` est supprimé.
  - Tests :
    - `npm run test:db` : 112 tests OK. Les SQL des Lots 0, 1 et 2 sont joués deux fois. Vérifié : historique, anon sans aucun droit, faux prix de panier ignoré, panier « commandé » par `create_order`, robots et centres de données à part, aucune IP stockée, fermeture des anciennes tables.
    - `npm test` : 22 tests OK (provenance, campagne, relais `/api/track`, période, commande).
    - `tsc` OK, build OK, lint sans rien de nouveau.
    - Captures 390 et 1440 px de Statistiques, Paniers et Lien de campagne, avec des données factices, regardées. Le cookie de l'équipe est bien posé à l'ouverture de l'admin.
  - Mise en ligne, avec l'accord de Khalidou, après le Lot 0 :
    1. SQL `visites-campagnes-paniers.sql` ;
    2. site ;
    3. visite `?utm_source=instagram&utm_campaign=test` en navigation privée par Khalidou ;
    4. SQL de fermeture.
- [ ] Lot 3a — prototypes vidéo (T1 à T5)
  - 17 déc. : **prototypes faits** sur la branche `video-motion` (partie de `main`, commit local, rien en prod). **En attente du choix de Khalidou.**
  - Produits : Docking Station Blueendless et Microphone MAONO AU-A04, tous les deux en promotion (−10 %). Photos d'Alibaba (720 px) téléchargées après l'ouverture du réseau ; elles ne sont pas dans le dépôt.
  - Constats sur les données :
    - `properties` est vide pour tous les produits actifs : les caractéristiques des prototypes viennent de la description. À l'intégration, l'admin les choisira ou les corrigera, avec 3 ou 4 lignes préremplies depuis la description.
    - Aucune date de fin de promotion n'est remplie.
    - Les photos du fournisseur portent du texte en anglais. Seule une photo par produit le montre seul sur fond blanc : elle sert de « héros ».
    - Les photos du dock (station à nombreux ports) ne correspondent pas à sa description (hub MST double DisplayPort).
    - Le CDN d'Alibaba renvoie `Access-Control-Allow-Origin: *` : les photos pourront être dessinées dans le canevas de l'admin sans proxy.
  - Moteur : `src/motion/` (ease, film, layout et assets repris de Kodda ; draw, piece et load adaptés). Il ajoute un détourage des photos à fond blanc, un masque du produit (pour poser les cotes dessus), le logo dessiné depuis `public/logo.svg` et la police Archivo du site.
  - Les 3 directions (`src/motion/protos/t1.ts`, `t2.ts`, `t3.ts`) :
    - **T1 Fiche technique** : 100 BPM, 14,4 s, mi mineur (Rhodes, guitare claire en arpège, vibraphone sur chaque cote) ;
    - **T2 Drop rythmé** : 112,5 BPM, 14,93 s, amapiano léger. Même ossature que la musique « Rythmé » de Kodda, que Khalidou avait validée, transposée en do mineur ;
    - **T3 Unboxing** : 96 BPM, 13,75 s, fa majeur (marimba, guitare nylon, flûte, célesta, bois quand la boîte saute).
  - Musique : `scripts/motion/compose.py` (MIDI), `mix.py` (FluidR3_GM, −14 LUFS) et `music_check.py`. Partitions : 0 problème sur les 3 ; justesse des échantillons : 10,8 cents au plus ; graves sous les médiums.
  - Vidéos (6 MP4, non versionnées) :
    - H.264 1080×1920, 30 i/s, AAC, 1,7 à 4,6 Mo ;
    - −14,0 à −14,1 LUFS ; crête −1,2 à −1,7 dBFS après AAC (T2 refait avec un plafond plus bas : il dépassait 0 dBFS) ;
    - planches de 8 images clés regardées ; zones sûres des Reels respectées.
  - Limites : léger halo blanc au détourage quand la photo a des ombres claires (dock) ; gros plans du T2 un peu doux (photos de 720 px) ; texte en anglais des photos du fournisseur.
  - 17 déc. : **Unboxing abandonné** (Khalidou : il faut des photos sans fond, trop compliqué). Le code reste dans `unboxing.ts`, hors du choix. À sa demande (« fais les 3 »), trois pistes qui marchent avec **n'importe quelle photo** (aucun détourage) :
    - **T3 Dans le téléphone** : la fiche du site défile dans un téléphone (carrousel de photos, caractéristiques, prix, appui sur « Commander », notification « Commande envoyée »). 96 BPM, 13,75 s, musique de l'ancien T3 ;
    - **T4 Mosaïque** : grille 6×7 dont les cases se retournent sur les photos, une caractéristique par bandeau, les cases deviennent un panneau vert pour le prix, tampon −10 %. 112,5 BPM, 14,93 s, musique du T2 ;
    - **T5 Ticket** : photo en haut, un ticket s'imprime ligne par ligne (caractéristiques, prix barré, réduction, total), tampon −10 %. Volontairement sans numéro ni mention de paiement : ce n'est pas un reçu. 100 BPM, 14,4 s, musique du T1.
    - 6 MP4 (dock et micro) : H.264 1080×1920, 30 i/s, AAC, 1,8 à 3,7 Mo ; −14,0 à −14,1 LUFS ; crête −1,2 à −1,7 dBFS. Planches regardées, zones sûres respectées. Commit local `5b62516` sur `video-motion`.
    - 17 déc. : **Khalidou garde les 5 pistes** (T1 à T5) pour le bouton « Vidéo » de la fiche produit. Suite : Lot 3b.
- [ ] Lot 3b — intégration vidéo (après choix)
  - 17 déc. : **codé** sur la branche `mise-en-ligne`, qui réunit tous les lots (Khalidou : « on envoie tout en un seul lot »).
    - Bouton « Vidéo » sur la fiche produit de l'admin → feuille `src/components/admin/VideoSheet.tsx`, chargée à l'ouverture seulement (le moteur et `mp4-muxer` 5.2.2, MIT, lu avant usage, aussi).
    - Feuille : 5 styles avec aperçu rendu par le moteur ; nom affiché (60 caractères au plus) ; prix ou « Sans prix » ; 4 caractéristiques.
    - **Décisions prises** (petits détails) :
      - caractéristiques proposées à partir de `properties`, sinon de la description (lignes sous « Caractéristiques… » ou « Points forts », ou liste courte sans titre) ; rien d'inventé ; **au moins 2 exigées** ; l'admin les relit ;
      - prix : même règle que la boutique (promotion active + pourcentage + ancien prix plus haut) ; « Jusqu'au … » seulement si la date de fin est à venir ;
      - photos lues via l'optimiseur d'images du site (`/_next/image`, même origine) : lisibles quel que soit l'hébergeur (alicdn, Supabase, Amazon…). `next.config.ts` autorise la qualité 90 en plus de 75 ;
      - retiré des valeurs par défaut des styles : « Garantie » (non vérifié) ;
      - musique : 3 fichiers AAC dans `public/motion/` (T4 reprend celle du T2, T5 celle du T1) ;
      - fichier : `kapitalstores-<slug>-<style>.mp4`.
    - Tests :
      - `npm test` : 31 OK (dont préremplissage des caractéristiques, prix, nom de fichier) ; `npm run test:db` OK ; tsc et build OK ; lint 14 erreurs / 30 avertissements, tous déjà sur `main` ;
      - dans Chrome contre le site construit, avec 3 vrais produits (photos réelles) : captures 390 et 1440 px regardées ;
      - MP4 fabriqués dans le navigateur : 1080p WebCodecs (T2, 14,3 s de fabrication, H.264 High 1080×1920 30 i/s, 14,93 s, AAC, −14,1 LUFS, moov en tête) ; 720p forcé (T4) ; repli MediaRecorder (T5, 720p, temps réel) ; nom du fichier téléchargé correct ; planches regardées.
    - Reste : essai sur le téléphone de Khalidou après la mise en ligne.
- **17 déc., mise en ligne groupée** (accord de Khalidou : « oui ») :
  - SQL Lots 1–2 appliqué en prod (migration `visites_campagnes_paniers`) : 8 973 visites historiques copiées (17 juil. 2025 → 17 déc. 2026), `page_visits` et `product_views` intactes (8 394 et 2 627 lignes), `track`, `admin_stats`, `admin_carts`, `create_order` exécutables par `service_role` seulement, `private` fermé à anon.
  - `main` avancé sur `mise-en-ligne` (758de30), déploiement Vercel Production terminé.
  - Vérifié en prod (navigateur de Claude) : accueil et fiche produit s'affichent ; une visite `?utm_source=instagram&utm_campaign=verif-claude` est enregistrée avec la page, le produit, la provenance et la campagne gardées de page en page, et le lieu de Vercel (Council Bluffs : centre de données, donc exclu des statistiques).
  - Constat, déjà présent avant : les boutons de partage de la fiche produit envoient un lien vide (`window.location.href` lu au rendu serveur). À corriger au prochain envoi.
  - À faire par Khalidou : commande test, connexion Google, visite utm en navigation privée, vidéo sur son téléphone ; puis accord pour les SQL de fermeture.

## Promotions (revue du 17 déc. 2026)

- **Constats** (code + déclencheur `calculate_promotion_price` + données prod, lecture seule) :
  1. vue liste de /products : remise appliquée deux fois (chaise affichée 73 600 au lieu de 92 000 facturés) ;
  2. dates de début et de fin jamais lues : promo montrée et facturée hors de ses dates ;
  3. compte à rebours de l'accueil : fin du mois inventée (fausse urgence) ;
  4. formulaire admin : « Prix » = prix déjà remisé, aperçu remisé deux fois ; prix normal impossible à changer pendant une promo ;
  5. pas d'arrondi au franc dans la base ; clone d'un produit en promo au prix remisé ; fin seule refusée par la base (`check_promotion_dates`) sans message clair ;
  6. déjà présent : boutons de partage de la fiche avec un lien vide.
- **Choix de Khalidou** : compte à rebours seulement avec une vraie date de fin ; promo hors de ses dates ni montrée ni facturée, rien d'éteint automatiquement.
- **Fait** (branche `promotions`, depuis `mise-en-ligne`) :
  - `src/lib/promo.ts` (+ tests) : règle unique (en cours / programmée / terminée / aucune) utilisée par les cartes, la vue liste, la fiche (avec « Offre valable jusqu'au … »), l'accueil, le panier et le paiement (fiches du panier rafraîchies au chargement), l'admin (liste, fiche, commande manuelle, export) et la vidéo ;
  - `db/promotions.sql` : `effective_price(produit)` (même règle), déclencheur avec arrondi, contrainte 1–99 % pour une promo active, `create_order` et `cart_save` au prix payé maintenant. Testé sur le Postgres jetable (`npm run test:db`, 13 tests promotions OK, rejoué 2 fois) ;
  - formulaire : « Prix normal » modifiable pendant une promo, aperçu juste, état (en cours / programmée / terminée), fin seule = début immédiat, contrôles avant envoi ;
  - accueil : « Promotions Flash » + compte à rebours seulement si une promo montrée a une fin, sinon « Promotions du moment » ;
  - clone au prix normal ; activation de promo en masse refusée (seulement la coupure) ; lien de partage réparé.
  - Vérifié : `npm test` 36 OK, tsc, build, lint 13 erreurs (toutes déjà là, une de moins). Captures 390 et 1440 px avec les vrais produits (faux PostgREST local) : accueil, vue liste, fiches en cours / programmée / terminée, formulaire et liste admin.
- **À faire avec l'accord de Khalidou** : appliquer `db/promotions.sql` en prod, puis mettre en ligne.
- **17 déc., en ligne** (accord : « oui ») : migration `promotions` appliquée (prix des 8 promos actives inchangés, `effective_price` = prix affiché), `main` avancé sur `promotions` (01e035f), déploiement Production terminé. Vérifié en prod : fiche FuryCube G11 à 22 000 avec « Offre valable jusqu'au 3 janvier », chaise à 92 000 / 115 000, liens de partage remplis avec utm.
- **Constat (déjà présent)** : enregistrer une fiche dans l'admin recalcule son adresse à partir du nom (`slug: generateSlug(form.name)`), ce qui retire le suffixe : l'ancienne adresse de la FuryCube G11 (`…-4dd38d1b`) répond 404 depuis la modification de 18 h 39. À proposer : garder l'adresse tant que le nom ne change pas, et rediriger les anciennes.

## Adresses des fiches produit (17 déc. 2026, accord : « ok »)

- L'admin n'envoie plus d'adresse à l'enregistrement : elle reste la même ; si le nom change, la base en calcule une nouvelle (comportement d'origine du déclencheur `update_product_slug`).
- `db/adresses-produits.sql` : historique `private.product_slugs` (rempli par un déclencheur quand l'adresse change) et `public.product_redirect(slug)` (ancienne adresse retenue, sinon suffixe « -8 derniers caractères de l'id » pour les changements d'avant, produit visible seulement). Testé sur le Postgres jetable (10 tests, rejoué 2 fois).
- Page produit : adresse inconnue → redirection 308 vers l'adresse actuelle, paramètres utm gardés ; sinon 404. Vérifié en local (faux PostgREST) : ancienne adresse FuryCube → 308 avec utm, adresse actuelle → 200, adresse inconnue → 404.

## Aperçus des liens partagés (17 déc. 2026, demande : « de meilleurs aperçus »)

- Avant : image = photo brute du produit (souvent carrée, recadrée par les réseaux, texte fournisseur en anglais), description = 160 premiers caractères (texte Alibaba compris), carte du site en police de secours, sans accents, faux logo.
- Fait (branche `apercus-liens`) :
  - `/og/produit/<id>?v=<version>` : image 1200 × 630 dessinée (photo sur panneau blanc, badge −X %, catégorie, nom, prix payé maintenant, prix barré et « jusqu'au … » si promo en cours, logo, kapitalstores.com), JPEG 60–90 Ko (WhatsApp ignore les images lourdes) ; la version change avec le nom, le prix, la promo ou la photo, pour que les réseaux reprennent la nouvelle image ;
  - titre « Nom · prix », description « −12 % jusqu'au 3 janvier (au lieu de …). Livraison rapide à Dakar. » + description nettoyée (texte Alibaba et émojis retirés) ; adresse canonique = adresse actuelle ;
  - carte du site refaite (vrai logo, Archivo, accents) ; titre et description du site avec accents ;
  - polices Archivo WOFF (OFL) dans `assets/og/` ; `src/lib/share.ts` (+ tests), `src/lib/og.tsx`.
- Vérifié en local (faux PostgREST, vraies photos) : 12 images regardées, balises og/twitter contrôlées. `npm test` 40 OK, build OK, lint sans nouvelle erreur.
- **17 déc., en ligne** (accord : « ok ») : `main` avancé sur `apercus-liens` (0e3dd1f), déploiement Production terminé. Vérifié en prod : images FuryCube G11 (photo alicdn, −12 %, jusqu'au 3 janvier) et chaise LED (photo Supabase, −20 %) correctes, polices chargées.

## Musiques des vidéos (17 déc. 2026, retours de Khalidou : « tu fais mal le mixage », « des notes trop aiguës », « T2 et T1 surtout » → « c'est beaucoup mieux »)

- Mesures du mix v1 : bas-médium trop fort (500 Hz jusqu'à +6 dB), pas de grave (63 Hz −9 à −12 dB), aigus étouffés, mélodie 3 à 8 dB au-dessus de la batterie, batterie écrêtée puis limiteur actif 85 % du temps ; T2 à +2,6 dBFS après encodage AAC (side stick GM).
- `scripts/motion/mix.py` v2 : niveaux revus, basse/log drum baissés à chaque kick (sidechain 4 dB), compresseur de bus doux, égalisation du bus vers une courbe cible par octave (3 passes, ±6 dB, aigus +2 dB au plus), batterie limitée (et non écrêtée) et filtrée à 12 kHz, contrôle de la crête vraie après encodage AAC.
- `scripts/motion/compose.py` : T1 en si mineur (−5), T2 en mi mineur (−8 depuis do mineur ; thème si4–sol5), T3 flûte et célesta une octave plus bas, shaker et maracas plus discrets ; basse jamais sous mi2. `music_check.py score` : 0 problème sur les trois.
- `public/motion/music-T1..T3.aac` remplacés (−14 LUFS). Branche `mixage-musique`, pas encore en ligne.
