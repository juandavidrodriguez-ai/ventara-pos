create or replace function public.demo_join_company(p_slug text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_company_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if p_slug not in ('ferreteria-oliva-demo','lavadero-demo') then raise exception 'Demo company not allowed'; end if;
  select c.id into v_company_id from public.companies c
  where c.slug=p_slug and c.status='active';
  if v_company_id is null then raise exception 'Demo company not found'; end if;
  insert into public.company_memberships(company_id,user_id,role_key,status)
  values(v_company_id,(select auth.uid()),'viewer','active')
  on conflict(company_id,user_id) do nothing;
  return jsonb_build_object('company_id',v_company_id,'joined',true);
end;
$$;
revoke all on function public.demo_join_company(text) from public,anon;
grant execute on function public.demo_join_company(text) to authenticated;
