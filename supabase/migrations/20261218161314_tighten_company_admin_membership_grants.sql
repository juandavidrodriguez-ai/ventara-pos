drop policy "memberships_insert_company_admin" on public.company_memberships;
create policy "memberships_insert_company_admin" on public.company_memberships for insert to authenticated
with check (
 private.has_company_role(company_id,array['owner'])
 or (role_key <> 'owner' and private.has_company_role(company_id,array['admin']))
);
drop policy "memberships_update_company_admin" on public.company_memberships;
create policy "memberships_update_company_admin" on public.company_memberships for update to authenticated
using (private.has_company_role(company_id,array['owner','admin']))
with check (
 private.has_company_role(company_id,array['owner'])
 or (role_key <> 'owner' and private.has_company_role(company_id,array['admin']))
);
create policy "companies_insert_platform_admin" on public.companies for insert to authenticated
with check (private.is_platform_admin());
grant insert on public.companies to authenticated;
