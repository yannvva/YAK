-- YAK sur Supabase : comptes, rôles, fichiers privés, partage de dossiers.
--
-- 1. Remplace ADRESSE_SUPERADMIN par ton adresse e-mail, trois lignes plus bas.
-- 2. Supabase > SQL Editor > New query : colle tout ce fichier, puis « Run ». Le tableau affiché à la fin doit dire « OK ».
-- 3. Supabase > Authentication > Users > Add user > Create new user : ton adresse, ton mot de passe, « Auto Confirm User » coché.
--    C'est ton identifiant et ton mot de passe pour YAK. N'écris jamais de mot de passe dans ce fichier.
-- Les autres comptes se créent de la même façon, puis tu les actives dans YAK, page Équipe. Ou ajoute-les à la fin de ce fichier.
-- Peut être relancé sans danger : rien n'est effacé.

select set_config('yak.superadmin', 'ADRESSE_SUPERADMIN', false);

do $$ begin if current_setting('yak.superadmin') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Remplace ADRESSE_SUPERADMIN par ton adresse e-mail, en haut du fichier, puis relance.'; end if; end $$;
create schema if not exists prive;
create table if not exists prive.reglages (cle text primary key, valeur text not null);
insert into prive.reglages values ('superadmin', lower(current_setting('yak.superadmin'))) on conflict (cle) do update set valeur = excluded.valeur;
insert into prive.reglages values ('inscription', 'invitation') on conflict (cle) do nothing;
revoke all on schema prive from public, anon, authenticated;
grant usage on schema prive to authenticated;
revoke all on all tables in schema prive from public, anon, authenticated;

-- ---------- Tables ----------
create table if not exists public.profils (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique check (email = lower(email)),
  nom text not null default '' check (char_length(nom) <= 80),
  role text not null default 'utilisateur' check (role in ('superadmin', 'utilisateur', 'invite')),
  actif boolean not null default false,
  modules text[], max_projets int check (max_projets is null or max_projets between 0 and 1000),
  cree timestamptz not null default now(), vu timestamptz
);
create table if not exists public.invitations (
  email text primary key check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  nom text not null default '' check (char_length(nom) <= 80), role text not null default 'utilisateur' check (role in ('utilisateur', 'invite')),
  modules text[], max_projets int check (max_projets is null or max_projets between 0 and 1000), cree timestamptz not null default now()
);
-- Une fiche = une tâche, une facture, un projet… Le contenu est dans data, comme dans l'application.
create table if not exists public.fiches (
  proprio uuid not null references public.profils(id) on delete cascade,
  coll text not null check (coll in ('follows','library','ai','agents','memories','skills','chats','usage','shared','projects','tasks','deadlines','money','docs','contacts','companies','mailboxes','items','notes','journal','secrets','meta','sync','checks','comments','trash')),
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,120}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 900000),
  projet text generated always as (case when coll in ('projects', 'checks') then id else data->>'projectId' end) stored,
  auteur uuid, modifie_par uuid, modifie timestamptz not null default now(),
  primary key (proprio, coll, id)
);
alter table public.fiches drop constraint if exists fiches_coll_check;
alter table public.fiches add constraint fiches_coll_check check (coll in ('follows','library','ai','agents','memories','skills','chats','usage','shared','projects','tasks','deadlines','money','docs','contacts','companies','mailboxes','items','notes','journal','secrets','meta','sync','checks','comments','trash'));
create index if not exists fiches_projet on public.fiches (proprio, projet);
create table if not exists public.partages (
  id uuid primary key default gen_random_uuid(),
  proprio uuid not null references public.profils(id) on delete cascade,
  projet text not null, projet_nom text not null default '',
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  membre uuid references public.profils(id) on delete cascade,
  droit text not null default 'lecture' check (droit in ('lecture', 'modification')),
  rubriques text[] not null check (cardinality(rubriques) > 0 and rubriques <@ array['taches','notes','documents','contacts','argent','chantiers','produits','amazon','suivi','reseaux','site']),
  jusqu_au date, etat text not null default 'attente' check (etat in ('attente', 'accepte', 'refuse')),
  cree timestamptz not null default now(), repondu timestamptz,
  unique (proprio, projet, email)
);
create index if not exists partages_membre on public.partages (membre, proprio, projet) where etat = 'accepte';
create table if not exists public.journal_admin (id bigint generated always as identity primary key, qui uuid, quoi text not null, cible text, le timestamptz not null default now());
create table if not exists public.diffusion (id text not null check (id ~ '^[A-Za-z0-9_-]{1,120}$'), proprio uuid not null references public.profils(id) on delete cascade, json text not null check (char_length(json) < 20000), le timestamptz not null default now(), primary key (proprio, id));

-- ---------- Questions de droits ----------
-- « security definer » : ces fonctions lisent les droits sans passer par les règles, sinon elles tourneraient en rond.
create or replace function prive.actif(u uuid default auth.uid()) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.profils p join auth.users a on a.id = p.id where p.id = u and p.actif and a.email_confirmed_at is not null)
  -- Compte protégé par un code : sans le code de cette session, rien ne s'ouvre
  and (u is distinct from auth.uid() or coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2' or not exists (select 1 from auth.mfa_factors m where m.user_id = u and m.status = 'verified')) $$;
create or replace function prive.actif_simple(u uuid) returns boolean language sql stable security definer set search_path = '' as $$ select coalesce((select actif from public.profils where id = u), false) $$;
create or replace function prive.superadmin() returns boolean language sql stable security definer set search_path = '' as
$$ select prive.actif() and exists (select 1 from public.profils where id = auth.uid() and role = 'superadmin') $$;
-- Rubrique d'une fiche ; null = jamais partagée (coffre, agents, IA, mails, sociétés, synchronisations…)
create or replace function public.rubrique(c text, d jsonb) returns text language sql immutable set search_path = '' as $$
  select case c when 'tasks' then 'taches' when 'deadlines' then 'taches' when 'comments' then 'taches' when 'notes' then 'notes' when 'docs' then 'documents' when 'contacts' then 'contacts' when 'money' then 'argent' when 'checks' then 'site'
    when 'items' then case d->>'type' when 'chantier' then 'chantiers' when 'produit' then 'produits' when 'offre' then 'amazon' when 'achat' then 'amazon' when 'bug' then 'suivi' when 'fonction' then 'suivi' when 'reseau' then 'reseaux' when 'post' then 'reseaux' when 'rdv' then 'taches' when 'piece' then 'argent' when 'materiel' then 'chantiers' end end $$;
create or replace function prive.partage(p uuid, pr text, c text, d jsonb, ecrire boolean) returns boolean language sql stable security definer set search_path = '' as $$
  select pr is not null and public.rubrique(c, d) is not null and prive.actif() and prive.actif(p) and exists (
    select 1 from public.partages s where s.membre = auth.uid() and s.proprio = p and s.projet = pr and s.etat = 'accepte'
      and (s.jusqu_au is null or s.jusqu_au >= (now() at time zone 'Europe/Paris')::date) and public.rubrique(c, d) = any(s.rubriques) and (not ecrire or s.droit = 'modification')) $$;
-- Les mêmes droits, calculés une seule fois par lecture : « propriétaire/rubrique/projet »
create or replace function prive.cles() returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(s.proprio || '/' || r || '/' || s.projet), '{}') from public.partages s, unnest(s.rubriques) r
  where s.membre = auth.uid() and s.etat = 'accepte' and prive.actif() and prive.actif(s.proprio) and (s.jusqu_au is null or s.jusqu_au >= (now() at time zone 'Europe/Paris')::date) $$;
create or replace function prive.donneurs() returns uuid[] language sql stable security definer set search_path = '' as $$ select coalesce(array_agg(distinct proprio), '{}') from public.partages where membre = auth.uid() and etat = 'accepte' $$;
-- Créer un projet : pas pour un invité, et dans la limite fixée par le superadmin
create or replace function prive.peut_creer(c text, i text) returns boolean language sql stable security definer set search_path = '' as $$
  select c <> 'projects' or exists (select 1 from public.fiches where proprio = auth.uid() and coll = 'projects' and id = i)
    or exists (select 1 from public.profils p where p.id = auth.uid() and p.role <> 'invite' and (p.max_projets is null or p.max_projets > (select count(*) from public.fiches f where f.proprio = p.id and f.coll = 'projects'))) $$;

-- ---------- Règles ----------
alter table public.profils enable row level security;
alter table public.invitations enable row level security;
alter table public.fiches enable row level security;
alter table public.partages enable row level security;
alter table public.journal_admin enable row level security;
alter table public.diffusion enable row level security;
do $$ declare r record; begin for r in select policyname, tablename from pg_policies where schemaname = 'public' and tablename in ('profils','invitations','fiches','partages','journal_admin','diffusion') loop execute format('drop policy %I on public.%I', r.policyname, r.tablename); end loop; end $$;

create policy "mon profil" on public.profils for select to authenticated using (id = (select auth.uid()) or (select prive.superadmin()));
create policy "superadmin lit les invitations" on public.invitations for select to authenticated using ((select prive.superadmin()));
create policy "superadmin lit son journal" on public.journal_admin for select to authenticated using ((select prive.superadmin()));

create policy "lire" on public.fiches for select to authenticated using ((proprio = (select auth.uid()) and (select prive.actif()))
  or (proprio = any ((select prive.donneurs())::uuid[]) and (proprio || '/' || public.rubrique(coll, data) || '/' || projet) = any ((select prive.cles())::text[])));
create policy "ajouter" on public.fiches for insert to authenticated with check ((proprio = (select auth.uid()) and (select prive.actif()) and prive.peut_creer(coll, id)) or (coll <> 'checks' and prive.partage(proprio, projet, coll, data, true)));
create policy "modifier" on public.fiches for update to authenticated using ((proprio = (select auth.uid()) and (select prive.actif())) or (coll <> 'checks' and prive.partage(proprio, projet, coll, data, true)))
  with check ((proprio = (select auth.uid()) and (select prive.actif())) or (coll <> 'checks' and prive.partage(proprio, projet, coll, data, true)));
-- Un membre n'efface que ce qu'il a lui-même créé
create policy "supprimer" on public.fiches for delete to authenticated using ((proprio = (select auth.uid()) and (select prive.actif())) or (auteur = (select auth.uid()) and coll <> 'checks' and prive.partage(proprio, projet, coll, data, true)));

create policy "voir mes partages" on public.partages for select to authenticated using ((select prive.actif()) and (proprio = (select auth.uid()) or membre = (select auth.uid())));
create policy "partager mes projets" on public.partages for insert to authenticated with check (proprio = (select auth.uid()) and (select prive.actif()) and exists (select 1 from public.fiches f where f.proprio = (select auth.uid()) and f.coll = 'projects' and f.id = partages.projet));
create policy "régler mes partages" on public.partages for update to authenticated using (proprio = (select auth.uid()) and (select prive.actif())) with check (proprio = (select auth.uid()));
create policy "retirer un partage" on public.partages for delete to authenticated using ((select prive.actif()) and (proprio = (select auth.uid()) or membre = (select auth.uid())));
create policy "contenu public" on public.diffusion for select to anon, authenticated using (prive.actif_simple(proprio));
create policy "diffuser" on public.diffusion for all to authenticated using (proprio = (select auth.uid()) and (select prive.actif())) with check (proprio = (select auth.uid()) and (select prive.actif()));

revoke all on public.profils, public.invitations, public.fiches, public.partages, public.journal_admin, public.diffusion from anon, authenticated;
grant select on public.profils, public.invitations, public.journal_admin to authenticated;
grant select, delete on public.fiches to authenticated;
grant insert (proprio, coll, id, data), update (data) on public.fiches to authenticated;
grant select (id, proprio, projet, projet_nom, email, droit, rubriques, jusqu_au, etat, cree, repondu), delete on public.partages to authenticated;
grant insert (proprio, projet, email, droit, rubriques, jusqu_au), update (droit, rubriques, jusqu_au) on public.partages to authenticated;
grant select on public.diffusion to anon, authenticated;
grant insert, update, delete on public.diffusion to authenticated;
-- La fonction de surveillance lit les projets et écrit les relevés
grant select on public.profils to service_role;
grant select, insert, update on public.fiches to service_role;

-- ---------- Déclencheurs ----------
create or replace function prive.signer() returns trigger language plpgsql security definer set search_path = '' as $$
declare k text; v text; begin
  if tg_op = 'INSERT' then new.auteur := auth.uid(); else new.auteur := old.auteur; new.proprio := old.proprio; new.coll := old.coll; new.id := old.id; end if;
  -- Un message porte le vrai nom de son auteur, et lui seul le modifie
  if new.coll = 'comments' then
    if tg_op = 'UPDATE' and auth.uid() is distinct from old.auteur and (new.data->>'text' is distinct from old.data->>'text' or new.data->>'on' is distinct from old.data->>'on') then raise exception 'Seul l’auteur modifie son message' using errcode = '42501'; end if;
    if tg_op = 'UPDATE' then new.data := new.data || jsonb_build_object('by', old.data->'by', 'byId', old.data->'byId');
    -- Le propriétaire peut remettre une sauvegarde, avec les noms d'origine
    elsif auth.uid() is distinct from new.proprio or not (new.data ? 'by') then new.data := new.data || jsonb_build_object('byId', auth.uid(), 'by', coalesce((select coalesce(nullif(nom, ''), email) from public.profils where id = auth.uid()), '')); end if;
  end if;
  -- Écriture d'un membre : dates lisibles, champs de base gardés, fichier à lui
  if auth.uid() is not null and auth.uid() <> new.proprio then
    for k, v in select key, value #>> '{}' from jsonb_each(new.data) where key in ('date','due','end','start','anchor','createdAt','updatedAt','expires','last','doneAt','issued') and jsonb_typeof(value) <> 'null' loop
      begin if left(v, 10) !~ '^\d{4}-\d{2}-\d{2}$' or left(v, 10)::date not between date '1970-01-01' and date '2200-01-01' then raise exception 'x'; end if; exception when others then raise exception 'Date illisible' using errcode = '22007'; end; end loop;
    if new.data ? 'repeat' and new.data->>'repeat' not in ('none','daily','weekly','monthly','quarterly','yearly') or new.data ? 'amount' and jsonb_typeof(new.data->'amount') <> 'number' then raise exception 'Valeur refusée' using errcode = '22007'; end if;
    foreach k in array case new.coll when 'tasks' then array['title','createdAt'] when 'deadlines' then array['title','date','createdAt'] when 'money' then array['label','date','amount','kind','createdAt'] when 'contacts' then array['name','createdAt'] when 'docs' then array['title','url','createdAt'] when 'items' then array['title','type','state','createdAt'] when 'notes' then array['updatedAt'] when 'comments' then array['on','text','createdAt'] else '{}'::text[] end loop
      if not new.data ? k then raise exception 'Il manque une information : %', k using errcode = '22007'; end if; end loop;
  end if;
  if new.data ? 'path' and auth.uid() is not null and (tg_op = 'INSERT' or new.data->>'path' is distinct from old.data->>'path') and split_part(new.data->>'path', '/', 1) <> auth.uid()::text then
    if auth.uid() <> new.proprio then raise exception 'Fichier refusé' using errcode = '42501'; end if; new.data := new.data - 'path'; end if;
  new.modifie_par := auth.uid(); new.modifie := now(); return new;
end $$;
drop trigger if exists signer on public.fiches;
create trigger signer before insert or update on public.fiches for each row execute function prive.signer();

-- La limite de projets tient aussi pour un ajout de plusieurs projets d'un coup
create or replace function prive.limite_projets() returns trigger language plpgsql security definer set search_path = '' as $$ begin
  if exists (select 1 from public.profils p where p.id in (select proprio from nouveaux where coll = 'projects') and p.max_projets < (select count(*) from public.fiches f where f.proprio = p.id and f.coll = 'projects')) then raise exception 'Nombre de projets atteint' using errcode = '42501'; end if; return null; end $$;
drop trigger if exists limite on public.fiches;
create trigger limite after insert on public.fiches referencing new table as nouveaux for each statement execute function prive.limite_projets();

create or replace function prive.preparer_partage() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.email := lower(trim(new.email));
  if new.email = (select email from public.profils where id = new.proprio) then raise exception 'Tu ne peux pas partager un dossier avec toi-même'; end if;
  if (select count(*) from public.partages where proprio = new.proprio) >= 500 then raise exception 'Trop de partages'; end if;
  new.membre := (select id from public.profils where email = new.email and actif); new.etat := 'attente';
  new.projet_nom := coalesce((select left(data->>'name', 120) from public.fiches where proprio = new.proprio and coll = 'projects' and id = new.projet), ''); return new;
end $$;
drop trigger if exists preparer on public.partages;
create trigger preparer before insert on public.partages for each row execute function prive.preparer_partage();
-- Supprimer un projet retire ses partages
create or replace function prive.fin_projet() returns trigger language plpgsql security definer set search_path = '' as $$ begin if old.coll = 'projects' then delete from public.partages where proprio = old.proprio and projet = old.id; end if; return old; end $$;
drop trigger if exists fin_projet on public.fiches;
create trigger fin_projet after delete on public.fiches for each row execute function prive.fin_projet();

-- Rattache un compte : superadmin, invité par lui, ou simplement en attente
create or replace function prive.accueillir(u uuid, mail text, nom text) returns void language plpgsql security definer set search_path = '' as $$
declare inv public.invitations; boss boolean := lower(mail) = (select valeur from prive.reglages where cle = 'superadmin'); libre boolean := (select valeur from prive.reglages where cle = 'inscription') = 'ouverte';
begin
  select * into inv from public.invitations where email = lower(mail);
  insert into public.profils (id, email, nom, role, actif, modules, max_projets)
    values (u, lower(mail), left(coalesce(nullif(inv.nom, ''), nom, ''), 80), case when boss then 'superadmin' else coalesce(inv.role, case when exists (select 1 from public.partages where email = lower(mail)) and not libre then 'invite' else 'utilisateur' end) end,
      -- Un partage fait par le superadmin ouvre le compte ; celui d'un autre utilisateur attend sa validation
      boss or inv.email is not null or libre or exists (select 1 from public.partages s join public.profils o on o.id = s.proprio where s.email = lower(mail) and o.role = 'superadmin' and s.etat <> 'refuse' and (s.jusqu_au is null or s.jusqu_au >= current_date)), inv.modules, inv.max_projets)
    on conflict (id) do update set role = case when boss then 'superadmin' else public.profils.role end, actif = public.profils.actif or boss;
  update public.partages set membre = u where email = lower(mail) and membre is null and prive.actif_simple(u);
  delete from public.invitations where email = lower(mail);
end $$;
-- Un compte n'est accueilli qu'une fois son adresse confirmée
create or replace function prive.nouveau_compte() returns trigger language plpgsql security definer set search_path = '' as $$
begin if new.email is not null and new.email_confirmed_at is not null and (tg_op = 'INSERT' or old.email_confirmed_at is null) then perform prive.accueillir(new.id, new.email, new.raw_user_meta_data->>'full_name'); end if; return new; end $$;
drop trigger if exists yak_nouveau on auth.users;
create trigger yak_nouveau after insert or update of email_confirmed_at on auth.users for each row execute function prive.nouveau_compte();
-- Changement d'adresse : le profil suit, et les partages en attente pour l'ancienne adresse ne suivent pas
create or replace function prive.adresse_changee() returns trigger language plpgsql security definer set search_path = '' as $$ begin
  if new.email is distinct from old.email and new.email is not null then
    update public.profils set email = lower(new.email) where id = new.id;
    update public.partages set membre = null where membre = new.id and etat = 'attente' and email <> lower(new.email);
    update public.partages set membre = new.id where email = lower(new.email) and membre is null and prive.actif_simple(new.id);
  end if; return new; end $$;
drop trigger if exists yak_adresse on auth.users;
create trigger yak_adresse after update of email on auth.users for each row execute function prive.adresse_changee();
select prive.accueillir(id, email, raw_user_meta_data->>'full_name') from auth.users where email is not null and email_confirmed_at is not null;

-- ---------- Actions appelées par l'application ----------
create or replace function public.bonjour() returns public.profils language plpgsql security definer set search_path = '' as $$
declare p public.profils; begin update public.profils set vu = now() where id = auth.uid() returning * into p; p.actif := coalesce(p.actif and prive.actif(), false); return p; end $$;
create or replace function public.mon_nom(n text) returns void language sql security definer set search_path = '' as $$ update public.profils set nom = left(trim(n), 80) where id = auth.uid() $$;
-- Modifie seulement les champs donnés. Les règles s'appliquent : la fonction agit avec les droits de l'appelant.
create or replace function public.modifier_fiche(p uuid, c text, i text, ajout jsonb, retrait text[]) returns void language plpgsql security invoker set search_path = '' as $$
begin update public.fiches set data = (data || ajout) - retrait where proprio = p and coll = c and id = i; if not found then raise exception 'Fiche introuvable ou lecture seule' using errcode = '42501'; end if; end $$;
create or replace function public.changer_coffre(m jsonb, secrets jsonb, avant text) returns void language plpgsql security invoker set search_path = '' as $$
declare s jsonb; begin
  update public.fiches set data = m where proprio = auth.uid() and coll = 'meta' and id = 'vault' and data->>'ct' = avant;
  if not found then raise exception 'Le coffre a été changé sur un autre appareil. Recharge la page.'; end if;
  -- Liste vide : seul le mot de passe change. Sinon il faut tous les accès, aucun ne doit rester sous l'ancienne clé
  if jsonb_array_length(secrets) > 0 and jsonb_array_length(secrets) <> (select count(*) from public.fiches where proprio = auth.uid() and coll = 'secrets') then raise exception 'Un accès a été ajouté sur un autre appareil. Recharge la page.'; end if;
  for s in select * from jsonb_array_elements(secrets) loop update public.fiches set data = s where proprio = auth.uid() and coll = 'secrets' and id = s->>'id'; if not found then raise exception 'Un accès a changé sur un autre appareil. Recharge la page.'; end if; end loop; end $$;
create or replace function public.repondre_partage(p uuid, oui boolean) returns void language plpgsql security definer set search_path = '' as $$
begin if oui and exists (select 1 from public.partages s where s.id = p and (exists (select 1 from public.fiches f where f.proprio = auth.uid() and f.coll = 'projects' and f.id = s.projet) or exists (select 1 from public.partages t where t.membre = auth.uid() and t.etat = 'accepte' and t.projet = s.projet and t.id <> p))) then raise exception 'Tu as déjà un dossier avec le même identifiant'; end if;
  update public.partages set etat = case when oui then 'accepte' else 'refuse' end, repondu = now() where id = p and membre = auth.uid() and prive.actif(); if not found then raise exception 'Partage introuvable'; end if; end $$;
-- Projets partagés avec moi : une fiche allégée. Le mémo, les objectifs, les comptes et les liens d'administration restent chez le propriétaire.
create or replace function public.dossiers_recus() returns table (partage uuid, proprio uuid, proprio_nom text, proprio_email text, droit text, rubriques text[], jusqu_au date, projet jsonb) language sql stable security definer set search_path = '' as $$
  select s.id, s.proprio, o.nom, o.email, s.droit, s.rubriques, s.jusqu_au,
    jsonb_strip_nulls(jsonb_build_object('id', f.id, 'name', f.data->'name', 'color', f.data->'color', 'kind', f.data->'kind', 'status', f.data->'status', 'url', f.data->'url', 'description', f.data->'description', 'logo', f.data->'logo', 'watch', case when 'site' = any(s.rubriques) then f.data->'watch' end, 'createdAt', f.data->'createdAt'))
  from public.partages s join public.profils o on o.id = s.proprio join public.fiches f on f.proprio = s.proprio and f.coll = 'projects' and f.id = s.projet
  where s.membre = auth.uid() and s.etat = 'accepte' and (s.jusqu_au is null or s.jusqu_au >= (now() at time zone 'Europe/Paris')::date) and prive.actif() and prive.actif(s.proprio) $$;
create or replace function public.mes_partages() returns table (id uuid, proprio uuid, proprio_nom text, proprio_email text, projet text, projet_nom text, email text, membre uuid, membre_nom text, droit text, rubriques text[], jusqu_au date, etat text, cree timestamptz) language sql stable security definer set search_path = '' as $$
  select s.id, s.proprio, o.nom, o.email, s.projet, s.projet_nom, s.email, case when s.etat = 'accepte' or s.membre = auth.uid() then s.membre end, case when s.etat = 'accepte' or s.membre = auth.uid() then m.nom end, s.droit, s.rubriques, s.jusqu_au, s.etat, s.cree from public.partages s join public.profils o on o.id = s.proprio left join public.profils m on m.id = s.membre
  where prive.actif() and (s.proprio = auth.uid() or s.membre = auth.uid()) order by s.cree desc $$;

-- Ce que les autres ont ajouté ou changé en dernier dans un de mes dossiers
create or replace function public.activite(pr text) returns table (nom text, coll text, titre text, le timestamptz) language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(p.nom, ''), p.email, 'Compte supprimé'), f.coll, left(coalesce(f.data->>'title', f.data->>'label', f.data->>'name', f.data->>'text', ''), 120), f.modifie from public.fiches f left join public.profils p on p.id = f.modifie_par
  where prive.actif() and f.proprio = auth.uid() and f.projet = pr and f.modifie_par is not null and f.modifie_par <> auth.uid() order by f.modifie desc limit 30 $$;

-- ---------- Superadmin ----------
-- Il gère les comptes et voit des nombres. Il ne lit jamais le contenu des dossiers des autres.
create or replace function prive.exiger_superadmin() returns void language plpgsql stable security definer set search_path = '' as $$ begin if not prive.superadmin() then raise exception 'Réservé au superadmin' using errcode = '42501'; end if; end $$;
create or replace function prive.noter(q text, c text) returns void language sql security definer set search_path = '' as $$ insert into public.journal_admin (qui, quoi, cible) values (auth.uid(), q, c) $$;
create or replace function public.admin_utilisateurs() returns table (id uuid, email text, nom text, role text, actif boolean, modules text[], max_projets int, cree timestamptz, vu timestamptz, projets bigint, fiches bigint, partages bigint, invite boolean) language plpgsql stable security definer set search_path = '' as $$
begin perform prive.exiger_superadmin(); return query
  select p.id, p.email, p.nom, p.role, p.actif, p.modules, p.max_projets, p.cree, p.vu, (select count(*) from public.fiches f where f.proprio = p.id and f.coll = 'projects'), (select count(*) from public.fiches f where f.proprio = p.id), (select count(*) from public.partages s where s.proprio = p.id or s.membre = p.id), false from public.profils p
  union all select null::uuid, i.email, i.nom, i.role, false, i.modules, i.max_projets, i.cree, null::timestamptz, 0::bigint, 0::bigint, (select count(*) from public.partages s where s.email = i.email), true from public.invitations i; end $$;
create or replace function public.admin_inviter(mail text, n text, r text, m text[], maxi int) returns void language plpgsql security definer set search_path = '' as $$
begin perform prive.exiger_superadmin(); mail := lower(trim(mail)); if exists (select 1 from public.profils where email = mail) then raise exception 'Cette personne a déjà un compte'; end if;
  insert into public.invitations (email, nom, role, modules, max_projets) values (mail, left(coalesce(n, ''), 80), r, m, maxi) on conflict (email) do update set nom = excluded.nom, role = excluded.role, modules = excluded.modules, max_projets = excluded.max_projets;
  perform prive.noter('Invitation (' || r || ')', mail); end $$;
create or replace function public.admin_annuler_invitation(mail text) returns void language plpgsql security definer set search_path = '' as $$ begin perform prive.exiger_superadmin(); delete from public.invitations where email = lower(mail); perform prive.noter('Invitation annulée', lower(mail)); end $$;
create or replace function public.admin_modifier(u uuid, n text, r text, a boolean, m text[], maxi int) returns void language plpgsql security definer set search_path = '' as $$
declare v public.profils; begin perform pg_advisory_xact_lock(7301); perform prive.exiger_superadmin(); select * into v from public.profils where id = u for update; if not found then raise exception 'Compte introuvable'; end if;
  if v.role = 'superadmin' and (r <> 'superadmin' or not a) and (select count(*) from public.profils where role = 'superadmin' and actif) <= 1 then raise exception 'Il faut toujours un superadmin actif'; end if;
  update public.profils set nom = left(coalesce(n, ''), 80), role = r, actif = a, modules = m, max_projets = maxi where id = u;
  if a then update public.partages set membre = u where email = v.email and membre is null; end if;
  perform prive.noter(case when v.actif and not a then 'Compte suspendu' when not v.actif and a then 'Compte activé' when v.role <> r then 'Rôle changé : ' || r else 'Réglages modifiés' end, v.email); end $$;
create or replace function public.admin_inscription(mode text default null) returns text language plpgsql security definer set search_path = '' as $$
begin perform prive.exiger_superadmin(); if mode is not null then if mode not in ('invitation', 'ouverte') then raise exception 'Réglage inconnu'; end if; update prive.reglages set valeur = mode where cle = 'inscription'; perform prive.noter('Inscriptions : ' || mode, null); end if; return (select valeur from prive.reglages where cle = 'inscription'); end $$;

revoke all on all functions in schema prive from public, anon;
grant usage on schema prive to anon;
grant execute on function prive.actif_simple(uuid) to anon, authenticated;
grant execute on function prive.cles(), prive.donneurs(), prive.actif(uuid), prive.superadmin(), prive.partage(uuid, text, text, jsonb, boolean), prive.peut_creer(text, text) to authenticated;
revoke all on function public.bonjour(), public.mon_nom(text), public.modifier_fiche(uuid, text, text, jsonb, text[]), public.changer_coffre(jsonb, jsonb, text), public.repondre_partage(uuid, boolean), public.dossiers_recus(), public.mes_partages(), public.activite(text), public.admin_utilisateurs(), public.admin_inviter(text, text, text, text[], int), public.admin_annuler_invitation(text), public.admin_modifier(uuid, text, text, boolean, text[], int), public.admin_inscription(text), public.rubrique(text, jsonb) from public, anon;
grant execute on function public.bonjour(), public.mon_nom(text), public.modifier_fiche(uuid, text, text, jsonb, text[]), public.changer_coffre(jsonb, jsonb, text), public.repondre_partage(uuid, boolean), public.dossiers_recus(), public.mes_partages(), public.activite(text), public.admin_utilisateurs(), public.admin_inviter(text, text, text, text[], int), public.admin_annuler_invitation(text), public.admin_modifier(uuid, text, text, boolean, text[], int), public.admin_inscription(text), public.rubrique(text, jsonb) to authenticated;

-- ---------- Fichiers et temps réel ----------
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit) values ('documents', 'documents', false, 20971520) on conflict (id) do nothing;
    execute 'drop policy if exists "yak mes fichiers" on storage.objects'; execute 'create policy "yak mes fichiers" on storage.objects for all to authenticated using (bucket_id = ''documents'' and (storage.foldername(name))[1] = (select auth.uid())::text and (select prive.actif())) with check (bucket_id = ''documents'' and (storage.foldername(name))[1] = (select auth.uid())::text and (select prive.actif()))';
    execute 'drop policy if exists "yak fichiers partagés" on storage.objects'; execute 'create policy "yak fichiers partagés" on storage.objects for select to authenticated using (bucket_id = ''documents'' and exists (select 1 from public.fiches f where f.coll = ''docs'' and f.data->>''path'' = name and (storage.foldername(name))[1] in (f.proprio::text, f.auteur::text, f.modifie_par::text)))';
    execute 'drop policy if exists "yak fichiers reçus à effacer" on storage.objects'; execute 'create policy "yak fichiers reçus à effacer" on storage.objects for delete to authenticated using (bucket_id = ''documents'' and exists (select 1 from public.fiches f where f.coll = ''docs'' and f.data->>''path'' = name and f.proprio = (select auth.uid()) and (storage.foldername(name))[1] = f.auteur::text))';
  end if;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'fiches') then alter publication supabase_realtime add table public.fiches; end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'partages') then alter publication supabase_realtime add table public.partages; end if;
  end if;
end $$;

-- ---------- Autres comptes, si tu veux les ouvrir d'avance ----------
-- Enlève les deux tirets et mets les vraies adresses. Rôles : utilisateur (ses propres projets) ou invite (seulement ce qu'on lui partage).
-- insert into public.invitations (email, nom, role) values ('prenom@exemple.fr', 'Prénom', 'utilisateur') on conflict (email) do nothing;

-- ---------- Vérification ----------
select case when (select count(*) from pg_tables where schemaname = 'public' and rowsecurity and tablename in ('profils', 'invitations', 'fiches', 'partages', 'journal_admin', 'diffusion')) = 6 then 'OK' else 'À revoir' end as base,
  case when to_regclass('storage.buckets') is null then 'Sans objet' when exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'yak mes fichiers') then 'OK' else 'À revoir' end as fichiers_prives,
  (select valeur from prive.reglages where cle = 'superadmin') as superadmin,
  case when exists (select 1 from public.profils where role = 'superadmin' and actif) then 'Compte prêt : connecte-toi à YAK' else 'Crée maintenant ton compte : Authentication > Users > Add user' end as etape_suivante;
