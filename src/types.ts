import type { Day, Hist, Incident } from '../commun/record.js'
import type { Audit } from '../commun/audit.js'
import type { Team } from './lib/team.ts'
export type { Day, Hist, Incident }
export type Status = 'idee' | 'encours' | 'actif' | 'pause'
export type Repeat = 'none' | 'monthly' | 'quarterly' | 'yearly'
export type TaskRepeat = 'none' | 'daily' | 'weekly' | 'monthly'
export type Step = { t: string; ok: boolean }
export type Link = { label: string; url: string }

export type Kind = 'boutique' | 'amazon' | 'app' | 'site' | 'btp' | 'autre'
export type Page = 'apercu' | 'base' | 'reseaux' | 'bugs' | 'importer' | 'assistant' | 'taches' | 'calendrier' | 'chantiers' | 'produits' | 'amazon' | 'feuille' | 'ventes' | 'code' | 'infra' | 'argent' | 'fichiers' | 'site' | 'societe' | 'contacts' | 'mail' | 'acces' | 'notes' | 'journal' | 'devis' | 'materiel'
/** Page à contrôler, avec un texte qui doit y être */
type Watch = { url: string; text?: string }
export type Project = {
  /** dossier reçu : nom de son propriétaire */ by?: string; watch?: Watch[]; /** maintenance jusqu'à cette date ISO */ maint?: string; /** cause notée pour un incident */ causes?: Record<string, string>; /** ce que YAK a lu sur le site */ seen?: { at: string; title?: string; desc?: string; facts: { k: string; v: string }[]; missing: string[] }
  /** alertes reportées : clé -> date de retour */ snooze?: Record<string, string>; /** points du dossier sans objet */ skip?: string[]
  /** reporte les ventes Stripe dans Argent */ stripeBook?: boolean; /** une ligne par produit et par mois, au lieu d'une ligne par mois */ stripeBy?: 'produit'; /** dossiers de documents créés à la main, même vides */ dirs?: string[]
  companyId?: string; /** image choisie, réduite, en data: */ logo?: string; /** icône lue sur le site : adresse d'origine, image carrée, date */ icon?: { of: string; src: string; at: string }
  /** dépôt GitHub, sous la forme proprietaire/nom */ repo?: string; /** page d'administration */ admin?: string
  /** référence Supabase et clé publique ; les clés secrètes vont dans le coffre */ supabase?: string; supabaseKey?: string
  /** dossier Google Drive ; dossier du code sur l'ordinateur */ drive?: string; local?: string; /** adresse de son service sur cet ordinateur, comme http://127.0.0.1:8765 */ localUrl?: string
  kind?: Kind; pages?: Page[]; /** objectif de revenus mensuel, en centimes */ goal?: number; /** coût d'une heure de travail, en centimes */ hour?: number; /** recherches Google suivies */ words?: string[]; stack?: string; audit?: string[]
  id: string; name: string; status: Status; color: string; url?: string; description?: string
  company?: string; siret?: string; host?: string; registrar?: string; account?: string
  links?: Link[]; notes?: string; createdAt: string
}
export type Task = { id: string; title: string; projectId?: string; due?: string; doing?: boolean; high?: boolean; note?: string; /** personne chargée de la tâche */ who?: string; whoId?: string; /** en attente de quelqu'un ou de quelque chose ; vide si non précisé */ wait?: string; /** proposition d'agent à l'origine de la tâche */ from?: string; steps?: Step[]; repeat?: TaskRepeat; /** première date, garde le jour d'origine */ anchor?: string; done: boolean; doneAt?: string; /** attend la fin de ces tâches */ needs?: string[]; /** calculé à la lecture : une tâche attendue n'est pas finie */ locked?: boolean; /** temps passé, [jour, minutes] */ time?: [string, number][]; /** chantier concerné */ site?: string; /** procédure lancée : numéro et nom */ run?: string; runName?: string; createdAt: string }
type Deadline = { id: string; title: string; projectId?: string; date: string; category: string; repeat: Repeat; /** coût habituel en centimes */ amount?: number; /** première date, garde le jour d'origine */ anchor?: string; done: boolean; createdAt: string }
/** amount est en centimes, toujours positif */
export type Money = { id: string; label: string; projectId?: string; kind: 'income' | 'expense'; amount: number; date: string; repeat: Repeat; end?: string; /** premier jour de l'abonnement, qui garde le 31 */ anchor?: string; /** date de la facture, gardée après le paiement */ issued?: string; /** facture pas encore payée : hors des totaux */ open?: boolean; /** à payer avant le */ due?: string; /** client ou fournisseur */ who?: string; /** numéro de facture */ ref?: string; /** TVA comprise dans le montant, en % */ vat?: number; /** chantier facturé */ site?: string; /** dernière relance */ chased?: string; /** poste de dépense ou de revenu */ cat?: string; /** lien du justificatif */ doc?: string; /** lignes de relevé bancaire rapprochées */ bank?: string[]; createdAt: string }
export type Doc = { id: string; title: string; projectId?: string; category: string; url: string; /** à renouveler avant le */ expires?: string; path?: string; createdAt: string }
export type Contact = { /** fonction dans l'entreprise, second numéro, TVA, site */ job?: string; phone2?: string; tva?: string; web?: string; star?: boolean; id: string; name: string; projectId?: string; role?: string; email?: string; phone?: string; org?: string; address?: string; siren?: string; note?: string; createdAt: string }
export type Mailbox = { id: string; address: string; projectId?: string; usage?: string; webmail?: string; createdAt: string }
export type ItemType = 'bug' | 'offre' | 'achat' | 'chantier' | 'produit' | 'fonction' | 'env' | 'base' | 'service' | 'commande' | 'reseau' | 'post' | 'rdv' | 'piece' | 'materiel' | 'flux' | 'evenement' | 'regle' | 'avis' | 'procedure' | 'objectif' | 'revue' | 'retour'
/** Écriture préparée, pas encore faite */
export type Ch = { c: Coll; item: any } | { c: Coll; id: string; part: any }
export type WhenKey = 'devis' | 'retard' | 'panne' | 'stock' | 'litige' | 'chantier' | 'tache' | 'echeance' | 'objectif' | 'ventes' | 'silence' | 'expire' | 'grave' | 'tests' | 'reassort' | 'plainte' | 'chute' | 'muet' | 'papier' | 'base'
export type ThenKey = 'chantier' | 'acompte' | 'procedure' | 'tache' | 'relance' | 'bug' | 'prevenir'
/** Règle « quand… alors… » */
export type Rule = { when: WhenKey; days?: number; then: { do: ThenKey; /** procédure à lancer */ proc?: string; /** titre de la tâche */ title?: string; /** acompte, en % */ share?: number }[]; /** demander avant, ou faire seul */ mode: 'valider' | 'seul'; /** active depuis */ since: string; /** déjà vrais à l'activation : laissés de côté */ seen?: string[] }
/** Étape d'une procédure : jour compté depuis le début, ou avant la fin s'il est négatif */
export type ProcStep = { t: string; j: number; note?: string; /** attend l'étape numéro n, à partir de 0 */ after?: number[] }
export type Metric = 'revenus' | 'resultat' | 'abonnes' | 'taches' | 'libre'
export type Goal = { metric: Metric; target: number; base: number; unit?: string; /** relevés à la main */ log?: [string, number][] }
/** Ligne d'un devis ou d'une facture : prix unitaire hors taxe en centimes, TVA en % */
export type PieceLine = { t: string; q: number; u: string; p: number; v: number }
/** Fiche métier : un chantier, un produit ou une fonction à développer */
export type Item = {
  id: string; type: ItemType; projectId?: string; title: string; state: string; note?: string; createdAt: string
  client?: string; place?: string; amount?: number; progress?: number; start?: string; end?: string
  price?: number; cost?: number; stock?: number; low?: number; version?: string
  /** bug : gravité, origine */ level?: 'haut' | 'moyen' | 'bas'; from?: string; doneAt?: string
  /** Amazon : identifiant, référence, frais d'expédition FBA, commission en %, préparation et envoi, TVA en % */ asin?: string; sku?: string; /** marque et place de marché */ brand?: string; market?: string; fee?: number; rate?: number; ship?: number; vat?: number; /** en route vers Amazon, ventes 30 jours, délai fournisseur, offre en vedette en %, rang */ way?: number; sold?: number; lead?: number; box?: number; rank?: number; qty?: number
  url?: string; branch?: string; engine?: string; env?: string; category?: string; body?: string; /** dernière sauvegarde et délai en jours */ backup?: string; every?: number
  /** réseau social : réseau, nom public, abonnés, dernier relevé, dernière publication, essentiel, double sécurité ; every = rythme en jours */ net?: string; handle?: string; fans?: number; fansWas?: number; /** relevés d'abonnés, un par jour */ log?: [string, number][]; last?: string; core?: boolean; two?: boolean; /** devis reçu d'un fournisseur */ got?: boolean; /** publication : réseaux visés, pages lues */ nets?: string[]; srcs?: { url: string; title: string }[]
  /** automatisation : réglage, passages et dernier relevé */ flow?: Flow; runs?: Run[]; snap?: Record<string, string>; /** événement récolté : image, source, automatisation */ img?: string; src?: string; city?: string; flowId?: string
  /** rendez-vous : heure et durée en minutes */ at?: string; dur?: number
  /** devis, facture, avoir */ pk?: 'devis' | 'facture' | 'avoir'; ref?: string; address?: string; siren?: string; lines?: PieceLine[]; regime?: 'franchise' | 'auto'; op?: string; site?: string; /** devis ou facture d'origine */ quote?: string
  /** types de projets concernés ; absent : tous */ kinds?: Kind[]
  /** règle, procédure, objectif */ rule?: Rule; proc?: ProcStep[]; goal?: Goal
  /** proposition : lignes à faire, relance à écrire, action d'agent, auteur, raison, règle ou agent d'origine, date de la décision */ todo?: { t: string; ch: Ch[]; off?: boolean }[]; bill?: string; act?: Act; by?: string; why?: string; ruleId?: string; agentId?: string; decidedAt?: string
  /** revue de la semaine : les tâches choisies */ picks?: string[]; /** retour d'un client : note sur 5, réponse donnée */ stars?: number; reply?: string
}
export type FlowKind = 'evenements' | 'prix' | 'page' | 'agent' | 'video'
/** Modèle de vidéo : tout ce que l'on peut personnaliser */
export type VideoTpl = { look: 'affiche' | 'carte' | 'liste'; size: '9:16' | '4:5' | '1:1' | '16:9'; bg: string; ink: string; accent: string; font: 'moderne' | 'forte' | 'elegante'; title: string; sub?: string; end: string; link?: string; count: number; sec: number; span: 'weekend' | '7' | '30' | 'tout'; free?: boolean; city?: string; show: { image: boolean; date: boolean; place: boolean; price: boolean }; /** image du projet au début et à la fin */ logo?: boolean }
export type Flow = { kind: FlowKind; urls?: string[]; /** à la main, ou tant que YAK est ouvert */ each: 'main' | 'heure' | 'jour' | 'semaine'; /** mots à garder, à écarter */ keep?: string; drop?: string; /** ouvrir les fiches et les pages suivantes */ deep?: boolean; max?: number; /** ajouter tout de suite au calendrier, créer une tâche quand ça change */ cal?: boolean; task?: boolean; /** vidéo : modèle, et événements déjà récoltés au lieu du web */ tpl?: VideoTpl; from?: 'web' | 'deja'; /** modèle d'origine */ base?: string; agentId?: string; ask?: string }
type StepState = 'attente' | 'cours' | 'ok' | 'alerte' | 'erreur' | 'passe'
export type FlowStep = { key: string; name: string; state: StepState; note?: string; ms?: number; lines?: { t: string; s: StepState; n?: string }[] }
export type Run = { id: string; at: string; ms?: number; state: 'cours' | 'ok' | 'alerte' | 'erreur' | 'arret'; by: 'main' | 'horaire'; sum?: string; steps: FlowStep[] }
export type Note = { id: string; projectId?: string; title: string; body: string; updatedAt: string; createdAt: string }
type Log = { id: string; projectId: string; text: string; at: string; /** agent ou règle ; absent : toi */ by?: string; why?: string }
export type Company = { id: string; name: string; legal?: string; siren?: string; siret?: string; tva?: string; rcs?: string; capital?: string; address?: string; manager?: string; naf?: string; created?: string; closed?: boolean; /** RIB ou moyen de paiement imprimé sur les factures */ pay?: string; kbisDate?: string; kbisUrl?: string; statutsUrl?: string; note?: string; createdAt: string }
export type MailLine = { /** début du texte, lu dans la boîte et jamais enregistré */ peek?: string; /** la messagerie a refusé la signature de l'expéditeur */ auth?: 'fail'; /** message envoyé par moi */ out?: boolean; /** dossier, pour une recherche partout */ folder?: string; uid: number; from: string; mail?: string; subject: string; at: string; seen: boolean; files?: boolean; /** envoi en nombre, déjà répondu, suivi dans la messagerie */ bulk?: boolean; answered?: boolean; star?: boolean; /** page de désinscription */ unsub?: string }
export type MailBody = { text: string; html?: string; from?: string; to?: string; reply?: string; id?: string; refs?: string; files: { name: string; size: number; type?: string }[] }
export type Folder = { path: string; name: string; use?: string; unread?: number }
/** Pièce jointe d'un message envoyé */
export type MailFile = { name: string; size: number; /** contenu en base64 */ data: string }
export type MailCall = { op: 'list' | 'body' | 'file' | 'flag' | 'move' | 'folders' | 'send' | 'test' | 'thread' | 'waits'; find?: MailFind; /** cherche aussi dans Archives et Envoyés */ wide?: boolean; /** dossier où remettre un message déplacé */ back?: string; /** mes autres adresses */ me?: string; smtpUser?: string; smtpPass?: string; /** personne dont on veut tous les échanges */ who?: string; host: string; port: number; user: string; pass: string; /** accès donné par Google ou Microsoft, à la place du mot de passe */ access?: string; folder?: string; uid?: number; index?: number; query?: string; before?: number; seen?: boolean; to?: 'archive' | 'trash' | 'junk' | 'back'; smtp?: string; smtpPort?: number; mail?: { /** nom affiché chez le destinataire */ name?: string; from: string; to: string; cc?: string; subject: string; text: string; reply?: string; refs?: string; files?: { name: string; data: string }[] } }
export type Exchange = { at: string; mine: boolean; subject: string; text: string }
export type MailFind = { text?: string; from?: string; to?: string; subject?: string; files?: boolean; unread?: boolean; since?: string; before?: string }
/** Message envoyé resté sans réponse */
export type Wait = { uid: number; folder: string; id?: string; mail: string; name: string; subject: string; at: string; peek?: string }
export type MailAnswer = { waits?: Wait[]; wrote?: Record<string, number>; /** où le message a été rangé */ place?: { folder: string; uid: number }; cut?: boolean; thread?: Exchange[]; list?: MailLine[]; unread?: number; more?: boolean; body?: MailBody; folders?: Folder[]; file?: { name: string; type: string; data: string }; ok?: boolean; note?: string }
/** Suivi d'un échange par mail, ou règle de tri pour un expéditeur */
export type Follow = { id: string; kind: 'suivi' | 'regle'; mail?: string; from?: string; subject?: string; projectId?: string; box?: string; uid?: number; folder?: string; msg?: string; state?: 'repondre' | 'attente' | 'fait'; due?: string; note?: string; rank?: 'top' | 'read' | 'low'; createdAt: string }
export type SecretType = 'login' | 'api' | 'ssh' | 'bdd' | 'supabase' | 'social' | 'mail' | 'env'
/** Le nom, le type, l'environnement, la date d'expiration et le projet sont lisibles ; tout le reste est chiffré dans ct */
export type Secret = { id: string; label: string; type?: SecretType; env?: string; expires?: string; /** compte public : réseau et pseudo, ou adresse de la boîte */ net?: string; handle?: string; /** signature ajoutée aux mails envoyés */ sign?: string; /** ce que YAK doit savoir pour répondre depuis cette boîte */ brief?: string; projectId?: string; iv: string; ct: string; createdAt: string }
/** id = 'vault' : clé du coffre, elle-même chiffrée par le mot de passe maître */
export type Meta = { /** change quand la clé du coffre change */ kid?: string; id: string; salt: string; iter: number; iv: string; ct: string }
export type Commit = { sha: string; msg: string; by: string; at: string; url: string }
export type Ref = { n: number; title: string; by: string; at: string; url: string; draft?: boolean }
export type RepoState = {
  repo: string; url: string; private: boolean; branch: string; language?: string; pushedAt: string; commits: Commit[]; /** commits par semaine, la plus récente en dernier */ weeks: number[]; more: boolean
  pulls: Ref[] | null; issues: Ref[] | null; branches: string[] | null; run: { name: string; status: string; result: string | null; at: string; url: string; branch: string } | null
  /** parts des langages, en % */ langs?: [string, number][]; authors?: [string, number][]; runs?: { name: string; status: string; result: string | null; at: string; url: string; branch: string }[]; desc?: string; home?: string; kb?: number; license?: string
  release: { tag: string; at: string; url: string } | null; deploy: { env: string; state: string; at: string; url?: string } | null
}
export type Scores = { url: string; performance: number; accessibility: number; practices: number; seo: number }
export type Sales = { currency: string; live: boolean; partial: boolean; others: boolean; today: number; d30: number; n30: number; /** moyenne des paiements non remboursés en entier */ basket?: number; prev30: number; days: number[]; from: string; months: Record<string, number>; refunds30: number; failed30: number; recent: { id: string; amount: number; refunded: number; currency: string; status: string; at: string; what: string }[]; disputes: { id: string; amount: number; currency: string; reason: string; due: string | null }[]; available: number | null; pending: number | null; subs: number | null; moreSubs: boolean }
export type WordSum = { clicks: number; was: number; up: { k: string; clicks: number; was: number; why: string }[]; down: { k: string; clicks: number; was: number; why: string }[]; idea?: { k: string; gain: number; kind: 'article' | 'ameliorer' } }
export type Hub = { host?: { service: string; name: string; admin: string; state: string; at?: string; repo?: string }; stats?: { users: number; views: number; before: number; url: string }; search?: { clicks: number; shown: number; top: { q: string; clicks: number }[] } }
/** Dernière lecture d'un service relié ; id = gh-, ps-, sb-, st- ou ml- suivi du projet */
/** Outil d'un service relié ; read : il ne fait que lire */
export type McpTool = { name: string; title: string; about: string; read: boolean; args: { k: string; need: boolean; type: string; about: string }[] }
/** Base de données d'un projet : tables et nombres de lignes, sans leur contenu */
export type Base = { kind: 'supabase' | 'firebase' | 'cle' | 'direct'; /** liaison directe : moteur, et numéro de la connexion gardée par le lanceur ; sans numéro, la clé est dans le coffre */ engine?: string; src?: string; /** fichier d'où vient la connexion */ from?: string; /** contrôles de la dernière lecture */ points?: { l: 'bad' | 'warn' | 'info' | 'ok'; t: string; d?: string }[]; ms?: number; last?: string; size?: number; /** projet Supabase ou Firebase, ou identifiant de la clé */ ref: string; name: string; /** où tourne le fichier de liaison */ tech?: 'supabase' | 'firebase' | 'node' | 'php'; tables: { n: string; r: number; /** estimation */ about?: boolean; /** sans règle d'accès */ open?: boolean; /** lisible sans compte */ pub?: boolean }[]; total: number; /** comptes utilisateurs */ users?: number; /** relevés [date, lignes] */ log: [string, number][]; /** ce qui se crée, jour par jour */ flow?: import('./lib/suivi').Flow; /** automatisations sans trace, au dernier rapprochement */ still?: { at: string; l: { name: string; label: string; s: 'manque' | 'absente' | 'retard'; since?: string }[] } }
export type Sync = { base?: Base; /** service relié avec un compte ; off : caché aux agents */ mcp?: { key: string; name: string; url: string; tools: McpTool[]; off?: boolean }; /** compte d'une IA : solde ou total consommé, avec les relevés [date, valeur] */ wallet?: { currency: string; left?: number; used?: number; log: [string, number][]; error?: string }; id: string; projectId: string; at: string; /** échec de la dernière tentative ; at reste celle du dernier succès */ error?: string; github?: RepoState; scores?: Scores; sales?: Sales; mail?: { unread: number; /** importants et non lus */ top?: number }; /** contenu diffusé sur le site du projet */ shared?: string; /** solde du compte bancaire, en centimes */ bank?: { amount: number; date: string }; hub?: Hub; /** recherches Google : ce qui monte, ce qui baisse */ words?: WordSum; supabase?: { ref: string; ok: boolean; ms: number; version: string; error?: string } }
/** Écrit uniquement par la fonction de surveillance ; id = id du projet */
export type Check = { /** test complet fait par le lanceur */ real?: boolean; /** dernier contrôle du certificat et du domaine */ slowAt?: string; id: string; ok: boolean; url: string; status?: number; ms?: number; error?: string; checkedAt: string; /** test fait par ce navigateur, sans la fonction de surveillance */ local?: boolean; downSince?: string | null; sslExpires?: string | null; domainExpires?: string | null; /** derniers relevés, le plus récent à la fin */ hist?: Hist[]; /** un résumé par jour, sur 90 jours */ days?: Day[]; /** pannes, lenteurs et pages abîmées */ inc?: Incident[]; pages?: { url: string; ok: boolean; why?: string }[]; /** détail du temps de réponse, en ms */ time?: { total: number; dns: number; tcp: number; tls: number; wait: number }; /** vendeur du domaine, lu au registre */ registrar?: string | null; /** diagnostic complet, une fois par jour */ audit?: Audit }

/** Projet de cet ordinateur, suivi par le veilleur : rien ne part sur Internet */
export type Place = { id: string; path: string; url?: string; at: string; /** dossier présent et lisible */ found: boolean; error?: string; stack?: string[]; scripts?: string[]; /** lancement fait depuis YAK */ run?: { on: boolean; url: string | null; step: string; code: number | null; log: string[]; file?: string }; /** la page lancée répond */ live?: boolean; git?: { branch: string; dirty: number; ahead: number | null; last?: string; msg?: string } | null; /** son service répond ; absent s'il n'a pas d'adresse */ ok?: boolean; ms?: number; why?: string; hist?: Hist[]; days?: Day[]; inc?: Incident[] }
/** Serveur IA au format OpenAI (Ollama, LM Studio, vLLM, DeepSeek…). La clé, s'il y en a une, est dans le coffre : cx-ai-<id> */
export type AiServer = { id: string; name: string; url: string; model: string; models?: string[]; /** passe par le lanceur de cet ordinateur */ via?: boolean; /** ordre de réponse : 0 est l'IA principale */ rank?: number; /** ne sert jamais de secours */ solo?: boolean; /** format de réponse accepté, trouvé au test */ json?: 'schema' | 'object' | 'text'; /** prix en dollars par million de jetons */ priceIn?: number; priceOut?: number; /** prix lus chez le fournisseur ou dans un catalogue public, par modèle */ prices?: Record<string, { in: number; out: number; cache?: number }>; pricedAt?: string; /** écrit la dépense réelle du mois dans Argent */ book?: boolean; createdAt: string }
export type Part = 'alertes' | 'societe' | 'liens' | 'taches' | 'calendrier' | 'argent' | 'ventes' | 'code' | 'fiches' | 'contacts' | 'acces' | 'notes'
export type Agent = { /** ce qu'il peut écrire ; absent = tout */ writes?: string[]; id: string; name: string; job: string; instructions: string; /** 'claude' ou id d'un AiServer */ brain: string; /** auto choisit le modèle Claude selon la demande */ model?: string; /** vide : tous les projets actifs */ projects?: string[]; reads: Part[]; skills?: string[]; memory: boolean; /** jetons de contexte au maximum */ budget: number; /** jetons par mois au maximum */ cap?: number; off?: boolean; createdAt: string }
export type MemoryKind = 'regle' | 'fait' | 'preference' | 'decision'
export type Memory = { id: string; text: string; kind: MemoryKind; projectId?: string; agentId?: string; /** toujours envoyé */ pin?: boolean; /** d'où vient l'information, et qui l'a écrite */ source?: string; by?: string; /** dernière correction */ updatedAt?: string; createdAt: string }
export type Skill = { id: string; name: string; /** quand l'utiliser : sert à la choisir */ when: string; body: string; off?: boolean; createdAt: string; /** repris d'un dépôt GitHub : où, et quelle version */ from?: { repo: string; path: string; sha: string; at: string; /** texte retouché ici : une mise à jour le remplacerait */ edited?: boolean } }
export type Act = { /** pour rdv et update : champs à écrire, « heure=14:30; lieu=Paris » */ set?: string; /** destinataire d'un mail, par son nom */ to?: string; /** message auquel ce mail répond */ mail?: MailLine & { box: string; folder: string }; type: 'task' | 'deadline' | 'note' | 'memory' | 'mail' | 'post' | 'rdv' | 'contact' | 'update' | 'money' | 'project' | 'product' | 'quote' | 'delete' | 'export' | 'company' | 'item' | 'procedure'; /** refusée ; essai en échec */ refused?: boolean; failed?: boolean; /** fait tout seul, à annuler si besoin */ auto?: boolean; undone?: boolean; title: string; detail: string; project: string; date: string; done?: boolean }
export type Turn = { role: 'user' | 'assistant'; content: string; at: string; /** arrêtée avant la fin */ cut?: boolean; acts?: Act[]; use?: { model: string; input: number; cached: number; output: number; cost: number | null }; /** titres des pièces lues */ parts?: string[]; /** montants retrouvés dans les données, et ceux sans origine */ check?: { ok: number; odd: string[] }; /** IA qui a répondu, et pourquoi la principale ne l'a pas fait */ by?: string; relay?: string; /** extraits du dossier, avec leur page */ found?: { title: string; page: string }[] }
export type Chat = { /** projet choisi dans la page Chat */ about?: string; /** gardée en haut de la liste */ pin?: boolean; id: string; agentId: string; title: string; turns: Turn[]; updatedAt: string; createdAt: string }
/** id = mois-agent */
type Usage = { id: string; month: string; agentId: string; calls: number; input: number; cached: number; output: number; cost: number }
export type Draft = { from?: string; to?: string; cc?: string; subject?: string; text?: string; files?: MailFile[]; reply?: string; refs?: string; projectId?: string; /** suivi relancé par ce message */ follow?: string; /** facture relancée par ce message */ bill?: string }
export type Attach = { title: string; text: string; ask?: string }
/** Dépôt GitHub gardé dans la bibliothèque */
export type Saved = { id: string; url: string; repo: string; path?: string; kind: 'skill' | 'projet' | 'outil'; title: string; desc?: string; stars?: number; lang?: string; pushedAt?: string; tags?: string[]; note?: string; state: 'atester' | 'utilise' | 'ecarte'; projectId?: string; skillId?: string; checkedAt?: string; createdAt: string }
export type SharedType = 'texte' | 'email' | 'tel' | 'lien' | 'bandeau'
/** Élément commun à diffuser ; projects absent = tous les projets */
export type Shared = { id: string; key: string; label: string; type: SharedType; value: string; url?: string; from?: string; to?: string; projects?: string[]; createdAt: string }

export type Data = { follows: Follow[]; library: Saved[]; ai: AiServer[]; agents: Agent[]; memories: Memory[]; skills: Skill[]; chats: Chat[]; usage: Usage[]; shared: Shared[]; projects: Project[]; tasks: Task[]; deadlines: Deadline[]; money: Money[]; docs: Doc[]; contacts: Contact[]; companies: Company[]; mailboxes: Mailbox[]; items: Item[]; notes: Note[]; journal: Log[]; secrets: Secret[]; meta: Meta[]; sync: Sync[]; checks: Check[]; comments: Comment[]; trash: Trash[] }
/** Éléments supprimés, gardés 30 jours */
export type Trash = { id: string; name: string; at: string; rows: { c: Coll; item: any }[] }
/** Message sous une tâche. by et byId sont posés par la base dans la version multi-utilisateurs */
type Comment = { id: string; projectId?: string; on: string; text: string; by?: string; byId?: string; createdAt: string }
export type Coll = keyof Data
export const COLLS: Coll[] = ['follows', 'library', 'ai', 'agents', 'memories', 'skills', 'chats', 'usage', 'shared', 'projects', 'tasks', 'deadlines', 'money', 'docs', 'contacts', 'companies', 'mailboxes', 'items', 'notes', 'journal', 'secrets', 'meta', 'sync', 'checks', 'comments', 'trash']

export interface Store {
  /** sure vaut false tant qu'une liste vide n'est pas confirmée par le serveur */
  subscribe<C extends Coll>(coll: C, next: (rows: Data[C], sure: boolean) => void, fail: (e: Error) => void): () => void
  save<C extends Coll>(coll: C, item: Data[C][number]): Promise<void>
  /** Modifie seulement les champs donnés ; undefined efface le champ */
  patch<C extends Coll>(coll: C, id: string, part: Partial<Data[C][number]>): Promise<void>
  remove(items: [Coll, string][]): Promise<void>
  upload?(file: File): Promise<{ url: string; path: string }>
  /** Échoue si un coffre existe déjà, ou sans connexion */
  createVault(meta: Meta): Promise<void>
  /** Remplace la clé et tous les accès en une seule fois */
  rekey(meta: Meta, secrets: Secret[], was: string): Promise<void>
  /** Rend un contenu lisible par le site d'un projet ; null le retire */
  publish?(id: string, json: string | null): Promise<void>
  /** Accès temporaire à un service Google, avec les droits demandés */
  google?(scopes: string[]): Promise<string>
  /** Lecture de Drive : les noms seuls, ou aussi le contenu */
  driveToken?(content?: boolean): Promise<string>
  removeFile?(path: string): Promise<void>
  /** Contenu d'un fichier envoyé, pour l'aperçu ou une copie vers Drive */ readFile?(path: string): Promise<Blob>
  /** Changements faits hors ligne, pas encore envoyés ; lost dit pourquoi l'un d'eux a été refusé */
  pending?: { subscribe(f: (n: number, lost?: string) => void): () => void }
  /** Comptes et partages : absent quand YAK n'a qu'un utilisateur */ team?: Team
}

export const STATUS: Record<Status, string> = { actif: 'Actif', encours: 'En construction', idee: 'Idée', pause: 'En pause' }
export const REPEAT: Record<Repeat, string> = { none: 'Une seule fois', monthly: 'Tous les mois', quarterly: 'Tous les 3 mois', yearly: 'Tous les ans' }
export const TASK_REPEAT: Record<TaskRepeat, string> = { none: 'Une seule fois', daily: 'Tous les jours', weekly: 'Toutes les semaines', monthly: 'Tous les mois' }
export const COLORS = ['#6E4AE2', '#0B8A62', '#D92D63', '#0071E3', '#C4540A', '#5B7A10', '#0A7C92', '#A335B8']

export const PAGES: Record<Page, string> = { apercu: 'Vue d’ensemble', assistant: 'Expert IA', taches: 'Tâches', calendrier: 'Calendrier', chantiers: 'Chantiers', produits: 'Produits', amazon: 'Amazon', feuille: 'Feuille de route', bugs: 'Bugs et journaux', ventes: 'Ventes', code: 'Code', infra: 'Technique', base: 'Base de données', argent: 'Argent', fichiers: 'Fichiers', site: 'Site web', societe: 'Société', contacts: 'Contacts', mail: 'Mail', acces: 'Accès et clés', notes: 'Notes', reseaux: 'Réseaux sociaux', importer: 'Importer', journal: 'Historique', devis: 'Devis et factures', materiel: 'Matériel' }
const BASE: Page[] = ['taches', 'calendrier', 'argent', 'fichiers', 'site', 'societe', 'contacts', 'mail', 'acces', 'notes']
const WEB: Page[] = ['code', 'bugs', 'infra', ...BASE]
export const KINDS: Record<Kind, { label: string; pages: Page[] }> = {
  boutique: { label: 'Boutique en ligne', pages: ['produits', 'ventes', ...WEB] },
  amazon: { label: 'Achat revente Amazon', pages: ['amazon', ...BASE] },
  app: { label: 'Application', pages: ['feuille', 'ventes', ...WEB] },
  site: { label: 'Site web', pages: WEB },
  btp: { label: 'Entreprise du bâtiment', pages: ['chantiers', 'devis', 'materiel', ...BASE] },
  autre: { label: 'Autre', pages: ['devis', ...BASE] },
}
export const ALWAYS: Page[] = ['apercu', 'assistant', 'base', 'reseaux', 'importer', 'journal']
/** Les pages d'un dossier, rangées par usage */
export const GROUPS: [string, Page[]][] = [['Vue d’ensemble', ['apercu']], ['Travail', ['taches', 'calendrier', 'chantiers', 'materiel', 'feuille', 'notes']], ['Fichiers', ['fichiers']], ['Ventes et argent', ['devis', 'amazon', 'produits', 'ventes', 'argent']], ['Mail', ['mail']], ['Contacts', ['contacts']], ['Site et code', ['site', 'code', 'bugs', 'base', 'infra']], ['Réseaux', ['reseaux']], ['Administratif', ['societe', 'acces', 'importer', 'journal']], ['Expert IA', ['assistant']]]
export const pagesOf = (p: Project): Page[] => {
  const on = p.pages ?? KINDS[p.kind ?? 'site'].pages
  return ['apercu', 'assistant', ...(Object.keys(PAGES) as Page[]).filter(x => !ALWAYS.includes(x) && (on.includes(x) || x === 'bugs' && on.includes('code'))), 'base', 'reseaux', 'importer', 'journal']
}
export const STATES: Record<ItemType, Record<string, string>> = {
  bug: { ouvert: 'Ouvert', encours: 'En cours', verif: 'À vérifier', corrige: 'Corrigé' },
  offre: { etude: 'À l’étude', vente: 'En vente', pause: 'En pause', arret: 'Arrêté' }, achat: { commande: 'Commandé', route: 'En transit', recu: 'Reçu', envoi: 'Envoyé à Amazon', clos: 'Disponible' },
  chantier: { etude: 'À l’étude', encours: 'En cours', reception: 'Réception', clos: 'Terminé' },
  produit: { prepa: 'En préparation', vente: 'En vente', arret: 'Arrêté' },
  fonction: { idee: 'Idée', prevu: 'Prévu', encours: 'En cours', livre: 'Livré' },
  env: { ligne: 'En service', travaux: 'En travaux', arret: 'Arrêté' }, base: { ligne: 'En service', test: 'Test', arret: 'Arrêtée' }, service: { ligne: 'Actif', essai: 'À l’essai', arret: 'Arrêté' }, commande: { ok: 'Prête' },
  reseau: { actif: 'Actif', creer: 'À créer', pause: 'En pause' }, post: { idee: 'Idée', prepa: 'En préparation', pret: 'Prête', publie: 'Publiée' },
  regle: { actif: 'Active', pause: 'En pause' }, avis: { attente: 'À valider', accepte: 'Accepté', refuse: 'Refusé', fait: 'Fait seul' }, procedure: { actif: 'Prête' }, objectif: { actif: 'En cours', atteint: 'Atteint', arret: 'Arrêté' }, revue: { faite: 'Faite' }, retour: { ouvert: 'À traiter', repondu: 'Répondu', clos: 'Classé' },
  flux: { actif: 'Active', pause: 'En pause' }, evenement: { nouveau: 'Nouveau', garde: 'Gardé', ignore: 'Écarté', annule: 'Annulé' },
  rdv: { prevu: 'Prévu', fait: 'Passé', annule: 'Annulé' }, piece: { brouillon: 'Brouillon', envoye: 'Envoyé', accepte: 'Accepté', refuse: 'Refusé' }, materiel: { service: 'En service', sorti: 'Prêté ou sorti', panne: 'En panne', arret: 'Vendu ou jeté' },
}
export const ENVS: Record<string, string> = { prod: 'Production', preprod: 'Préproduction', dev: 'Développement' }
export const ITEM_PAGE: Record<ItemType, Page> = { bug: 'bugs', offre: 'amazon', achat: 'amazon', chantier: 'chantiers', produit: 'produits', fonction: 'feuille', env: 'infra', base: 'infra', service: 'infra', commande: 'code', reseau: 'reseaux', post: 'reseaux', rdv: 'calendrier', piece: 'devis', materiel: 'materiel', flux: 'calendrier', evenement: 'calendrier', regle: 'apercu', avis: 'apercu', procedure: 'taches', objectif: 'apercu', revue: 'apercu', retour: 'contacts' }

/** Points à contrôler sur un site. Aide-mémoire, pas un avis juridique. */
const AUDIT: { group: string; kinds?: Kind[]; items: [string, string][] }[] = [
  { group: 'Légal', items: [['mentions', 'Mentions légales en ligne'], ['confidentialite', 'Politique de confidentialité en ligne'], ['cookies', 'Choix des cookies proposé si le site en utilise']] },
  { group: 'Référencement', items: [['titres', 'Un titre et une description sur chaque page'], ['searchconsole', 'Search Console reliée'], ['sitemap', 'Plan du site envoyé à Google'], ['partage', 'Image de partage pour les réseaux sociaux']] },
  { group: 'Technique', items: [['https', 'Site en https partout'], ['mobile', 'Testé sur téléphone'], ['sauvegarde', 'Sauvegarde automatique'], ['mesure', 'Mesure d’audience installée'], ['formulaire', 'Formulaires testés']] },
  { group: 'Vente', kinds: ['boutique'], items: [['cgv', 'Conditions générales de vente en ligne'], ['retour', 'Livraison et retours expliqués'], ['paiement', 'Achat test réussi de bout en bout'], ['mailcommande', 'E-mail de commande reçu']] },
]
export const auditFor = (p: Project) => AUDIT.filter(g => !g.kinds || g.kinds.includes(p.kind ?? 'site'))
/** Réseau : nom, début de l'adresse d'un profil, page de connexion */
export const NETS: Record<string, [string, string, string]> = {
  instagram: ['Instagram', 'https://www.instagram.com/', 'https://www.instagram.com/accounts/login/'], facebook: ['Facebook', 'https://www.facebook.com/', 'https://www.facebook.com/login'], tiktok: ['TikTok', 'https://www.tiktok.com/@', 'https://www.tiktok.com/login'],
  linkedin: ['LinkedIn', 'https://www.linkedin.com/company/', 'https://www.linkedin.com/login'], youtube: ['YouTube', 'https://www.youtube.com/@', 'https://studio.youtube.com/'], pinterest: ['Pinterest', 'https://www.pinterest.com/', 'https://www.pinterest.com/login/'],
  x: ['X', 'https://x.com/', 'https://x.com/login'], threads: ['Threads', 'https://www.threads.com/@', 'https://www.threads.com/login'], snapchat: ['Snapchat', 'https://www.snapchat.com/add/', 'https://accounts.snapchat.com/'],
  google: ['Fiche Google', 'https://business.google.com/', 'https://business.google.com/'], whatsapp: ['WhatsApp Business', 'https://wa.me/', 'https://business.facebook.com/'],
}
export const profileUrl = (s: { net?: string; handle?: string }) => { const h = s.handle?.trim().replace(/^[@+]/, '').replace(s.net === 'whatsapp' ? /\s/g : /$^/, ''); return s.net && s.net !== 'google' && NETS[s.net] && h && /^[\w.-]+$/.test(h) ? NETS[s.net][1] + h : undefined }

/** Premières tâches proposées à la création d'un projet */
export const START: Record<Kind, string[]> = {
  boutique: ['Relier Stripe et faire un achat test', 'Publier les conditions générales de vente', 'Ajouter les produits et leurs stocks', 'Contrôler la page Site web'],
  amazon: ['Importer le rapport d’activité Seller Central', 'Compléter les prix d’achat et les frais FBA', 'Noter les commandes fournisseurs en cours', 'Vérifier les délais de chaque fournisseur'],
  app: ['Relier le dépôt GitHub', 'Décrire la base de données et sa sauvegarde', 'Écrire la feuille de route', 'Contrôler la page Site web'],
  site: ['Publier les mentions légales', 'Relier la Search Console', 'Contrôler la page Site web'],
  btp: ['Relier la société et son Kbis', 'Ajouter les chantiers en cours', 'Noter les échéances d’assurance et d’attestations'],
  autre: ['Décrire le projet', 'Ajouter les contacts utiles'],
}
