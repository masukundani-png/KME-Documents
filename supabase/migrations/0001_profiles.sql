-- Shared by every KME app that uses this Supabase project. Safe to run more than once.
-- People sign in with Supabase Auth. Their role lives here, and only an Owner can change it.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  name text not null,
  role text not null default 'Manager' check (role in ('Owner', 'Manager')),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.profiles where id = auth.uid()) $$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'Owner') $$;

-- Every new account becomes a Manager. The role is never taken from sign-up data.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as
$$
begin
  insert into public.profiles (id, email, name)
  values (new.id, new.email, coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

drop policy if exists "staff read profiles" on public.profiles;
create policy "staff read profiles" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff());

drop policy if exists "owner changes profiles" on public.profiles;
create policy "owner changes profiles" on public.profiles for update to authenticated
  using (public.is_owner()) with check (public.is_owner());

grant select, update on public.profiles to authenticated;
