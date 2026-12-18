create table if not exists public.ventara_invoice_backfill_state (
  company_id uuid primary key,
  completed_at timestamptz not null default now()
);
alter table public.ventara_invoice_backfill_state enable row level security;
revoke all on table public.ventara_invoice_backfill_state from public, anon, authenticated;
grant all on table public.ventara_invoice_backfill_state to service_role;

create or replace function public.ventara_next_invoice_number(p_company_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_next bigint;
  v_number text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.ventara_accounts a
    where a.user_id = auth.uid()
      and a.company_id = p_company_id
      and a.active = true
  ) then
    raise exception 'No autorizado para reservar consecutivos de esta empresa';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_company_id::text, 0));

  if not exists (
    select 1 from public.ventara_invoice_backfill_state b
    where b.company_id = p_company_id
  ) then
    insert into public.ventara_invoice_numbers(company_id, invoice_number, sale_id, status)
    select p_company_id, x->>'number', x->>'id', 'issued'
    from public.ventara_state st
    cross join lateral jsonb_array_elements(coalesce(st.state->'sales','[]'::jsonb)) x
    where st.company_id = p_company_id
      and coalesce(x->>'number','') ~ '^V-[0-9]+$'
    on conflict (company_id, invoice_number) do update
      set sale_id = coalesce(public.ventara_invoice_numbers.sale_id, excluded.sale_id),
          status = 'issued';

    insert into public.ventara_invoice_numbers(company_id, invoice_number, status)
    select p_company_id, x->>'detail', 'issued'
    from public.ventara_state st
    cross join lateral jsonb_array_elements(coalesce(st.state->'activityLog','[]'::jsonb)) x
    where st.company_id = p_company_id
      and x->>'action' = 'Venta registrada'
      and coalesce(x->>'detail','') ~ '^V-[0-9]+$'
    on conflict (company_id, invoice_number) do nothing;

    insert into public.ventara_invoice_numbers(company_id, invoice_number, status)
    select p_company_id, m[1], 'issued'
    from public.ventara_state st
    cross join lateral jsonb_array_elements(coalesce(st.state->'activityLog','[]'::jsonb)) x
    cross join lateral regexp_matches(coalesce(x->>'detail',''), '(V-[0-9]+)', 'g') m
    where st.company_id = p_company_id
      and x->>'action' = 'Factura recuperada'
    on conflict (company_id, invoice_number) do nothing;

    insert into public.ventara_invoice_numbers(company_id, invoice_number, status)
    select p_company_id, m[1], 'issued'
    from public.ventara_state st
    cross join lateral jsonb_array_elements(coalesce(st.state->'audit','[]'::jsonb)) x
    cross join lateral regexp_matches(coalesce(x->>'detail',''), '(V-[0-9]+)', 'g') m
    where st.company_id = p_company_id
      and x->>'action' = 'Recuperación de factura'
    on conflict (company_id, invoice_number) do nothing;

    insert into public.ventara_invoice_backfill_state(company_id)
    values (p_company_id)
    on conflict (company_id) do nothing;
  end if;

  select coalesce(max(substring(invoice_number from '^V-([0-9]+)$')::bigint),0)+1
    into v_next
  from public.ventara_invoice_numbers
  where company_id = p_company_id;

  loop
    v_number := 'V-' || lpad(v_next::text, 6, '0');
    begin
      insert into public.ventara_invoice_numbers(company_id, invoice_number, status)
      values (p_company_id, v_number, 'reserved');
      return v_number;
    exception when unique_violation then
      v_next := v_next + 1;
    end;
  end loop;
end;
$function$;

revoke all on function public.ventara_next_invoice_number(uuid) from public, anon;
grant execute on function public.ventara_next_invoice_number(uuid) to authenticated, service_role;

insert into public.ventara_invoice_backfill_state(company_id)
values ('99194c44-6ea3-46f8-a1fb-d2fd5be74d85')
on conflict (company_id) do nothing;