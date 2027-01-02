# YAK

Ton poste de pilotage privé : un Dashboard d'alertes, des agents et un dossier complet par projet.

**Logo :** le tien est en place partout (chargement, menu, onglet, téléphone, veille). Pour le changer : `src/logo.webp`, `src/tete.webp`, `public/logo.webp`, `public/favicon.ico` et les images `favicon-*`, `icone-*`, `apple-touch-icon` de `public`.

**Démarrer :** double-clique sur `lancer-yak.command` sur Mac, ou `lancer-yak.cmd` sur Windows. Après un téléchargement depuis GitHub, la première ouverture prépare YAK toute seule (une minute). Il faut [Node.js](https://nodejs.org) 22 ou plus récent. Sans réglage Supabase, YAK s'ouvre en **mode réel sans compte** : tes données restent dans le navigateur de cet ordinateur. Fais une sauvegarde de temps en temps (Réglages > Sauvegarde). Pour voir la démonstration avec des exemples : `npm run demo`.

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

4. Ouvre `supabase/a-lancer.sql`, copie tout, colle-le dans **SQL Editor**, puis **Run**. Le tableau affiché à la fin doit dire « OK ».
5. **Authentication > Users > Add user > Create new user** : ton e-mail, ton mot de passe, **Auto Confirm User** coché. C'est ton identifiant YAK, et tu es **superadmin**. Lance `npm run dev` et connecte-toi. N'écris jamais de mot de passe dans un fichier SQL.

Tu avais commencé en mode réel sans compte ? Télécharge une sauvegarde avant, puis restaure-la dans ton compte.

6. Mise en ligne : `npm run build`, puis envoie le dossier `dist` chez Netlify, ou relie le dépôt à Vercel (commande `npm run build`, dossier `dist`, avec les variables de `.env.local`).
7. **Authentication > URL Configuration** : mets l'adresse de ton site dans **Site URL** et **Redirect URLs**.
8. **Authentication > Emails > SMTP Settings** : relie ton propre serveur d'envoi. Celui de Supabase est limité à quelques messages par heure, et ne sert qu'aux essais.

**Contrôle à faire avant d'inviter :** crée un second compte avec une autre adresse. Il doit rester bloqué sur « Ton compte attend une validation ». Active-le, partage-lui un dossier, et vérifie qu'il ne voit que ça.

**Rôles.** *Superadmin* : gère les comptes, les limites et les règles. *Utilisateur* : ses projets et ceux qu'on partage avec lui. *Invité* : seulement les dossiers reçus. Page **Utilisateurs**.

**Partager.** Dans un projet, **Partager** : l'adresse, le droit (lecture ou modification), les rubriques et une date de fin. La personne accepte, et le dossier apparaît dans son tableau de bord. « Aperçu » montre exactement ce qu'elle verra. Ne sont jamais partagés : coffre, société, mails, conversations avec l'IA, mémo et objectifs. Les chiffres d'un dossier reçu ne se mélangent pas à ton argent.

**Surveillance jour et nuit** : double-clique sur `surveillance-en-ligne.command` (Mac) ou `surveillance-en-ligne.cmd` (Windows). Une page Supabase s'ouvre pour te connecter, puis tout s'installe seul : le programme de contrôle, son mot de passe et le passage toutes les 30 minutes. Il peut aussi envoyer les alertes sur ton téléphone avec l'application gratuite **ntfy**. Relance-le quand tu veux : il met à jour sans rien effacer. Pour arrêter, lance `surveillance-en-ligne.cmd arreter`.

À la main, avec Slack ou Discord : `npx supabase@2 secrets set ALERT_URL=ADRESSE --project-ref TON-PROJET`.

**Google Drive et Analytics** : dans Google Cloud, crée un identifiant OAuth de type « Application Web » avec l'adresse de ton site, puis écris-le dans `.env.local` : `VITE_GOOGLE_CLIENT_ID=…`.

**Pas encore avec Supabase :** les mails au téléphone (sur ordinateur, le lanceur local suffit).

## 2. Te connecter avec un mot de passe

Première fois : entre avec Google ou un lien par e-mail, puis **Réglages > Compte > Mot de passe de connexion**.

Ce mot de passe ouvre YAK. Le **mot de passe maître** ouvre le coffre : choisis-en un différent. **S'il est oublié, le contenu du coffre est perdu.**

## 3. Relier tes services

| Service | Où | Ce qu'il faut |
|---|---|---|
| GitHub | Réglages > Connexions | Un jeton en lecture seule, déjà préparé par le lien affiché |
| Stripe | Projet > Ventes | Une clé limitée `rk_…` : « Lecture » sur Charges, Checkout Sessions, Invoices, Balance, Balance transactions, Disputes et Subscriptions |
| Supabase | Projet > Modifier | L'adresse du projet et la clé publique. Clé secrète et mots de passe : dans Accès et clés |
| Google Drive, Analytics, Search Console | Réglages > Connexions, ou page Google Drive | Lecture seule. Dans Google Cloud, sur le même projet : active **Google Drive API**, **Google Analytics Admin API**, **Google Analytics Data API** et **Google Search Console API**, puis ajoute ton adresse aux utilisateurs de test de l'écran de consentement |
| Netlify, Vercel | Réglages > Connexions | Un jeton. Le lanceur local doit tourner, car ton navigateur ne peut pas appeler ces services seul |
| Société | Projet > Société | Le nom ou le SIREN : la fiche se remplit avec l'annuaire public |
| Intelligence artificielle | Réglages > Intelligence artificielle | Facultatif : une clé Claude API avec une limite de dépense, ou ton propre serveur (partie 5) |
| PageSpeed | Réglages > Connexions | Facultatif : une clé Google limitée à PageSpeed Insights |

Les chiffres se mettent à jour quand tu ouvres une page ou cliques sur « Actualiser », coffre ouvert.

## 4. Lancer tes projets locaux

1. Ouvre YAK avec `lancer-yak.command` (Mac) ou `lancer-yak.cmd` (Windows) : le lanceur démarre avec lui et se relie tout seul.
2. Pour l'utiliser depuis YAK en ligne, ajoute l'adresse du site comme ci-dessous, relance, puis colle le code affiché dans **Réglages > Lanceur local**.
3. Dans un projet, **Modifier > Hébergeur, domaine et technique > Dossier du code**, par exemple `/Users/moi/Sites/monprojet` ou `C:\Sites\monprojet`.
4. Page **Code** : « Lancer le projet ».

Chrome et Edge demandent l'accès au réseau local : accepte. Safari peut bloquer cette liaison. Le lanceur n'écoute que ton ordinateur, exige le code, et ne démarre que les scripts du `package.json`. Avec ton propre nom de domaine, ajoute-le dans `.yvpro-lanceur.json` de ton dossier utilisateur : `"origins": ["https://mondomaine.fr"]`.

## 5. Mail et agents

**Mail.** Range l'adresse et le mot de passe de la boîte dans Accès et clés (type Boîte mail). Dans **Réglages > Mail**, choisis la passerelle : le lanceur local (gratuit, sur ton ordinateur). Gmail, Yahoo et iCloud demandent un mot de passe d'application. Microsoft (Outlook, Hotmail) n'accepte plus ce type de connexion. La passerelle n'enregistre pas ton mot de passe.

**Tri des mails.** YAK range chaque mail dans « À traiter », « À lire » ou « Moins important » d'après l'expéditeur, l'objet et tes contacts, sans rien envoyer ailleurs. Il se trompe parfois : le menu en haut du message fixe un expéditeur pour toujours. « Affiner avec l'IA » envoie seulement expéditeur, objet et date. « Rédiger avec l'IA » envoie le texte du mail et les fiches du projet à l'IA que tu as reliée. Rien ne part sans ton clic sur Envoyer.

**Suivi.** En répondant, choisis « Me relancer dans 3 jours ». L'échange revient dans l'onglet Suivi et dans le calendrier, sauf si la réponse arrive avant.

**Réseaux sociaux.** Chaque projet a son onglet : comptes, identifiants chiffrés dans le coffre, double sécurité, abonnés, rythme et publications. Les abonnés et les dates se notent à la main : YAK ne se connecte pas aux réseaux et ne publie pas à ta place.

**Ton serveur IA.** Réglages > Intelligence artificielle > Brancher un serveur : Ollama, LM Studio, vLLM ou toute adresse au format OpenAI. « Tester » liste les modèles. Un serveur sur ton ordinateur passe par le lanceur. Au téléphone, il lui faut une adresse https.

**Demander à YAK.** Sur le Dashboard, dans chaque projet et chez les agents : « qui me doit de l'argent ? », « prépare ma semaine », « stock des lacets ». La réponse est calculée sur tes données, sans IA et sans coût. Quand une IA est reliée, elle reçoit ces mêmes calculs.

**Agents.** Chaque agent a son rôle, son modèle, ce qu'il lit et sa limite de dépense. Chaque projet a son expert, qui cherche seulement dans ce dossier. Sans IA reliée, il retrouve quand même les fiches. Pour dépenser moins, il ne joint que les fiches, souvenirs et savoir-faire utiles à la question. Il propose, tu valides. Avant chaque envoi à l'IA, YAK masque les mots de passe, clés, cartes, IBAN, e-mails et téléphones qu'il reconnaît, même dans tes notes. Range quand même tes secrets dans le coffre.

**Importer.** Projet > Dossier > Importer : Excel, Word ou CSV. Un aperçu montre ce qui change avant d'écrire, et tout s'annule. Pour Amazon : Projet > Commerce > Amazon > Importer un rapport.

**Diffusion.** Coordonnées, horaires, bandeau ou réseaux : tu les écris une fois. La page Diffusion donne la ligne à coller dans chaque site, une seule fois. Tout ce qui est diffusé est public.

**Bugs.** Projet > Site et code > Bugs et journaux. Quand un projet lancé en local plante, son journal peut devenir un bug. « Copier pour corriger » prépare la demande pour ton outil de code. YAK ne modifie pas ton code lui-même.

## 6. Aller vite

- **Une phrase suffit :** « appeler le client demain #dcr ! » crée la tâche pour demain, dans DCR, en prioritaire. Il comprend aussi « vendredi », « 15 janvier », « dans 3 jours », « chaque semaine ».
- **Ctrl K** ouvre la recherche : elle trouve, ouvre et crée tout, sans la souris.
- **Annuler :** après une suppression ou une modification, le message propose « Annuler » pendant quelques secondes (sauf pour un fichier envoyé, effacé pour de bon).
- **Factures :** dans Argent, coche « Pas encore payé ». La facture attend dans « Factures en attente », hors de tes chiffres. « Relancer » prépare le message, tu l'envoies toi-même.
- **Sites :** YAK teste tes sites tout seul tant qu'il est ouvert. Pour un suivi jour et nuit, active la surveillance (partie 1).

## 7. Sécurité

- Le coffre est chiffré dans ton navigateur (AES-256). La base voit seulement le nom, le type, le projet, l'environnement, la date de renouvellement et le compte public (pseudo ou adresse).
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
| `npm run demo` | Démonstration |
| `npm test` | Tests |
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

## Nouveau dans la V11

- **Calendrier** : vues Mois, Semaine, Liste et Par projet. Bouton « Excel et CSV » : fichier type, export, et import avec aperçu qui met à jour sans doublon.
- **Argent** : « Nouveau mouvement » a trois entrées : à la main, depuis Stripe, Excel et CSV (relevé de banque compris).
- **Stripe** : plusieurs comptes, vrais intitulés de vente, client, facture, TVA, frais et remboursements. Report automatique par produit ou par mois. Les droits de lecture à donner à la clé ont changé : ajoute Checkout Sessions, Invoices et Balance transactions.
- **Connexion** : nouvelle page avec le logo, mot de passe visible à la demande, code à 6 chiffres envoyé tout seul.
- **Mode réel sans compte** sur ton ordinateur, sans fausses données.
- **Fenêtres** : nouveaux sélecteurs avec recherche et clavier, dates rapides, champs qui proposent.
- **SQL Supabase** : refuse de partir sans ton adresse, et affiche une vérification à la fin.

## Nouveau dans la V12
- Compte vide : la vraie version n'affiche que ta base. Au premier passage, crée tes 5 projets d'un clic ou reprends ce que tu avais saisi sans compte (aussi dans Réglages, Sauvegarde).
- Contacts : fiche complète avec historique, montants dus, favoris, doublons à réunir, import et export Excel, CSV et téléphone (.vcf).
- Intelligence IA (menu Outils) : DeepSeek, Mistral, OpenAI, Gemini, Groq, OpenRouter, Ollama, LM Studio ou ton serveur, et une IA au choix pour chaque agent.
- Agents : suggestions, création de tâches, rendez-vous et contacts, mise à jour des fiches après ton accord.
- Mail : alertes, tri par rayon, filtre par projet, rédacteur qui lit l'historique de la conversation. Rien ne part sans toi.
- Google Drive, Documents et fichiers de projet reliés entre eux.
- Devis : lecture d'une photo ou d'un PDF sur ton ordinateur, sans rien envoyer.
- Sociétés : colle un lien Pappers ou societe.com.
- Code : vrais commits et leur détail, langages, tests, fichiers du dépôt, dépôt retrouvé depuis le dossier du PC.
- Fil d'Ariane sur toutes les pages, onglets de projet regroupés, lanceur démarré tout seul.
- 12.0.1 : plus d'écran noir après la connexion ; YAK ouvre toujours la vraie version quand la base est reliée ; une ancienne fenêtre oubliée est fermée au lancement.
- 12.4 : chat YAK sur toutes les pages (Ctrl J) qui agit, annule, lit une page web, fait des relevés et des fichiers Excel, Word et CSV ; page Connexions avec un guide par service ; DeepSeek avec solde, prix et dépense réels ; sociétés et dossiers créés depuis un SIREN, un nom ou un lien, avec dirigeants, chiffres et annonces légales ; 14 thèmes de couleur ; menu masquable (Ctrl B) ; déconnexion dans le menu ; espace vide pour chaque nouvel utilisateur ; page Utilisateurs réservée au superadmin.
- 12.5 : style verre liquide renforcé ; Accès et clés avec note de sécurité, import depuis un navigateur ou un gestionnaire, contrôle des fuites connues, verrou réglable ; Réseaux sociaux avec planning, texte aidé par l'IA et relevé des abonnés ; Surveillance avec test complet (certificat, domaine, pages) et alertes sur l'ordinateur ; Historique avec graphique, filtres et export Excel ; navigation : retour au même endroit, passage d'un projet à l'autre sur la même page, pages récentes, raccourcis (touche ?) ; YAK ouvre les pages, explique les réglages, compare, classe et prévoit sans IA.
- 12.5.2 : ton propre serveur IA (LiteLLM, vLLM…) proposé en premier quand `VITE_IA_NOM` et `VITE_IA_URL` sont dans `.env.local` ; il ne reste que la clé à coller. Modèles Qwen : réponse directe, sans réflexion cachée.
- 12.6 : voyant de connexion en haut de chaque page (vert, orange, rouge) avec le détail de chaque liaison ; IA principale et secours : si ton serveur s'arrête, DeepSeek répond et la réponse le dit ; les agents cherchent eux-mêmes ce qui leur manque dans YAK avant de répondre ; agents Commercial et Technique ; dix savoir-faire de plus ; écran d'ouverture qui repart seul après un redémarrage.
- 12.6 aussi : page Automatisations (récupérer des événements, surveiller des prix, suivre une page, faire travailler un agent) avec une fenêtre de suivi étape par étape, relance, arrêt et historique ; événements récoltés à trier, à mettre au calendrier ou à exporter en Excel, .ics ou JSON ; la collecte lit les fiches schema.org, les calendriers, les flux RSS et les sites en JavaScript, ouverts sans compte ni cookies dans Edge ou Chrome.
- 12.6, vidéos : dix modèles prêts à lancer, dont six vidéos ; tout se personnalise avec un aperçu animé (style, format, couleurs, écriture, textes, période, ville, musique) ; YAK récolte les événements, les choisit, prépare les images et monte un MP4 sur ton ordinateur, avec sa légende. Rien n'est envoyé.
- 12.7 : chaque projet s'ouvre sur ses outils (site, accès, fichiers, Drive, tâches, argent, contacts, code, réseaux, expert) avec leur état ; accès en trois cases, « Ouvrir » copie l'identifiant puis propose le mot de passe ; Google Drive : YAK trouve le dossier du projet ou le crée, et récupère tout avec un aperçu ; « Ranger tout seul » pour les documents ; Connexions : colle une clé, YAK reconnaît le service ; menu par familles, guide de départ, haut de page plus court au téléphone.
- 12.7 aussi : les vidéos et leur musique sont gardées dans le navigateur (24 dernières), l'agenda du projet est rempli tout seul, et la fenêtre de démarrage relance YAK s'il s'arrête.
- 12.8 : toutes les fenêtres refaites sur le même modèle (essentiel d'abord, rubriques repliées qui disent ce qu'elles contiennent, boutons toujours visibles, clic à côté pour fermer, Ctrl Entrée pour enregistrer, saisie jamais perdue) ; feuilles qui se tirent vers le bas au téléphone ; après un ajout, « Voir » ouvre la fiche ; un seul sélecteur pour passer d'un projet à l'autre ou à tous.
- 12.8, démarrage : `lancer-yak.cmd` ouvre une version prête (dossier `poste`), sans `npm install`. Le dossier `node_modules` ne sert plus qu'à modifier le code : tu peux le supprimer pour gagner de la place. YAK prévient quand le disque est presque plein, et se met à jour tout seul quand de nouveaux fichiers arrivent. Pour refabriquer `poste` après un changement du code : `npm install`, puis `npm run poste`.
- 12.9 : « Importer un dossier » copie un dossier entier de l'ordinateur (ou de Google Drive installé dessus) avec ses sous-dossiers, sans rien relier ; on peut aussi glisser le dossier dans la page. Deux fenêtres superposées ne se gênent plus, refermer une liste ne referme plus la fenêtre, et YAK relancé juste après une fermeture démarre bien.
- 12.10 : ouverture bien plus rapide, première visite d'une page sans écran d'attente, ancienne liaison Firebase et code inutilisé retirés. Nouvelle société : quand le registre masque le nom, YAK le dit et te place dans la bonne case.
- 12.42 : YAK tourne en arrière-plan. Fermer le Terminal ne l'arrête plus, et il se relance seul après un plantage. Réglages montre depuis quand il tourne, son journal et le bouton pour l'arrêter. S'il est arrêté, un seul message le dit, au lieu d'une erreur dans chaque carte. Page Base corrigée sur téléphone.
- 12.41 : chaque chiffre s'ouvre et s'explique (provenance, appareil, page, type, semaine contre semaine). Les erreurs de tes visiteurs sont regroupées par problème, à noter comme bug d'un clic. Alertes sur le Dashboard et notification du Mac en cas de vague d'erreurs, d'arrêt net ou d'automatisation qui ne réagit plus. Visuel de la page de chaque projet sur sa fiche : ce qui tourne sur l'ordinateur, sinon le site public.
- 12.40 : suivi des bases. Nouveaux utilisateurs, commandes, contenus, visites et erreurs sur 24 h, 7 et 30 jours ; automatisations repérées dans le code et trace qu'elles laissent dans la base ; tables qui bougent et programme qui les écrit ; tables demandées mais absentes. Onglet « Chiffres » dans Bases de données, chiffres dans la vue d'ensemble. Site web, Code, Bugs, Base et Technique détaillés depuis le code. YAK prévient quand un autre navigateur a bien plus de données.
- 12.39 : copies automatiques dans « YAK sauvegardes », une minute après chaque changement, avec reprise en un clic depuis un navigateur vide. Restauration plus solide : un détail illisible est signalé, il ne bloque plus tout. Alerte du Mac quand un projet se met à écrire dans une base. Bugs bloquants regroupés par projet.
- 12.38 : Mail refait comme une vraie messagerie : boîte, recherche et onglets dans une seule carte, messages groupés par jour, actions au survol, texte propre (codes décodés, liens nommés, pied et historique repliés), mise en page d’origine à sa taille avec images bloquées. Publicités mieux reconnues, fausses alertes retirées. Chaque projet a sa page Mail.
- 12.37 : Bases de données, « Qui y accède » : d’après le code, quels projets lisent ou écrivent dans chaque base, table par table, qui a changé ce code et quand, nouveaux accès signalés. Chat : réponses au fil de l’eau, question jamais perdue, arrêter, continuer, réessayer. Savoir-faire longs coupés proprement et signalés.
- 12.36 : page Chat (historique, aperçu des fichiers Excel et Word, recherche web, vérifications), page Agents refaite, savoir-faire repris de GitHub : on colle une adresse, on relit, on choisit qui s’en sert. Essai du savoir-faire choisi pour une demande. Lien d’une base trouvée sans ouvrir le coffre, alertes de sécurité jugées sur les vrais champs.
- 12.35 : connexion directe. YAK trouve dans les fichiers de tes projets les bases (Firebase, Supabase, PostgreSQL, MySQL, SQLite), les boîtes mail et Stripe, ou les reconnaît quand tu les colles. Les clés trouvées restent dans leurs fichiers. Chaque base est contrôlée : tables personnelles lisibles sans compte, tables manquantes, dernière donnée, vitesse. Lecture seule.
- 12.34 : ménage bien plus prudent (données, voix, caches, fichiers ignorés par Git et pages réelles ne sont jamais proposés), dossiers de dépendances bloqués à l'envoi, projets du dossier personnel trouvés, réponse à un mail envoyé adressée à la bonne personne.
- 12.33 : Mail lit le contenu : ce qu'on te demande, le délai, le montant, les arnaques, tes messages sans réponse, recherche en phrases, conversations regroupées, ménage par expéditeur, annulation. Surveillance, Ordinateur : suivi complet d'une application Expo (App Store, mises à jour à distance, code QR), ménage des fichiers inutiles vers « YAK mis de côté », branches et envoi contrôlé sur la branche principale, logos lus dans les dossiers.
- 12.32 : Surveillance, Ordinateur : tout ce qui tourne sur ton Mac, même lancé ailleurs, avec ports, journaux, dates, chemin, et la bonne version de chaque projet comparée entre ses copies et avec GitHub.
- 12.31 : un veilleur teste tes sites même page fermée, tant que YAK tourne : toutes les 15 minutes, toutes les 2 minutes pendant une panne, sans confondre une panne avec une coupure de ta connexion. Alertes du Mac, démarrage avec la session (Surveillance > Alertes et réglages). Projets de cet ordinateur : dossier, service local et travail non enregistré dans Git, même sans package.json. « Lancer » crée un fichier de lancement dans « lanceurs » : il télécharge le projet depuis GitHub si le dossier manque, installe les dépendances, puis démarre. Diagnostic : points nouveaux et points corrigés, pages testées différentes chaque jour.
- 12.30 : Surveillance refaite. « À faire en premier » classe les urgences de tous les sites. Diagnostic quotidien d’une trentaine de points (sécurité, Google, vitesse, e-mails, liens et plan du site), avec la correction à faire et une note sur 100 ; un point peut être accepté tel quel. « Temps suivi » dit sur quelle part des heures la disponibilité est vraiment mesurée. Les lenteurs communes à tous les sites viennent de la connexion et ne comptent plus. Temps de réponse mesuré comme un premier visiteur, et détaillé. Vendeur du domaine lu au registre.
- 12.29 : YAK sur Mac comme sur Windows (fichier de démarrage, raccourcis ⌘, messages, navigateurs pour le PDF) ; première ouverture automatique après un téléchargement ; même protection en local qu’en ligne contre le code étranger ; lecture d’un site jamais redirigée vers ta box ou ton ordinateur ; mode hors ligne réparé (il ne s’installait pas toujours, puis perdait ses fichiers de démarrage) ; une relance ne parle plus de « précédents messages » si le client n’en a reçu aucun ; page Argent lisible au téléphone.
- 12.28 : bases de données dans les alertes, la Vue 360, les agents et les réponses (« combien de clients dans la base ? ») ; mise en page revue pour une fenêtre moyenne ; fonds colorés plus fidèles aux thèmes.
- 12.27 : page Bases de données (Supabase et Firebase avec ton compte, clé générée pour WordPress, PrestaShop, PHP, Netlify, Vercel), lecture seule ; un dossier créé par l'agent se remplit dans une fenêtre d'avancement ; une action annoncée par l'IA est toujours donnée à YAK, sinon c'est dit ; règles revues : 21 règles prêtes, état en direct, « Tout faire », dates sûres.
- 12.26 : toutes les pages revues, 43 thèmes (Joker, Iron Man, Spider-Man, Shrek, Batman…), Dashboard refait : blocs à ranger dans ton ordre, évolution sur 6 ou 12 mois, ce qui attend ton accord, tri par projet.
- 12.25 : pièces jointes dans les mails (fichier de l’ordinateur, document de YAK, devis ou facture) ; « Envoyer au client » joint le vrai PDF ; relance avec la facture jointe ; bouton PDF sur les devis et factures ; contrôle et six secondes pour annuler aussi dans « Nouveau message ».
- 12.24 : Liquid Glass assumé. Menu, barre du haut, onglets, barre du téléphone et bouton YAK en vrai verre, avec le contenu qui passe dessous ; goutte qui glisse sous le choix actif ; fenêtres et menus translucides ; un seul fond dégradé à la couleur du thème ; le contenu reste net. Respecte « réduire la transparence » et « réduire les animations ».
- 12.23 : réponses aux mails. YAK peut les préparer dès l’arrivée, coffre ouvert (page Mail, bouton « Réponses ») ; onglet « Réponses prêtes » pour relire l’une après l’autre ; consignes par boîte ; contrôle avant envoi (passages à compléter, montants, dates, numéros, promesses, RIB) ; six secondes pour annuler un envoi ; brouillons gardés, chiffrés, sur cet ordinateur. Rien ne part sans toi.
- 12.22 : l’important d’abord. Le Dashboard s’ouvre sur « À faire maintenant » et les 7 prochains jours ; « Et ensuite », en bas des pages, mène là où quelque chose t’attend ; les adresses comme #projets ou #factures ouvrent la bonne page ; boutons sur une seule ligne sur téléphone ; démarrage plus léger.
- 12.21 : connexions plus simples. « Retrouver mes connexions » reprend ce qui est déjà relié sur l’ordinateur (GitHub, Stripe, Netlify, Supabase, IA, fichier Google) ; Gmail, Outlook et Microsoft 365 s’ouvrent avec le compte, sans mot de passe ; Supabase remplit seul l’adresse et la clé publique ; le fichier Google et la clé Stripe sont repris tout seuls ; PayPal, Canva, Airtable et Linear proposés ; contrôle automatique et liste des connexions à réparer.
- 12.20 : ticket ou facture d’achat lus sur une photo (montant, TVA, fournisseur, projet, sans doublon avec la banque), service client réuni (mails, litiges, avis, historique du client), mots-clés Google (pages et recherches qui montent ou baissent, article à écrire, positions suivies).
- 12.19 : règles « quand… alors… », boîte « À valider », procédures prêtes pour chaque métier (boutique, Amazon, site, application, bâtiment), tâches liées, objectifs, temps passé et rentabilité, revue de la semaine, prévisions, plan avant une grosse demande, note de qualité par agent, historique avec auteur et raison.
- 12.18 : relevés lus pour treize présentations de banques, avec ou sans en-tête, et leur solde ; surveillance en ligne installée par un double-clic sur « surveillance-en-ligne.cmd », alertes au téléphone ; page Contacts beaucoup plus rapide avec des centaines de fiches
- 12.17 : relevé bancaire (OFX, CSV, Excel, QIF) lu dans le navigateur et rapproché des factures, abonnements et mouvements, sans doublon ; trésorerie sur 90 jours à partir du solde, avec alerte avant zéro ; total des abonnés complet même sans projet
- 12.16 : chaque montant d’une réponse est contrôlé avec tes données, corrigé ou signalé ; bouton pour signaler une erreur, retenue pour la suite ; l’IA ouvre elle-même la méthode qui lui manque ; trois savoir-faire de plus (point d’avancement, procédure, traduction) ; veilleur « Fiabilité du suivi » ; encart « Ce qui a changé » après une mise à jour ; plus de tâche ni de mouvement créés en double ; pages plus nettes au téléphone
- 12.15 : page d’un projet refaite, sans doublon, chaque case vide propose l’action qui la remplit ; société trouvée sur le site, reliée d’un clic ; bouton « Mettre à jour » partout ; YAK fait au lieu d’expliquer : il relit les sources avant de répondre et peut modifier mouvements payés, documents, comptes sociaux et raccourcis.
- 12.14 : Vue 360 de chaque projet, avec ce qui va, ce qui ne va pas, l’endroit exact et les bugs à noter d’un clic ; relevé des abonnés depuis le lien du profil, gains par semaine, mois et trimestre, courbe.
- 12.13 : Documents, dépôt de fichiers sur toute la page et dossiers de l’ordinateur ouverts à YAK ; page Google avec Search Console, Analytics et fiches Google, une seule connexion qui tient ; GitHub et OpenRouter sans clé à copier ; boîte mail avec tous les réglages IMAP et SMTP, trouvés et testés ; fenêtre d’un accès refaite.
- 12.12 : devis en PDF ou en photo, lus et rangés tout seuls ; devis reçus ; page Agents refaite, fichier joint à la conversation ; état des connexions exact ; fichier Excel des contacts plus clair ; recherche d’une société par l’adresse de son site.
- 12.11 : style plus sobre, fond uni et une seule couleur vive, choix « Couleur vive » dans Réglages. La vraie icône de chaque site devient le logo de son projet. Nouvelle publication : YAK cherche le sujet sur Internet, lit les pages, écrit trois versions et montre ses sources. La conversation répond aux mails : elle lit le message ouvert, écrit la réponse dans la page, et tu envoies d’un clic. Argent relié à Stripe : ventes de l’année par produit, frais compris. Boîte mail ajoutée depuis Accès et clés. Connexion à Netlify, Stripe, Supabase, Notion ou Sentry avec son compte, sans clé. Pages Agents, Accès et clés et Connexions refaites, 32 savoir-faire réécrits, profil et mémoire signée, créneaux libres du calendrier. Automatisations sort du menu : elle s’ouvre depuis Agents et Réseaux sociaux.
