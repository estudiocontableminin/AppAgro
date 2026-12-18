-- Correcciones de control, siguiendo la lógica de las planillas que llevaba la familia:
-- 1) Arrendamientos: se distingue lo liquidado (facturado) de lo efectivamente cobrado.
-- 2) Un contrato con historia no se puede modificar de forma que cambie años anteriores o cerrados.
-- 3) Una factura de un ejercicio cerrado se puede cobrar después, sin reabrirlo.
-- 4) No se mezclan cultivos ni campañas en los silos; el mismo nombre de silo se puede repetir por cultivo y campaña.
-- No borra ni modifica datos cargados.

-- =====================================================================
-- 1) Liquidado y cobrado
--    Liquidado: por fecha de emisión. Es lo que descuenta del pendiente (columna TNS de la planilla).
--    Cobrado: solo con fecha de cobro, en el ejercicio de esa fecha. Ídem bruto, retenciones y neto.
-- =====================================================================
drop view public.v_arrendamiento_periodos;
create view public.v_arrendamiento_periodos with (security_invoker = true) as
with periodos as (
  select c.id as contrato_id, c.empresa_id, c.toneladas_anuales,
         (c.fecha_inicio + make_interval(years => g.n))::date as desde,
         least(c.fecha_fin, (c.fecha_inicio + make_interval(years => g.n + 1))::date - 1) as hasta
  from public.contratos_arrendamiento c
  cross join lateral generate_series(0, extract(year from age(c.fecha_fin, c.fecha_inicio))::int) as g(n)
  where (c.fecha_inicio + make_interval(years => g.n))::date <= c.fecha_fin
),
base as (
  select p.*,
    round(p.toneladas_anuales * least(1, (p.hasta - p.desde + 1)::numeric / ((p.desde + interval '1 year')::date - p.desde)), 3) as pactado_t
  from periodos p
)
select
  b.contrato_id, b.empresa_id, b.desde, b.hasta,
  extract(year from b.desde)::int || '/' || extract(year from b.hasta)::int as periodo,
  b.pactado_t,
  aj.ajustes_t,
  b.pactado_t + aj.ajustes_t as a_cobrar_t,
  k.liquidado_via1_t, k.liquidado_via2_t, k.liquidado_t,
  k.cobrado_via1_t, k.cobrado_via2_t, k.cobrado_t,
  k.liquidado_t - k.cobrado_t as sin_cobrar_t,
  k.facturado, k.retenciones, k.neto, k.neto_cobrado, k.recibido, k.facturado_sin_cobrar,
  k.riego_facturado, k.riego_neto
from base b
cross join lateral (
  select coalesce(sum(j.toneladas), 0) as ajustes_t
  from public.ajustes_devengamiento j
  where j.contrato_id = b.contrato_id and j.estado = 'vigente'
    and (j.periodo_desde = b.desde or (j.periodo_desde is null and j.fecha between b.desde and b.hasta))
) aj
cross join lateral (
  select
    coalesce(sum(x.toneladas) filter (where x.concepto = 'arrendamiento' and x.via_id = 1), 0) as liquidado_via1_t,
    coalesce(sum(x.toneladas) filter (where x.concepto = 'arrendamiento' and x.via_id = 2), 0) as liquidado_via2_t,
    coalesce(sum(x.toneladas) filter (where x.concepto = 'arrendamiento'), 0) as liquidado_t,
    coalesce(sum(x.toneladas) filter (where x.concepto = 'arrendamiento' and x.via_id = 1 and x.fecha_cobro is not null), 0) as cobrado_via1_t,
    coalesce(sum(x.toneladas) filter (where x.concepto = 'arrendamiento' and x.via_id = 2 and x.fecha_cobro is not null), 0) as cobrado_via2_t,
    coalesce(sum(x.toneladas) filter (where x.concepto = 'arrendamiento' and x.fecha_cobro is not null), 0) as cobrado_t,
    coalesce(sum(x.importe_bruto) filter (where x.concepto = 'arrendamiento'), 0) as facturado,
    coalesce(sum(x.retencion_ganancias), 0) as retenciones,
    coalesce(sum(x.importe_neto) filter (where x.concepto = 'arrendamiento'), 0) as neto,
    coalesce(sum(x.importe_neto) filter (where x.concepto = 'arrendamiento' and x.fecha_cobro is not null), 0) as neto_cobrado,
    coalesce(sum(x.importe_recibido), 0) as recibido,
    coalesce(sum(x.importe_bruto) filter (where x.fecha_cobro is null), 0) as facturado_sin_cobrar,
    coalesce(sum(x.importe_bruto) filter (where x.concepto <> 'arrendamiento'), 0) as riego_facturado,
    coalesce(sum(x.importe_neto) filter (where x.concepto <> 'arrendamiento'), 0) as riego_neto
  from public.cobros_arrendamiento x
  where x.contrato_id = b.contrato_id and x.periodo_desde = b.desde and x.estado = 'vigente'
) k;

drop function public.resumen_arrendamientos(uuid, int);
create function public.resumen_arrendamientos(p_empresa uuid, p_anio int)
returns table (
  contrato_id uuid, arrendatario text, campo text, lote text, cultivo text, toneladas_anuales numeric,
  fecha_inicio date, fecha_fin date, activo boolean,
  saldo_anterior numeric, devengado_ejercicio numeric, devengado_a_la_fecha numeric, ajustes numeric,
  liquidado_t numeric, liquidado_bruto numeric,
  cobrado_t numeric, cobrado_bruto numeric, retenciones numeric, cobrado_neto numeric,
  -- Liquidado hasta el cierre del ejercicio (de cualquier año) que a esa fecha seguía sin cobrarse.
  sin_cobrar_t numeric, sin_cobrar_bruto numeric,
  -- Devengado que todavía no se liquidó.
  pendiente numeric
) language sql stable security invoker set search_path = '' as $$
  with lim as (
    select make_date(p_anio, 1, 1) as desde,
           make_date(p_anio, 12, 31) as hasta,
           least(make_date(p_anio, 12, 31), (date_trunc('month', current_date) + interval '1 month')::date - 1) as corte
  ),
  base as (
    select
      c.id, a.razon_social, ca.nombre as campo, c.lote, cu.nombre as cultivo, c.toneladas_anuales,
      c.fecha_inicio, c.fecha_fin, c.activo,
      (select coalesce(sum(d.toneladas), 0) from public.v_devengado_mensual d where d.contrato_id = c.id and d.mes < lim.desde)
        + (select coalesce(sum(j.toneladas), 0) from public.ajustes_devengamiento j where j.contrato_id = c.id and j.estado = 'vigente' and j.fecha < lim.desde)
        - k.liq_anterior as saldo_anterior,
      (select coalesce(sum(d.toneladas), 0) from public.v_devengado_mensual d where d.contrato_id = c.id and d.mes between lim.desde and lim.hasta) as dev_ej,
      (select coalesce(sum(d.toneladas), 0) from public.v_devengado_mensual d where d.contrato_id = c.id and d.mes between lim.desde and lim.corte) as dev_fecha,
      (select coalesce(sum(j.toneladas), 0) from public.ajustes_devengamiento j where j.contrato_id = c.id and j.estado = 'vigente' and j.fecha between lim.desde and lim.hasta) as aj,
      k.liq_t, k.liq_bruto, k.cob_t, k.cob_bruto, k.ret, k.neto, k.sin_t, k.sin_bruto
    from public.contratos_arrendamiento c
    cross join lim
    join public.arrendatarios a on a.id = c.arrendatario_id
    join public.campos ca on ca.id = c.campo_id
    left join public.cultivos cu on cu.id = c.cultivo_id
    cross join lateral (
      select
        coalesce(sum(x.toneladas) filter (where x.fecha < lim.desde), 0) as liq_anterior,
        coalesce(sum(x.toneladas) filter (where x.fecha between lim.desde and lim.hasta), 0) as liq_t,
        coalesce(sum(x.importe_bruto) filter (where x.fecha between lim.desde and lim.hasta), 0) as liq_bruto,
        coalesce(sum(x.toneladas) filter (where x.fecha_cobro between lim.desde and lim.hasta), 0) as cob_t,
        coalesce(sum(x.importe_bruto) filter (where x.fecha_cobro between lim.desde and lim.hasta), 0) as cob_bruto,
        coalesce(sum(x.retencion_ganancias) filter (where x.fecha_cobro between lim.desde and lim.hasta), 0) as ret,
        coalesce(sum(x.importe_neto) filter (where x.fecha_cobro between lim.desde and lim.hasta), 0) as neto,
        coalesce(sum(x.toneladas) filter (where x.fecha <= lim.hasta and (x.fecha_cobro is null or x.fecha_cobro > lim.hasta)), 0) as sin_t,
        coalesce(sum(x.importe_bruto) filter (where x.fecha <= lim.hasta and (x.fecha_cobro is null or x.fecha_cobro > lim.hasta)), 0) as sin_bruto
      from public.cobros_arrendamiento x
      where x.contrato_id = c.id and x.estado = 'vigente'
    ) k
    where c.empresa_id = p_empresa
      and c.fecha_inicio <= lim.hasta
  )
  select id, razon_social, campo, lote, cultivo, toneladas_anuales, fecha_inicio, fecha_fin, activo,
         saldo_anterior, dev_ej, dev_fecha, aj, liq_t, liq_bruto, cob_t, cob_bruto, ret, neto, sin_t, sin_bruto,
         saldo_anterior + dev_fecha + aj - liq_t
  from base
  order by razon_social, campo;
$$;

drop view public.v_arrendamientos_por_anio;
create view public.v_arrendamientos_por_anio with (security_invoker = true) as
with cobros as (
  select c.empresa_id, k.*
  from public.cobros_arrendamiento k join public.contratos_arrendamiento c on c.id = k.contrato_id
  where k.estado = 'vigente'
),
movs (empresa_id, anio, devengado, ajustes, liquidado_t, liquidado_bruto, cobrado_t, bruto, retenciones, neto) as (
  select d.empresa_id, extract(year from d.mes)::int, d.toneladas, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric
  from public.v_devengado_mensual d
  union all
  select c.empresa_id, extract(year from j.fecha)::int, 0, j.toneladas, 0, 0, 0, 0, 0, 0
  from public.ajustes_devengamiento j join public.contratos_arrendamiento c on c.id = j.contrato_id
  where j.estado = 'vigente'
  union all
  select empresa_id, extract(year from fecha)::int, 0, 0, toneladas, importe_bruto, 0, 0, 0, 0 from cobros
  union all
  select empresa_id, extract(year from fecha_cobro)::int, 0, 0, 0, 0, toneladas, importe_bruto, retencion_ganancias, importe_neto
  from cobros where fecha_cobro is not null
)
select empresa_id, anio,
       sum(devengado) as devengado, sum(ajustes) as ajustes,
       sum(liquidado_t) as liquidado_t, sum(liquidado_bruto) as liquidado_bruto,
       sum(cobrado_t) as cobrado_t, sum(bruto) as cobrado_bruto, sum(retenciones) as retenciones, sum(neto) as cobrado_neto
from movs
group by empresa_id, anio;

-- =====================================================================
-- 2) Contratos con historia
-- =====================================================================

-- Primer ejercicio cerrado de la empresa entre dos fechas (nulo si no hay).
create function app.ejercicio_cerrado_entre(p_empresa uuid, p_desde date, p_hasta date) returns int
language sql stable security definer set search_path = '' as $$
  select min(anio) from public.ejercicios
  where empresa_id = p_empresa and estado = 'cerrado'
    and anio between extract(year from p_desde)::int and extract(year from p_hasta)::int
$$;

create function app.proteger_contrato() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_anio int;
  v_movs boolean;
begin
  if tg_op = 'INSERT' then
    v_anio := app.ejercicio_cerrado_entre(new.empresa_id, new.fecha_inicio, new.fecha_fin);
    if v_anio is not null then
      raise exception 'El contrato abarca el ejercicio %, que está cerrado. Reabrilo para cargarlo', v_anio;
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    v_anio := app.ejercicio_cerrado_entre(old.empresa_id, old.fecha_inicio, old.fecha_fin);
    if v_anio is not null then
      raise exception 'El contrato abarca el ejercicio %, que está cerrado, y no se puede eliminar', v_anio;
    end if;
    return old;
  end if;

  select exists (select 1 from public.cobros_arrendamiento where contrato_id = old.id and estado = 'vigente')
      or exists (select 1 from public.ajustes_devengamiento where contrato_id = old.id and estado = 'vigente')
  into v_movs;

  if v_movs and (new.empresa_id, new.arrendatario_id) is distinct from (old.empresa_id, old.arrendatario_id) then
    raise exception 'El contrato ya tiene cobros o ajustes: no se puede cambiar el arrendatario';
  end if;

  if new.fecha_inicio <> old.fecha_inicio then
    -- Los cobros y ajustes se imputan al año que empieza en esa fecha.
    if v_movs then
      raise exception 'El contrato ya tiene cobros o ajustes: no se puede cambiar la fecha de inicio';
    end if;
    v_anio := app.ejercicio_cerrado_entre(old.empresa_id, least(old.fecha_inicio, new.fecha_inicio), greatest(old.fecha_inicio, new.fecha_inicio) - 1);
  end if;

  if new.toneladas_anuales <> old.toneladas_anuales then
    v_anio := coalesce(v_anio, app.ejercicio_cerrado_entre(old.empresa_id, old.fecha_inicio, old.fecha_fin));
    -- Durante el primer año todavía se puede corregir un error de carga.
    if v_anio is null and v_movs and (old.fecha_inicio + interval '1 year')::date <= current_date then
      raise exception 'Cambiar lo pactado modificaría años anteriores. Acortá la vigencia de este contrato y cargá uno nuevo, o usá "Ajustar" en Por año de contrato si es por un solo año';
    end if;
  end if;

  if new.fecha_fin <> old.fecha_fin then
    if exists (select 1 from public.cobros_arrendamiento where contrato_id = old.id and estado = 'vigente' and periodo_desde > new.fecha_fin)
       or exists (select 1 from public.ajustes_devengamiento where contrato_id = old.id and estado = 'vigente' and coalesce(periodo_desde, fecha) > new.fecha_fin) then
      raise exception 'Hay cobros o ajustes de años posteriores a la nueva fecha de fin';
    end if;
    v_anio := coalesce(v_anio, app.ejercicio_cerrado_entre(old.empresa_id, least(old.fecha_fin, new.fecha_fin) + 1, greatest(old.fecha_fin, new.fecha_fin)));
  end if;

  if v_anio is not null then
    raise exception 'El cambio modifica el ejercicio %, que está cerrado', v_anio;
  end if;
  return new;
end $$;

create trigger proteger_contrato before insert or update or delete on public.contratos_arrendamiento
  for each row execute function app.proteger_contrato();

-- =====================================================================
-- 3) Cobrar después del cierre
-- =====================================================================
create function app.validar_ejercicio_cobro() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  -- Datos que se conocen recién al cobrar (la retención se practica con el pago).
  v_cobranza text[] := array['fecha_cobro', 'importe_recibido', 'alicuota_retencion', 'retencion_ganancias', 'importe_neto', 'comprobante', 'observaciones'];
  v_empresa uuid;
  v_fechas date[];
  v_anio int;
begin
  select empresa_id into v_empresa from public.contratos_arrendamiento where id = new.contrato_id;

  -- Lo cobrado se informa en el ejercicio de la fecha de cobro: ese tiene que estar abierto.
  v_fechas := array[new.fecha_cobro];
  if tg_op = 'UPDATE' then
    v_fechas := v_fechas || old.fecha_cobro;
  end if;
  -- Lo liquidado, en el de la fecha de emisión, salvo que solo se registre la cobranza.
  if tg_op = 'INSERT' then
    v_fechas := v_fechas || new.fecha;
  elsif to_jsonb(new) - v_cobranza is distinct from to_jsonb(old) - v_cobranza then
    v_fechas := v_fechas || new.fecha || old.fecha;
  end if;

  select min(anio) into v_anio from public.ejercicios
  where empresa_id = v_empresa and estado = 'cerrado'
    and anio in (select extract(year from f)::int from unnest(v_fechas) as f where f is not null);
  if v_anio is not null then
    raise exception 'El ejercicio % está cerrado', v_anio;
  end if;
  return new;
end $$;

drop trigger validar_ejercicio on public.cobros_arrendamiento;
create trigger validar_ejercicio before insert or update on public.cobros_arrendamiento
  for each row execute function app.validar_ejercicio_cobro();

-- =====================================================================
-- 4) Silos: un cultivo y una campaña por silo
-- =====================================================================

-- En la planilla "Silo bolsa 1" existe para trigo, maíz y soja a la vez.
alter table public.silos drop constraint silos_empresa_id_nombre_key;
alter table public.silos add constraint silos_nombre_cultivo_campania_key unique (empresa_id, nombre, cultivo_id, campania_id);

create function app.proteger_silo() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.empresa_id, new.cultivo_id, new.campania_id) is distinct from (old.empresa_id, old.cultivo_id, old.campania_id)
     and exists (
       select 1 from public.movimientos_stock m join public.operaciones_stock o on o.id = m.operacion_id
       where m.silo_id = old.id and o.estado = 'vigente'
     ) then
    raise exception 'El silo ya tiene movimientos: no se puede cambiar el cultivo ni la campaña. Cargá un silo nuevo, puede llevar el mismo nombre';
  end if;
  return new;
end $$;

create trigger proteger_silo before update on public.silos for each row execute function app.proteger_silo();

-- El control de stock es por silo (antes agrupaba por nombre, que ahora se puede repetir).
create or replace function app.validar_stock_no_negativo(p_empresa uuid) returns void language plpgsql set search_path = '' as $$
declare
  v_silo text;
  v_via text;
begin
  select s.nombre || ' (' || c.nombre || ')', v.nombre into v_silo, v_via
  from public.movimientos_stock m
  join public.operaciones_stock o on o.id = m.operacion_id
  join public.silos s on s.id = m.silo_id
  join public.cultivos c on c.id = s.cultivo_id
  join public.vias v on v.id = m.via_id
  where o.estado = 'vigente' and o.empresa_id = p_empresa
  group by s.id, s.nombre, c.nombre, v.id, v.nombre
  having sum(m.cantidad_kg) < 0
  limit 1;
  if found then
    raise exception 'La operación deja stock negativo en % · %', v_silo, v_via;
  end if;
end $$;

-- Igual que la versión anterior, más el control de cultivo y campaña en las transferencias.
create or replace function public.guardar_operacion_stock(
  p_id uuid, p_empresa_id uuid, p_fecha date, p_tipo text, p_motivo text,
  p_concepto text, p_comprobante text, p_observaciones text, p_lineas jsonb,
  p_lote_id uuid default null, p_contraparte text default null, p_transportista text default null, p_localidad text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_suma numeric;
  v_pos int;
  v_neg int;
  v_silos int;
begin
  if not app.es_activo() then
    raise exception 'Usuario no autorizado';
  end if;
  if p_fecha is null then
    raise exception 'La fecha es obligatoria';
  end if;
  if jsonb_typeof(p_lineas) is distinct from 'array' or jsonb_array_length(p_lineas) = 0 then
    raise exception 'La operación no tiene cantidades';
  end if;
  if p_lote_id is not null and not exists (
    select 1 from public.lotes l join public.campos c on c.id = l.campo_id where l.id = p_lote_id and c.empresa_id = p_empresa_id
  ) then
    raise exception 'El lote no pertenece a la empresa seleccionada';
  end if;

  drop table if exists pg_temp._lineas;
  create temp table _lineas on commit drop as
    select * from jsonb_to_recordset(p_lineas) as l(silo_id uuid, via_id smallint, cantidad_kg numeric);

  if exists (select 1 from _lineas where silo_id is null or via_id is null or coalesce(cantidad_kg, 0) = 0) then
    raise exception 'Hay líneas incompletas o con cantidad cero';
  end if;
  if exists (select 1 from _lineas l left join public.silos s on s.id = l.silo_id where s.empresa_id is distinct from p_empresa_id) then
    raise exception 'El silo no pertenece a la empresa seleccionada';
  end if;

  select sum(cantidad_kg), count(*) filter (where cantidad_kg > 0), count(*) filter (where cantidad_kg < 0), count(distinct silo_id)
  into v_suma, v_pos, v_neg, v_silos from _lineas;

  if p_tipo = 'ingreso' and v_neg > 0 then
    raise exception 'Un ingreso solo admite cantidades positivas';
  elsif p_tipo = 'salida' and v_pos > 0 then
    raise exception 'Una salida solo admite cantidades negativas';
  elsif p_tipo = 'reclasificacion' and (v_silos <> 1 or v_suma <> 0 or v_pos = 0
        or (select count(distinct via_id) from _lineas) <> 2) then
    raise exception 'La reclasificación debe pasar la misma cantidad de una vía a la otra dentro de un silo';
  elsif p_tipo = 'transferencia' and (v_silos <> 2 or v_suma <> 0 or v_pos = 0) then
    raise exception 'La transferencia debe pasar la misma cantidad de un silo a otro';
  elsif p_tipo = 'transferencia' and (
    select count(distinct (s.cultivo_id, s.campania_id)) from _lineas l join public.silos s on s.id = l.silo_id
  ) <> 1 then
    raise exception 'Los dos silos tienen que ser del mismo cultivo y la misma campaña';
  elsif p_tipo not in ('ingreso', 'salida', 'reclasificacion', 'transferencia', 'ajuste') then
    raise exception 'Tipo de operación inválido';
  end if;

  if p_id is null then
    insert into public.operaciones_stock (empresa_id, fecha, tipo, motivo, concepto, comprobante, observaciones, lote_id, contraparte, transportista, localidad)
    values (p_empresa_id, p_fecha, p_tipo, p_motivo, p_concepto, p_comprobante, p_observaciones, p_lote_id, p_contraparte, p_transportista, p_localidad)
    returning id into v_id;
  else
    select id into v_id from public.operaciones_stock
    where id = p_id and empresa_id = p_empresa_id and estado = 'vigente' for update;
    if v_id is null then
      raise exception 'La operación no existe o está anulada';
    end if;
    update public.operaciones_stock
    set fecha = p_fecha, tipo = p_tipo, motivo = p_motivo, concepto = p_concepto, comprobante = p_comprobante,
        observaciones = p_observaciones, lote_id = p_lote_id, contraparte = p_contraparte,
        transportista = p_transportista, localidad = p_localidad
    where id = v_id;
    delete from public.movimientos_stock where operacion_id = v_id;
  end if;

  insert into public.movimientos_stock (operacion_id, silo_id, via_id, cantidad_kg)
  select v_id, silo_id, via_id, cantidad_kg from _lineas;

  perform app.validar_stock_no_negativo(p_empresa_id);
  return v_id;
end $$;

-- =====================================================================
-- Permisos de lo recreado
-- =====================================================================
grant select on public.v_arrendamiento_periodos, public.v_arrendamientos_por_anio to authenticated;
revoke all on public.v_arrendamiento_periodos, public.v_arrendamientos_por_anio from anon;
revoke execute on function public.resumen_arrendamientos(uuid, int) from public, anon;
grant execute on function public.resumen_arrendamientos(uuid, int) to authenticated;
revoke execute on all functions in schema app from public, anon;
grant execute on function app.es_activo(), app.es_estudio() to authenticated;
