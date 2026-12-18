-- Operational POS foundation for the isolated multiempresa test project only.
create table public.ventara_accounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  username text not null,
  full_name text not null,
  role text not null check (role in ('Administrador','Supervisor','Cajero','Inventario')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint ventara_accounts_company_user_unique unique (company_id,user_id),
  constraint ventara_accounts_company_username_unique unique (company_id,username),
  constraint ventara_accounts_membership_fk
    foreign key (company_id,user_id)
    references public.company_memberships(company_id,user_id)
    on delete cascade
);
create index ventara_accounts_user_idx on public.ventara_accounts(user_id,active);
alter table public.ventara_accounts enable row level security;
create policy "ventara_accounts_select_company_member"
on public.ventara_accounts for select to authenticated
using (private.has_company_access(company_id));
create policy "ventara_accounts_insert_company_admin"
on public.ventara_accounts for insert to authenticated
with check (private.has_company_role(company_id,array['owner','admin']));
create policy "ventara_accounts_update_company_admin"
on public.ventara_accounts for update to authenticated
using (private.has_company_role(company_id,array['owner','admin']))
with check (private.has_company_role(company_id,array['owner','admin']));
create policy "ventara_accounts_delete_company_admin"
on public.ventara_accounts for delete to authenticated
using (private.has_company_role(company_id,array['owner','admin']));
grant select,insert,update,delete on public.ventara_accounts to authenticated;

create table public.ventara_state (
  company_id uuid primary key references public.companies(id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.ventara_state enable row level security;
create policy "ventara_state_select_company_member"
on public.ventara_state for select to authenticated
using (private.has_company_access(company_id));
create policy "ventara_state_insert_company_admin"
on public.ventara_state for insert to authenticated
with check (private.has_company_role(company_id,array['owner','admin']));
create policy "ventara_state_update_company_member"
on public.ventara_state for update to authenticated
using (private.has_company_access(company_id))
with check (private.has_company_access(company_id));
grant select,update,insert on public.ventara_state to authenticated;

create table public.ventara_invoice_counters (
  company_id uuid primary key references public.companies(id) on delete cascade,
  prefix text not null default 'D' check (prefix ~ '^[A-Z0-9]{1,4}$'),
  next_number bigint not null default 1 check (next_number > 0),
  updated_at timestamptz not null default now()
);
alter table public.ventara_invoice_counters enable row level security;
create policy "ventara_invoice_counters_select_company_admin"
on public.ventara_invoice_counters for select to authenticated
using (private.has_company_role(company_id,array['owner','admin']));
grant select on public.ventara_invoice_counters to authenticated;

insert into public.ventara_state(company_id,state)
values
 ('10000000-0000-4000-8000-000000000001','{"settings":{"business":"Ferretería Oliva Demo","type":"Ferretería"},"products":[],"clients":[],"sales":[],"purchases":[],"payments":[],"expenses":[],"quotes":[],"orders":[],"kardex":[],"cash":{"open":false,"balance":0,"opening":0},"users":[],"audit":[]}'::jsonb),
 ('20000000-0000-4000-8000-000000000002','{"settings":{"business":"Lavadero Demo","type":"Lavadero"},"products":[],"clients":[],"sales":[],"purchases":[],"payments":[],"expenses":[],"quotes":[],"orders":[],"kardex":[],"cash":{"open":false,"balance":0,"opening":0},"users":[],"audit":[]}'::jsonb)
on conflict (company_id) do nothing;
insert into public.ventara_invoice_counters(company_id,prefix,next_number)
values
 ('10000000-0000-4000-8000-000000000001','D',1),
 ('20000000-0000-4000-8000-000000000002','L',1)
on conflict (company_id) do nothing;

create or replace function public.ventara_next_invoice_number(p_company_id uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare v_prefix text; v_number bigint;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not exists (
    select 1 from public.company_memberships cm
    join public.role_permissions rp on rp.role_key=cm.role_key
    where cm.company_id=p_company_id and cm.user_id=(select auth.uid())
      and cm.status='active' and rp.permission_key='sales.write'
  ) and not private.is_platform_admin() then
    raise exception 'Not authorized to issue invoices for this company';
  end if;
  update public.ventara_invoice_counters
     set next_number=next_number+1,updated_at=now()
   where company_id=p_company_id
   returning prefix,next_number-1 into v_prefix,v_number;
  if v_number is null then raise exception 'Invoice counter is not configured for this company'; end if;
  return v_prefix || lpad(v_number::text,8,'0');
end;
$$;
revoke all on function public.ventara_next_invoice_number(uuid) from public,anon;
grant execute on function public.ventara_next_invoice_number(uuid) to authenticated;
