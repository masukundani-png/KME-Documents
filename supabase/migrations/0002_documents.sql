-- KME Documents: documents, versions, an audit trail and private file storage.
-- Confidential documents, approval rules and the history are enforced here, not just in the app.

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity,
  title text not null check (length(trim(title)) > 0),
  category text not null check (category in ('Contract', 'Policy', 'Invoice', 'HR', 'Report', 'Other')),
  owner_id uuid references public.profiles (id),
  tags text[] not null default '{}',
  status text not null default 'Draft' check (status in ('Draft', 'In review', 'Approved', 'Archived')),
  confidential boolean not null default false,
  review_by date,
  linked_to text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  number int not null,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  note text not null default '',
  body_text text,
  file_name text,
  storage_path text,
  size int not null default 0 check (size >= 0),
  unique (document_id, number),
  check (body_text is not null or storage_path is not null)
);

create table if not exists public.document_events (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  by_id uuid references public.profiles (id),
  at timestamptz not null default now(),
  action text not null
);
create index if not exists document_versions_doc_idx on public.document_versions (document_id);
create index if not exists document_events_doc_idx on public.document_events (document_id);

-- The history is written by the database, never by the app, so it cannot be edited or skipped.
create or replace function public.document_log(doc uuid, what text) returns void
language sql security definer set search_path = public as
$$ insert into public.document_events (document_id, by_id, action) values (doc, auth.uid(), what) $$;

create or replace function public.document_guard() returns trigger
language plpgsql as
$$
declare ok boolean; latest_by uuid;
begin
  if tg_op = 'INSERT' then
    if new.confidential and not public.is_owner() then raise exception 'Only the Owner can create a confidential document.'; end if;
    new.status := 'Draft';
    new.owner_id := auth.uid();
    new.created_at := now(); new.updated_at := now();
    return new;
  end if;

  new.number := old.number; new.owner_id := old.owner_id; new.created_at := old.created_at;
  new.updated_at := now();
  if new.confidential <> old.confidential and not public.is_owner() then
    raise exception 'Only the Owner can change whether a document is confidential.';
  end if;
  if old.status = 'Archived' and new.status = 'Archived' then raise exception 'Restore an archived document before editing it.'; end if;

  if new.status <> old.status then
    -- A new version sets this flag to withdraw an approval.
    if coalesce(current_setting('kme.withdraw_approval', true), '') = 'on' and old.status = 'Approved' and new.status = 'Draft' then
      return new;
    end if;
    ok := (old.status, new.status) in (('Draft','In review'), ('Draft','Archived'), ('In review','Approved'), ('In review','Draft'), ('Approved','Archived'), ('Archived','Draft'));
    if not ok then raise exception 'A % document cannot move to %.', lower(old.status), lower(new.status); end if;
    if new.status = 'Approved' then
      if not public.is_owner() then raise exception 'Only the Owner can approve a document.'; end if;
      select created_by into latest_by from public.document_versions where document_id = new.id order by number desc limit 1;
      if latest_by = auth.uid() then raise exception 'You wrote the latest version, so someone else must approve it.'; end if;
    end if;
  end if;
  return new;
end
$$;
drop trigger if exists document_guard on public.documents;
create trigger document_guard before insert or update on public.documents
  for each row execute function public.document_guard();

create or replace function public.document_audit() returns trigger
language plpgsql as
$$
begin
  if tg_op = 'INSERT' then
    perform public.document_log(new.id, 'Created');
  elsif new.status <> old.status then
    perform public.document_log(new.id, case when old.status = 'Archived' then 'Restored' else 'Moved to ' || lower(new.status) end);
  elsif (new.title, new.category, new.tags, new.confidential, new.review_by, new.linked_to) is distinct from
        (old.title, old.category, old.tags, old.confidential, old.review_by, old.linked_to) then
    perform public.document_log(new.id, 'Edited details');
  end if;
  return new;
end
$$;
drop trigger if exists document_audit on public.documents;
create trigger document_audit after insert or update on public.documents
  for each row execute function public.document_audit();

create or replace function public.document_version_guard() returns trigger
language plpgsql as
$$
declare st text;
begin
  select status into st from public.documents where id = new.document_id;
  if st is null then raise exception 'Document not found.'; end if;
  if st = 'Archived' then raise exception 'Restore an archived document before adding a version.'; end if;
  if st = 'In review' then raise exception 'This document is in review. Send it back to draft first.'; end if;
  new.number := coalesce((select max(number) from public.document_versions where document_id = new.document_id), 0) + 1;
  new.created_by := auth.uid();
  new.created_at := now();
  if st = 'Approved' then
    perform set_config('kme.withdraw_approval', 'on', true);
    update public.documents set status = 'Draft' where id = new.document_id;
    perform set_config('kme.withdraw_approval', 'off', true);
    perform public.document_log(new.document_id, 'Added version ' || new.number || ' (approval withdrawn)');
  elsif new.number > 1 then
    update public.documents set updated_at = now() where id = new.document_id;
    perform public.document_log(new.document_id, 'Added version ' || new.number);
  end if;
  return new;
end
$$;
drop trigger if exists document_version_guard on public.document_versions;
create trigger document_version_guard before insert on public.document_versions
  for each row execute function public.document_version_guard();

alter table public.documents enable row level security;
alter table public.document_versions enable row level security;
alter table public.document_events enable row level security;

drop policy if exists "see documents" on public.documents;
create policy "see documents" on public.documents for select to authenticated
  using (public.is_staff() and (not confidential or public.is_owner()));
drop policy if exists "add documents" on public.documents;
create policy "add documents" on public.documents for insert to authenticated with check (public.is_staff());
drop policy if exists "edit documents" on public.documents;
create policy "edit documents" on public.documents for update to authenticated
  using (public.is_staff() and (not confidential or public.is_owner()))
  with check (public.is_staff() and (not confidential or public.is_owner()));
-- Only a draft with at most one version can be deleted. Anything else is archived.
drop policy if exists "delete drafts" on public.documents;
create policy "delete drafts" on public.documents for delete to authenticated
  using (public.is_staff() and status = 'Draft' and (not confidential or public.is_owner())
         and (select count(*) from public.document_versions v where v.document_id = documents.id) <= 1);

-- Versions and history follow the visibility of their document: the subquery is itself subject to its policies.
drop policy if exists "see versions" on public.document_versions;
create policy "see versions" on public.document_versions for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id));
drop policy if exists "add versions" on public.document_versions;
create policy "add versions" on public.document_versions for insert to authenticated
  with check (public.is_staff() and exists (select 1 from public.documents d where d.id = document_id));
drop policy if exists "see history" on public.document_events;
create policy "see history" on public.document_events for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id));

grant select, insert, update, delete on public.documents to authenticated;
grant select, insert on public.document_versions to authenticated;
grant select on public.document_events to authenticated;

-- Private file storage. Files live at <document id>/<version>-<file name> and follow the document's visibility.
insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = 10485760;

drop policy if exists "read document files" on storage.objects;
create policy "read document files" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and exists (select 1 from public.documents d where d.id::text = (storage.foldername(name))[1]));
drop policy if exists "add document files" on storage.objects;
create policy "add document files" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.is_staff() and exists (select 1 from public.documents d where d.id::text = (storage.foldername(name))[1]));
