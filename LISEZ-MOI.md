# YAK

Ton poste de pilotage privé : un Dashboard d'alertes, des agents et un dossier complet par projet.

**Logo :** le tien est en place partout (chargement, menu, onglet, téléphone, veille). Pour le changer : `src/logo.webp`, `src/tete.webp`, `public/logo.webp`, `public/favicon.ico` et les images `favicon-*`, `icone-*`, `apple-touch-icon` de `public`.

## 1. Installer avec Supabase (plusieurs utilisateurs)

C'est la version à choisir pour inviter du monde et partager des dossiers. Il faut [Node.js](https://nodejs.org) 22 ou plus récent.

1. Sur [supabase.com](https://supabase.com), crée un projet **réservé à YAK**, en Europe.
2. **Authentication > Sign In / Providers > Email** : garde **Confirm email** activé, et mets 12 caractères au minimum pour le mot de passe. Sans confirmation, n'importe qui pourrait se faire passer pour toi.
3. Dans le dossier de YAK :

```
npm install
npm run configurer:supabase
```

Il demande l'adresse du projet, la clé **publishable** (ou « anon ») et ton e-mail. **Ne donne jamais la clé secrète** (`sb_secret_…` ou `service_role`) : le script la refuse.

4. Ouvre `supabase/a-lancer.sql`, copie tout, colle-le dans **SQL Editor**, puis **Run**.
5. `npm run dev`, puis crée ton compte avec ton e-mail et confirme-le. Tu es **superadmin**.
6. Mise en ligne : `npm run build`, puis envoie le dossier `dist` chez Netlify, ou relie le dépôt à Vercel (commande `npm run build`, dossier `dist`, avec les variables de `.env.local`).
7. **Authentication > URL Configuration** : mets l'adresse de ton site dans **Site URL** et **Redirect URLs**.
8. **Authentication > Emails > SMTP Settings** : relie ton propre serveur d'envoi. Celui de Supabase est limité à quelques messages par heure, et ne sert qu'aux essais.

**Contrôle à faire avant d'inviter :** crée un second compte avec une autre adresse. Il doit rester bloqué sur « Ton compte attend une validation ». Active-le, partage-lui un dossier, et vérifie qu'il ne voit que ça.

**Rôles.** *Superadmin* : gère les comptes, les limites et les règles. *Utilisateur* : ses projets et ceux qu'on partage avec lui. *Invité* : seulement les dossiers reçus. Page **Utilisateurs**.

**Partager.** Dans un projet, **Partager** : l'adresse, le droit (lecture ou modification), les rubriques et une date de fin. La personne accepte, et le dossier apparaît dans son tableau de bord. « Aperçu » montre exactement ce qu'elle verra. Ne sont jamais partagés : coffre, société, mails, conversations avec l'IA, mémo et objectifs. Les chiffres d'un dossier reçu ne se mélangent pas à ton argent.

**Surveillance jour et nuit** : installe l'outil avec `npx supabase login` et `npx supabase link --project-ref TON-PROJET`, puis :

```
npx supabase secrets set YAK_CRON=UN-LONG-MOT-DE-PASSE
npm run deploy:surveillance:supabase
```

Lance ensuite `supabase/surveillance.sql` dans SQL Editor, après avoir remplacé les deux mots en majuscules. Pour être prévenu au téléphone : installe l'application **ntfy**, choisis un nom de sujet long et secret, puis `npx supabase secrets set ALERT_URL=https://ntfy.sh/TON-SUJET`. Une adresse Slack ou Discord marche aussi.

**Google Drive et Analytics** : dans Google Cloud, crée un identifiant OAuth de type « Application Web » avec l'adresse de ton site, puis écris-le dans `.env.local` : `VITE_GOOGLE_CLIENT_ID=…`.

**Pas encore avec Supabase :** les mails au téléphone (sur ordinateur, le lanceur local suffit) et le travail hors ligne.

**Venir de Firebase :** Réglages > Sauvegarde > Télécharger dans l'ancien YAK, puis Restaurer dans le nouveau.

## 1 bis. Installer avec Firebase (un seul utilisateur)

Dans la **console Firebase**, sur un projet réservé à YAK :
1. **Authentication > Mode de connexion** : active **Google**, puis **Adresse e-mail/Mot de passe** avec l'option **Lien envoyé par e-mail**.
2. **Firestore Database** : crée la base en **mode production**, en Europe. La région ne se change plus ensuite.
3. **Paramètres du projet > Tes applications** : ajoute une application **Web** et copie le bloc `firebaseConfig`.

Dans le dossier du projet :

```
npm install
npm run configurer
npx firebase login
npm run deploy
```

Le site est sur `https://TON-PROJET.web.app`. La mise en ligne remplace les règles et le site du projet Firebase choisi. Fais-la avant la première utilisation : c'est elle qui envoie les règles de sécurité.

**Contrôle à faire avant d'y ranger tes accès :** connecte-toi avec un autre compte Google et vérifie qu'il est refusé.

**Mise à jour depuis YV PRO ou d’une version précédente :** YAK en est la suite, avec les mêmes données. Remplace les fichiers en gardant `.env.local` et `.firebaserc`, puis `npm install`, `npm run configurer`, `npm run deploy`. Tes données restent. Relance aussi le lanceur local, et refais `npm run deploy:mail` et `npm run deploy:surveillance` si tu les utilises. `npm run configurer` remet les options `VITE_FICHIERS` et `VITE_MAIL` à 0 : remets-les à 1 si tu les utilisais.

## 2. Te connecter avec un mot de passe

Première fois : entre avec Google ou un lien par e-mail, puis **Réglages > Compte > Mot de passe de connexion**.

Ce mot de passe ouvre YAK. Le **mot de passe maître** ouvre le coffre : choisis-en un différent. **S'il est oublié, le contenu du coffre est perdu.**

## 3. Relier tes services

| Service | Où | Ce qu'il faut |
|---|---|---|
| GitHub | Réglages > Connexions | Un jeton en lecture seule, déjà préparé par le lien affiché |
| Stripe | Projet > Ventes | Une clé limitée `rk_…` : « Lecture » sur Charges, Disputes, Balance et Subscriptions |
| Supabase | Projet > Modifier | L'adresse du projet et la clé publique. Clé secrète et mots de passe : dans Accès et clés |
| Google Drive, Analytics, Search Console | Réglages > Connexions, ou page Google Drive | Lecture seule. Dans Google Cloud, sur le même projet : active **Google Drive API**, **Google Analytics Admin API**, **Google Analytics Data API** et **Google Search Console API**, puis ajoute ton adresse aux utilisateurs de test de l'écran de consentement |
| Netlify, Vercel | Réglages > Connexions | Un jeton. Le lanceur local doit tourner, car ton navigateur ne peut pas appeler ces services seul |
| Société | Projet > Société | Le nom ou le SIREN : la fiche se remplit avec l'annuaire public |
| Intelligence artificielle | Réglages > Intelligence artificielle | Facultatif : une clé Claude API avec une limite de dépense, ou ton propre serveur (partie 6) |
| PageSpeed | Réglages > Connexions | Facultatif : une clé Google limitée à PageSpeed Insights |

Les chiffres se mettent à jour quand tu ouvres une page ou cliques sur « Actualiser », coffre ouvert.

## 4. Lancer tes projets locaux

1. Sur ton ordinateur, ouvre `lanceur/demarrer.cmd` (ou `npm run lanceur`) et laisse la fenêtre ouverte.
2. Colle le code affiché dans **Réglages > Lanceur local**.
3. Dans un projet, **Modifier > Hébergeur, domaine et technique > Dossier du code**, par exemple `C:\Sites\monprojet`.
4. Page **Code** : « Lancer le projet ».

Chrome et Edge demandent l'accès au réseau local : accepte. Safari peut bloquer cette liaison. Le lanceur n'écoute que ton ordinateur, exige le code, et ne démarre que les scripts du `package.json`. Avec ton propre nom de domaine, ajoute-le dans `.yvpro-lanceur.json` de ton dossier utilisateur : `"origins": ["https://mondomaine.fr"]`.

## 5. Options avec l'offre Blaze (carte bancaire)

Règle d'abord une alerte de budget dans Google Cloud.

- **Surveillance toutes les 30 minutes** (panne, page, lenteur, certificat, domaine) : `npm run deploy:surveillance`. Pour être prévenu au téléphone, ajoute `ALERT_URL=https://ntfy.sh/TON-SUJET-SECRET` dans `functions/.env` avant
- **Mail partout, même au téléphone** : `VITE_MAIL=1` dans `.env.local`, puis `npm run deploy:mail`
- **Envoi de fichiers** : active Storage, mets `VITE_FICHIERS=1`, puis `npm run deploy:fichiers`

## 6. Mail et agents

**Mail.** Range l'adresse et le mot de passe de la boîte dans Accès et clés (type Boîte mail). Dans **Réglages > Mail**, choisis la passerelle : le lanceur local (gratuit, sur ton ordinateur) ou ta fonction Firebase (partie 5). Gmail, Yahoo et iCloud demandent un mot de passe d'application. Microsoft (Outlook, Hotmail) n'accepte plus ce type de connexion. La passerelle n'enregistre pas ton mot de passe.

**Tri des mails.** YAK range chaque mail dans « À traiter », « À lire » ou « Moins important » d'après l'expéditeur, l'objet et tes contacts, sans rien envoyer ailleurs. Il se trompe parfois : le menu en haut du message fixe un expéditeur pour toujours. « Affiner avec l'IA » envoie seulement expéditeur, objet et date. « Rédiger avec l'IA » envoie le texte du mail et les fiches du projet à l'IA que tu as reliée. Rien ne part sans ton clic sur Envoyer.

**Suivi.** En répondant, choisis « Me relancer dans 3 jours ». L'échange revient dans l'onglet Suivi et dans le calendrier, sauf si la réponse arrive avant.

**Réseaux sociaux.** Chaque projet a son onglet : comptes, identifiants chiffrés dans le coffre, double sécurité, abonnés, rythme et publications. Les abonnés et les dates se notent à la main : YAK ne se connecte pas aux réseaux et ne publie pas à ta place.

**Ton serveur IA.** Réglages > Intelligence artificielle > Brancher un serveur : Ollama, LM Studio, vLLM ou toute adresse au format OpenAI. « Tester » liste les modèles. Un serveur sur ton ordinateur passe par le lanceur. Au téléphone, il lui faut une adresse https.

**Demander à YAK.** Sur le Dashboard, dans chaque projet et chez les agents : « qui me doit de l'argent ? », « prépare ma semaine », « stock des lacets ». La réponse est calculée sur tes données, sans IA et sans coût. Quand une IA est reliée, elle reçoit ces mêmes calculs.

**Agents.** Chaque agent a son rôle, son modèle, ce qu'il lit et sa limite de dépense. Chaque projet a son expert, qui cherche seulement dans ce dossier. Sans IA reliée, il retrouve quand même les fiches. Pour dépenser moins, il ne joint que les fiches, souvenirs et savoir-faire utiles à la question. Il propose, tu valides. Avant chaque envoi à l'IA, YAK masque les mots de passe, clés, cartes, IBAN, e-mails et téléphones qu'il reconnaît, même dans tes notes. Range quand même tes secrets dans le coffre.

**Importer.** Projet > Dossier > Importer : Excel, Word ou CSV. Un aperçu montre ce qui change avant d'écrire, et tout s'annule. Pour Amazon : Projet > Commerce > Amazon > Importer un rapport.

**Diffusion.** Coordonnées, horaires, bandeau ou réseaux : tu les écris une fois. La page Diffusion donne la ligne à coller dans chaque site, une seule fois. Tout ce qui est diffusé est public.

**Bugs.** Projet > Site et code > Bugs et journaux. Quand un projet lancé en local plante, son journal peut devenir un bug. « Copier pour corriger » prépare la demande pour ton outil de code. YAK ne modifie pas ton code lui-même.

## 7. Aller vite

- **Une phrase suffit :** « appeler le client demain #dcr ! » crée la tâche pour demain, dans DCR, en prioritaire. Il comprend aussi « vendredi », « 15 janvier », « dans 3 jours », « chaque semaine ».
- **Ctrl K** ouvre la recherche : elle trouve, ouvre et crée tout, sans la souris.
- **Annuler :** après une suppression ou une modification, le message propose « Annuler » pendant quelques secondes (sauf pour un fichier envoyé, effacé pour de bon).
- **Factures :** dans Argent, coche « Pas encore payé ». La facture attend dans « Factures en attente », hors de tes chiffres. « Relancer » prépare le message, tu l'envoies toi-même.
- **Sites :** YAK teste tes sites tout seul tant qu'il est ouvert. Pour un suivi jour et nuit, active la surveillance (partie 5).

## 8. Sécurité

- Le coffre est chiffré dans ton navigateur (AES-256). Firebase voit seulement le nom, le type, le projet, l'environnement, la date de renouvellement et le compte public (pseudo ou adresse).
- La création du coffre demande Internet : un appareil hors ligne ne peut donc pas écraser un coffre existant.
- « Se déconnecter » efface la copie locale des données sur l'appareil.
- Mot de passe maître connu de quelqu'un ? Change-le en cochant « Quelqu'un connaît peut-être l'ancien » : tout est rechiffré avec une nouvelle clé.
- Fais une sauvegarde de temps en temps dans Réglages.
- Utilise des clés limitées à la lecture, jamais une clé Stripe `sk_…`.
- Garde le mot de passe Google de ce compte et ses codes de secours ailleurs, avec la validation en deux étapes activée.
- La collection `diffusion` est la seule partie publique : elle ne contient que ce que tu envoies depuis la page Diffusion.
- Les logos des services viennent du service d'icônes de Google, qui voit donc leur nom de domaine.

## Commandes

| Commande | Effet |
|---|---|
| `npm run dev` | YAK sur ton ordinateur |
| `npm run demo` | Démonstration, sans Firebase |
| `npm run lanceur` | Lanceur de projets locaux |
| `npm test` | Tests |
| `npm run deploy` | Mise en ligne (Firebase) |
| `npm run configurer:supabase` | Relie YAK à Supabase |
| `npm run deploy:surveillance:supabase` | Surveillance jour et nuit (Supabase) |

## Nouveau dans la V7

- **Liquid Glass** : fond coloré, panneaux de verre, en clair et en sombre. Si ton appareil demande moins de transparence, YAK passe en couleurs pleines.
- **Dashboard** : chaque ligne se règle sur place (Relancer, Encaissé, Payé, Commander, Publiée, Tester) et peut être reportée ou annulée.
- **Factures** : paiement partiel ou à une autre date. Une relance écrite dans YAK n'est notée qu'après l'envoi.
- **Abonnements** : un nouveau prix s'applique au prochain paiement, sans changer le passé.
- **Achats fournisseur** : le stock du produit suit chaque étape. Le produit est reconnu par son ASIN, sa référence ou son nom exact.
- **Calendrier** : filtre par type et par projet, cases à cocher, et glisser pour changer une date.
- **Documents** : date de validité avec rappel.

## Nouveau dans la V8

- **Utilisateurs et partages** : superadmin, utilisateurs, invités, dossiers partagés avec droits par rubrique (Supabase).
- **Surveillance** : historique des incidents, disponibilité sur 90 jours, temps d'arrêt, temps de retour, maintenance, cause notée, export, alertes au téléphone.
- **Réglages** : toutes les connexions au même endroit, testées d'un clic, avec les clés à renouveler. Signatures et règles de tri pour le mail. Un réglage commun pour tous les agents.
- **GitHub** : ajouter un dépôt à un projet, et un onglet Agents avec tous leurs savoir-faire.
- **Argent** : TVA par facture et dans l'export, factures rattachées aux chantiers.


## Nouveau dans la V9

- **Hors ligne (Supabase)** : ce que tu écris sans réseau est gardé sur l'appareil, puis envoyé au retour de la connexion. Les mots de passe du coffre demandent toujours le réseau.
- **Double vérification** : Réglages, Général, Compte. Un code de ton téléphone est demandé à la connexion, et la base refuse tout sans lui. Active d'abord TOTP dans Supabase, Authentication, Multi-Factor.
- **Travail à plusieurs** : une tâche se confie à une personne du dossier, avec des messages dessous et un filtre « À moi ». La fenêtre Partager montre les derniers changements des autres.
- **Import** : revenu ou dépense à choisir, doublons signalés, second import sans effet.
- **Demander à YAK** : TVA, reste à facturer, tâches terminées, date des domaines, plusieurs mois.
- **Sécurité** : un membre ne peut plus bloquer ni vider tes fiches, publier à ta place ou lire un fichier d'un autre dossier. Les liens de fichiers ne durent qu'une minute.
- **Relier un site avec Supabase** : la ligne à coller contient maintenant ton identifiant. Copie-la de nouveau dans Diffusion si tu l'avais déjà posée.

`publier-github.cmd` envoie cette version sur ton dépôt GitHub.

## Nouveau dans la V10

- **Vitesse** : premier fichier presque divisé par deux, lecture de la base en parallèle, longues listes affichées par morceaux, fond d'écran allégé. YAK s'ouvre aussi sans réseau après une première visite.
- **Devis, factures et avoirs** : lignes, TVA par taux, numéro automatique par société, PDF, acompte, facture finale, autoliquidation du BTP. Une facture émise va seule dans Argent. Remplis d'abord l'adresse, le SIRET et la TVA de ta société. Ce n'est pas encore une facture électronique : elle passera par une plateforme agréée, obligatoire au 1er septembre 2027 pour les PME et micro-entreprises.
- **Rendez-vous** : heure, durée, lieu, et export vers l'agenda du téléphone.
- **Matériel** : véhicules et outils, garantie, entretien avec rappel.
- **Corbeille** : Réglages, Sauvegarde. 30 jours pour restaurer.
- **Champs en plus** : entreprise, SIREN et adresse d'un contact, numéro de marché d'un chantier, poste d'une dépense.

Si tu avais déjà lancé `supabase/schema.sql`, relance-le : il ne supprime rien.
