-- Таблиці лежать у схемі, яку REST API не показує. Доступ лише через функції нижче.
create schema if not exists app;
revoke all on schema app from public, anon, authenticated;

create table app.people (
  id smallint primary key,
  name text not null,
  hint text
);

create table app.checks (
  id smallint primary key,
  amount integer not null
);

create table app.marks (
  person_id smallint references app.people,
  check_id smallint references app.checks,
  status text check (status in ('cash', 'gave', 'card')),
  updated_at timestamptz not null default now(),
  primary key (person_id, check_id)
);

create table app.log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  person_id smallint not null references app.people,
  check_id smallint not null references app.checks,
  old_status text,
  new_status text
);

create table app.settings (
  only_row boolean primary key default true check (only_row),
  admin_hash text not null,
  card_number text not null default '',
  card_holder text not null default ''
);

alter table app.people enable row level security;
alter table app.checks enable row level security;
alter table app.marks enable row level security;
alter table app.log enable row level security;
alter table app.settings enable row level security;

create function public.get_state() returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'card', (select json_build_object('number', card_number, 'holder', card_holder) from app.settings),
    'checks', (select json_agg(json_build_object('id', id, 'amount', amount) order by id) from app.checks),
    'people', (select json_agg(json_build_object('id', id, 'name', name, 'hint', hint) order by id) from app.people),
    'marks', (select coalesce(json_agg(json_build_object(
        'person', person_id, 'check', check_id, 'status', status, 'at', updated_at)), '[]') from app.marks)
  );
$$;

create function public.set_status(p_person int, p_check int, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_old text;
begin
  if p_status is not null and p_status not in ('cash', 'gave', 'card') then
    raise exception 'unknown status';
  end if;
  if not exists (select 1 from app.people where id = p_person)
     or not exists (select 1 from app.checks where id = p_check) then
    raise exception 'unknown person or check';
  end if;

  insert into app.marks (person_id, check_id) values (p_person, p_check) on conflict do nothing;
  select status into v_old from app.marks
    where person_id = p_person and check_id = p_check for update;

  if v_old is distinct from p_status then
    update app.marks set status = p_status, updated_at = now()
      where person_id = p_person and check_id = p_check;
    insert into app.log (person_id, check_id, old_status, new_status)
      values (p_person, p_check, v_old, p_status);
  end if;
end;
$$;

create function app.require_admin(p_key text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from app.settings
    where admin_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex')
  ) then
    raise exception 'wrong admin key' using errcode = '42501';
  end if;
end;
$$;

create function public.admin_get(p_key text) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin(p_key);
  return json_build_object(
    'state', public.get_state(),
    'log', (select coalesce(json_agg(json_build_object(
        'id', l.id, 'at', l.at, 'person', l.person_id, 'check', l.check_id,
        'old', l.old_status, 'new', l.new_status) order by l.id desc), '[]')
      from (select * from app.log order by id desc limit 500) l)
  );
end;
$$;

create function public.admin_set_card(p_key text, p_number text, p_holder text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin(p_key);
  if coalesce(p_number, '') !~ '^([0-9]{16})?$' or length(coalesce(p_holder, '')) > 60 then
    raise exception 'bad card';
  end if;
  update app.settings set card_number = coalesce(p_number, ''), card_holder = coalesce(p_holder, '') where only_row;
end;
$$;

revoke execute on function public.get_state(), public.set_status(int, int, text),
  public.admin_get(text), public.admin_set_card(text, text, text), app.require_admin(text)
  from public, anon, authenticated;
grant execute on function public.get_state(), public.set_status(int, int, text),
  public.admin_get(text), public.admin_set_card(text, text, text) to anon;
