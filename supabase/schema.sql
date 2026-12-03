create table if not exists public.cantina_state (
  id integer primary key check (id = 1),
  revision bigint not null default 0,
  body jsonb not null
);
create table if not exists public.cantina_roles (
  email text primary key,
  role text not null check (role in ('gestao','voluntario'))
);
create table if not exists public.cantina_backups (
  day text primary key,
  revision bigint not null,
  body jsonb not null
);

alter table public.cantina_state enable row level security;
alter table public.cantina_roles enable row level security;
alter table public.cantina_backups enable row level security;
revoke all on public.cantina_state,public.cantina_roles,public.cantina_backups from anon,authenticated;
grant select,insert,update,delete on public.cantina_state,public.cantina_roles,public.cantina_backups to service_role;

create or replace function public.cantina_backup_before_update()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  insert into public.cantina_backups(day,revision,body)
    values (today::text,old.revision,old.body) on conflict (day) do nothing;
  delete from public.cantina_backups
    where day ~ '^\d{4}-\d{2}-\d{2}$' and day < (today - 30)::text;
  return new;
end
$$;

drop trigger if exists cantina_backup_before_update on public.cantina_state;
create trigger cantina_backup_before_update before update on public.cantina_state
  for each row execute function public.cantina_backup_before_update();
