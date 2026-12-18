drop function if exists public.demo_join_company(text);
create policy "memberships_self_join_demo_viewer"
on public.company_memberships for insert to authenticated
with check (
  user_id = (select auth.uid())
  and role_key = 'viewer'
  and status = 'active'
  and company_id in (
    '10000000-0000-4000-8000-000000000001'::uuid,
    '20000000-0000-4000-8000-000000000002'::uuid
  )
);
