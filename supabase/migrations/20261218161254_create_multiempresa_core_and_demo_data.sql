create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  business_type text not null,
  status text not null default 'active' check (status in ('active','suspended','trial','closed')),
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.roles (role_key text primary key, name text not null, description text);
create table public.permissions (permission_key text primary key, description text not null);
create table public.role_permissions (
  role_key text not null references public.roles(role_key) on delete cascade,
  permission_key text not null references public.permissions(permission_key) on delete cascade,
  primary key (role_key, permission_key)
);
create table public.company_memberships (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role_key text not null references public.roles(role_key),
  status text not null default 'active' check (status in ('active','invited','suspended')),
  created_at timestamptz not null default now(),
  unique (company_id, user_id)
);
create index company_memberships_user_company_idx on public.company_memberships(user_id, company_id) where status = 'active';
create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.module_catalog (
  module_key text primary key, name text not null, description text not null, category text not null
);
create table public.company_modules (
  company_id uuid not null references public.companies(id) on delete cascade,
  module_key text not null references public.module_catalog(module_key),
  enabled boolean not null default false,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (company_id, module_key)
);
create table public.demo_records (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  module_key text not null references public.module_catalog(module_key),
  title text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index demo_records_company_module_idx on public.demo_records(company_id, module_key);

insert into public.roles(role_key,name,description) values
 ('owner','Propietario','Control total de una empresa'),
 ('admin','Administrador','Administra la operación y los usuarios autorizados'),
 ('manager','Encargado','Gestiona la operación diaria'),
 ('cashier','Cajero','Opera ventas y caja según permisos'),
 ('viewer','Consulta','Solo lectura') on conflict do nothing;
insert into public.permissions(permission_key,description) values
 ('company.read','Consultar información de la empresa'),
 ('company.update','Modificar configuración de la empresa'),
 ('members.manage','Administrar miembros y roles'),
 ('modules.manage','Activar, desactivar y configurar módulos'),
 ('sales.read','Consultar ventas'),('sales.write','Registrar ventas'),
 ('inventory.read','Consultar inventario'),('inventory.write','Modificar inventario'),
 ('reports.read','Consultar reportes') on conflict do nothing;
insert into public.role_permissions(role_key,permission_key)
select x.role_key,x.permission_key from (values
 ('owner','company.read'),('owner','company.update'),('owner','members.manage'),('owner','modules.manage'),('owner','sales.read'),('owner','sales.write'),('owner','inventory.read'),('owner','inventory.write'),('owner','reports.read'),
 ('admin','company.read'),('admin','company.update'),('admin','members.manage'),('admin','modules.manage'),('admin','sales.read'),('admin','sales.write'),('admin','inventory.read'),('admin','inventory.write'),('admin','reports.read'),
 ('manager','company.read'),('manager','sales.read'),('manager','sales.write'),('manager','inventory.read'),('manager','inventory.write'),('manager','reports.read'),
 ('cashier','company.read'),('cashier','sales.read'),('cashier','sales.write'),('cashier','inventory.read'),
 ('viewer','company.read'),('viewer','sales.read'),('viewer','inventory.read'),('viewer','reports.read')
) x(role_key,permission_key) join public.roles r on r.role_key=x.role_key join public.permissions p on p.permission_key=x.permission_key
on conflict do nothing;
insert into public.module_catalog(module_key,name,description,category) values
 ('sales','Ventas','Facturación y registro de ventas','operacion'),
 ('inventory','Inventario','Productos, existencias y movimientos','operacion'),
 ('credit','Crédito y fiados','Cartera, abonos y facturas a crédito','finanzas'),
 ('purchases','Compras','Compras y recepción de mercancía','operacion'),
 ('payables','Cuentas por pagar','Obligaciones con proveedores','finanzas'),
 ('cash','Caja','Apertura, cierre y movimientos de caja','finanzas'),
 ('reports','Reportes','Indicadores y exportaciones','analitica') on conflict do nothing;

create or replace function private.is_platform_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.platform_admins pa where pa.user_id=(select auth.uid())); $$;
create or replace function private.has_company_access(p_company_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select private.is_platform_admin() or exists (
  select 1 from public.company_memberships cm where cm.company_id=p_company_id
  and cm.user_id=(select auth.uid()) and cm.status='active'
); $$;
create or replace function private.has_company_role(p_company_id uuid,p_roles text[])
returns boolean language sql stable security definer set search_path = ''
as $$ select private.is_platform_admin() or exists (
  select 1 from public.company_memberships cm where cm.company_id=p_company_id
  and cm.user_id=(select auth.uid()) and cm.status='active' and cm.role_key=any(p_roles)
); $$;
revoke all on function private.is_platform_admin() from public,anon;
revoke all on function private.has_company_access(uuid) from public,anon;
revoke all on function private.has_company_role(uuid,text[]) from public,anon;
grant execute on function private.is_platform_admin() to authenticated;
grant execute on function private.has_company_access(uuid) to authenticated;
grant execute on function private.has_company_role(uuid,text[]) to authenticated;

alter table public.companies enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.company_memberships enable row level security;
alter table public.platform_admins enable row level security;
alter table public.module_catalog enable row level security;
alter table public.company_modules enable row level security;
alter table public.demo_records enable row level security;

create policy "companies_select_member_or_platform" on public.companies for select to authenticated using (private.has_company_access(id));
create policy "companies_update_admin" on public.companies for update to authenticated using (private.has_company_role(id,array['owner','admin'])) with check (private.has_company_role(id,array['owner','admin']));
create policy "roles_read_authenticated" on public.roles for select to authenticated using (true);
create policy "permissions_read_authenticated" on public.permissions for select to authenticated using (true);
create policy "role_permissions_read_authenticated" on public.role_permissions for select to authenticated using (true);
create policy "memberships_select_same_company" on public.company_memberships for select to authenticated using (private.has_company_access(company_id));
create policy "memberships_insert_company_admin" on public.company_memberships for insert to authenticated with check (private.has_company_role(company_id,array['owner','admin']));
create policy "memberships_update_company_admin" on public.company_memberships for update to authenticated using (private.has_company_role(company_id,array['owner','admin'])) with check (private.has_company_role(company_id,array['owner','admin']));
create policy "memberships_delete_company_admin" on public.company_memberships for delete to authenticated using (private.has_company_role(company_id,array['owner','admin']));
create policy "platform_admins_read_self" on public.platform_admins for select to authenticated using (user_id=(select auth.uid()));
create policy "module_catalog_read_authenticated" on public.module_catalog for select to authenticated using (true);
create policy "company_modules_select_member" on public.company_modules for select to authenticated using (private.has_company_access(company_id));
create policy "company_modules_manage_admin" on public.company_modules for all to authenticated using (private.has_company_role(company_id,array['owner','admin'])) with check (private.has_company_role(company_id,array['owner','admin']));
create policy "demo_records_select_company" on public.demo_records for select to authenticated using (private.has_company_access(company_id));
create policy "demo_records_insert_company_admin" on public.demo_records for insert to authenticated with check (private.has_company_role(company_id,array['owner','admin','manager']));
create policy "demo_records_update_company_admin" on public.demo_records for update to authenticated using (private.has_company_role(company_id,array['owner','admin','manager'])) with check (private.has_company_role(company_id,array['owner','admin','manager']));
create policy "demo_records_delete_company_admin" on public.demo_records for delete to authenticated using (private.has_company_role(company_id,array['owner','admin']));

grant select on public.companies,public.roles,public.permissions,public.role_permissions,public.company_memberships,public.platform_admins,public.module_catalog,public.company_modules,public.demo_records to authenticated;
grant insert,update,delete on public.company_memberships,public.company_modules,public.demo_records to authenticated;
grant update on public.companies to authenticated;

insert into public.companies(id,name,slug,business_type,settings) values
 ('10000000-0000-4000-8000-000000000001','Ferretería Oliva Demo','ferreteria-oliva-demo','ferreteria','{"currency":"COP","locale":"es-CO"}'::jsonb),
 ('20000000-0000-4000-8000-000000000002','Lavadero Demo','lavadero-demo','lavadero','{"currency":"COP","locale":"es-CO"}'::jsonb);
insert into public.company_modules(company_id,module_key,enabled,settings)
select c.id,m.module_key,case when c.slug='ferreteria-oliva-demo' then m.module_key in ('sales','inventory','credit','purchases','payables','cash','reports') else m.module_key in ('sales','cash','reports') end,
case when c.slug='lavadero-demo' and m.module_key='sales' then '{"service_mode":true,"product_catalog":false}'::jsonb else '{}'::jsonb end
from public.companies c cross join public.module_catalog m;
insert into public.demo_records(company_id,module_key,title,payload) values
 ('10000000-0000-4000-8000-000000000001','inventory','Martillo demo','{"stock":12,"price":25000}'::jsonb),
 ('10000000-0000-4000-8000-000000000001','credit','Cliente crédito demo','{"balance":150000}'::jsonb),
 ('20000000-0000-4000-8000-000000000002','sales','Servicio lavado demo','{"service_price":35000}'::jsonb);
