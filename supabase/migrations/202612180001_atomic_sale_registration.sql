create or replace function public.ventara_register_sale_atomic(
  p_company_id uuid,
  p_state jsonb,
  p_expected_updated_at timestamptz,
  p_updated_by uuid,
  p_sale_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_number text;
  v_updated_at timestamptz;
  v_sales jsonb;
  v_audit jsonb;
  v_saved_state jsonb;
  v_match_count integer;
begin
  if auth.uid() is null
     or p_updated_by is distinct from auth.uid()
     or not exists (
       select 1 from public.ventara_accounts a
       where a.user_id = auth.uid()
         and a.company_id = p_company_id
         and a.active = true
     ) then
    raise exception 'No autorizado para registrar ventas en esta empresa';
  end if;

  if jsonb_typeof(p_state) <> 'object'
     or jsonb_typeof(p_state->'sales') <> 'array'
     or coalesce(p_sale_id, '') = '' then
    raise exception 'Datos de venta incompletos';
  end if;

  select count(*) into v_match_count
  from jsonb_array_elements(p_state->'sales') s
  where s->>'id' = p_sale_id;

  if v_match_count <> 1 then
    raise exception 'La venta no existe de forma única en el estado enviado';
  end if;

  v_number := public.ventara_next_invoice_number(p_company_id);

  select jsonb_agg(
    case when s->>'id' = p_sale_id
      then jsonb_set(s, '{number}', to_jsonb(v_number), true)
      else s
    end order by ord
  )
  into v_sales
  from jsonb_array_elements(p_state->'sales') with ordinality as t(s, ord);

  v_saved_state := jsonb_set(p_state, '{sales}', coalesce(v_sales, '[]'::jsonb), true);

  if jsonb_typeof(p_state->'audit') = 'array' then
    select jsonb_agg(
      case when a->>'action' = 'Venta registrada' and a->>'detail' = 'PENDING'
        then jsonb_set(a, '{detail}', to_jsonb(v_number), true)
        else a
      end order by ord
    )
    into v_audit
    from jsonb_array_elements(p_state->'audit') with ordinality as t(a, ord);
    v_saved_state := jsonb_set(v_saved_state, '{audit}', coalesce(v_audit, '[]'::jsonb), true);
  end if;

  v_updated_at := greatest(
    clock_timestamp(),
    coalesce(p_expected_updated_at + interval '1 microsecond', clock_timestamp())
  );

  update public.ventara_state
     set state = v_saved_state,
         updated_at = v_updated_at,
         updated_by = p_updated_by
   where company_id = p_company_id
     and updated_at is not distinct from p_expected_updated_at;

  if not found then
    raise exception 'VENTARA detectó cambios concurrentes. La venta no se confirmó; actualiza y revisa el historial.';
  end if;

  return jsonb_build_object('invoice_number', v_number, 'updated_at', v_updated_at);
end;
$function$;

revoke all on function public.ventara_register_sale_atomic(uuid,jsonb,timestamptz,uuid,text) from public, anon;
grant execute on function public.ventara_register_sale_atomic(uuid,jsonb,timestamptz,uuid,text) to authenticated, service_role;
