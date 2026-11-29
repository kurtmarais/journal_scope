-- Journal Scope: warning lists for the phone, loaded by the desktop app with the other lists.
--   kind 'discontinued' : titles Scopus stopped covering, with the reason (Elsevier's Scopus source list)
--   kind 'hijacked'     : fake copies of real journals (Retraction Watch Hijacked Journal Checker)
-- Run in the journal_scope Supabase project, after 20261108090000_sjr_list.sql. Safe to run again.

create table if not exists public.ref_flags (
    user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
    key         text not null,
    kind        text not null check (kind in ('discontinued', 'hijacked')),
    title       text not null default '',
    title_norm  text not null default '',
    issns       text[] not null default '{}',
    data        jsonb not null default '{}',
    batch       text not null default '',
    primary key (user_id, key)
);

create index if not exists ref_flags_issns on public.ref_flags using gin (issns);
create index if not exists ref_flags_title on public.ref_flags (user_id, title_norm);

alter table public.ref_flags enable row level security;
drop policy if exists "own ref_flags" on public.ref_flags;
create policy "own ref_flags" on public.ref_flags for all to authenticated
    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.ref_flags from anon;
grant select, insert, update, delete on public.ref_flags to authenticated;
