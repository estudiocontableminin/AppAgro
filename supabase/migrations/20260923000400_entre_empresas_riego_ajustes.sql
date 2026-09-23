-- 1) Cuenta corriente entre empresas del grupo (ej.: Sol Negro paga a un socio por cuenta de la Sucesión).
-- 2) Contratos pactados en qq o t, y cobros de conceptos en pesos (servicio de riego).
-- 3) Ajustes por año de contrato: menos por mala campaña o adicional acordado por fuera del contrato.

-- =====================================================================
-- 1) Entre empresas
-- =====================================================================
create table public.movimientos_empresas (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  -- La que pagó o entregó (queda como acreedora) y la que queda debiendo.
  acreedora_id uuid not null references public.empresas,
  deudora_id uuid not null references public.empresas,
  importe numeric(14, 2) not null check (importe > 0),
  tipo text not null check (tipo in ('pago_por_cuenta', 'prestamo', 'venta_grano', 'servicio', 'devolucion', 'otro')),
  concepto text,
  comprobante text,
  observaciones text,
  -- Generado automáticamente desde un cobro de socio pagado por otra empresa.
  movimiento_socio_id uuid references public.movimientos_socio,
  estado text not null default 'vigente' check (estado in ('vigente', 'anulado')),
  motivo_anulacion text,
  creado_por uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now(),
  anulado_por uuid references auth.users on delete set null,
  anulado_at timestamptz,
  check (acreedora_id <> deudora_id)
);

create trigger control_anulacion before update on public.movimientos_empresas for each row execute function app.control_anulacion();

-- Los movimientos generados desde la cuenta de un socio solo se modifican desde allí.
create function app.proteger_movimiento_vinculado() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.movimiento_socio_id is not null and pg_trigger_depth() < 2 then
    raise exception 'Este movimiento se generó desde la cuenta corriente de un socio: modificalo o anulalo desde allí';
  end if;
  return new;
end $$;
create trigger proteger_vinculado before update on public.movimientos_empresas for each row execute function app.proteger_movimiento_vinculado();

alter table public.movimientos_socio add column pagado_por_empresa_id uuid references public.empresas;

-- Si otra empresa del grupo le pagó al socio, se genera (o actualiza/anula) la deuda entre empresas.
create function app.sincronizar_pago_por_cuenta() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_corresponde boolean := new.estado = 'vigente' and new.haber > 0 and new.pagado_por_empresa_id is not null
                           and new.pagado_por_empresa_id <> new.empresa_id;
  v_socio text;
  v_existe uuid;
begin
  select nombre into v_socio from public.socios where id = new.socio_id;
  select id into v_existe from public.movimientos_empresas where movimiento_socio_id = new.id and estado = 'vigente';

  if v_corresponde and v_existe is null then
    insert into public.movimientos_empresas (fecha, acreedora_id, deudora_id, importe, tipo, concepto, comprobante, movimiento_socio_id)
    values (new.fecha, new.pagado_por_empresa_id, new.empresa_id, new.haber, 'pago_por_cuenta',
            'Pago a ' || v_socio || coalesce(' · ' || new.concepto, ''), new.comprobante, new.id);
  elsif v_corresponde then
    update public.movimientos_empresas
    set fecha = new.fecha, acreedora_id = new.pagado_por_empresa_id, deudora_id = new.empresa_id, importe = new.haber,
        concepto = 'Pago a ' || v_socio || coalesce(' · ' || new.concepto, ''), comprobante = new.comprobante
    where id = v_existe;
  elsif v_existe is not null then
    update public.movimientos_empresas
    set estado = 'anulado', motivo_anulacion = coalesce(new.motivo_anulacion, 'Se modificó el cobro del socio')
    where id = v_existe;
  end if;
  return null;
end $$;

create trigger sincronizar_pago_por_cuenta after insert or update on public.movimientos_socio
  for each row execute function app.sincronizar_pago_por_cuenta();

drop view if exists public.v_cuenta_socios;
create view public.v_cuenta_socios with (security_invoker = true) as
select
  m.id, m.empresa_id, m.socio_id, s.nombre as socio, m.entidad_id, en.nombre as entidad, m.fecha, m.tipo_id, t.nombre as tipo,
  m.concepto, m.comprobante, m.forma_pago, m.debe, m.haber, m.grupo_id, m.pagado_por_empresa_id, pe.nombre as pagado_por,
  m.observaciones, m.estado, m.motivo_anulacion,
  case when m.estado = 'vigente' then
    sum(m.debe - m.haber) filter (where m.estado = 'vigente')
      over (partition by m.empresa_id, m.socio_id order by m.fecha, m.created_at, m.id rows unbounded preceding)
  end as saldo,
  m.created_at, pc.email as creado_por, m.anulado_at, pa.email as anulado_por
from public.movimientos_socio m
join public.socios s on s.id = m.socio_id
join public.entidades en on en.id = m.entidad_id
join public.tipos_movimiento_socio t on t.id = m.tipo_id
left join public.empresas pe on pe.id = m.pagado_por_empresa_id
left join public.perfiles pc on pc.id = m.creado_por
left join public.perfiles pa on pa.id = m.anulado_por;

create view public.v_movimientos_empresas with (security_invoker = true) as
select
  m.*, ea.nombre as acreedora, ed.nombre as deudora, pc.email as creado_por_email, pa.email as anulado_por_email
from public.movimientos_empresas m
join public.empresas ea on ea.id = m.acreedora_id
join public.empresas ed on ed.id = m.deudora_id
left join public.perfiles pc on pc.id = m.creado_por
left join public.perfiles pa on pa.id = m.anulado_por;

-- =====================================================================
-- 2) Unidad del contrato y conceptos de cobro (arrendamiento / riego / otro)
-- =====================================================================
alter table public.contratos_arrendamiento
  add column unidad text not null default 't' check (unidad in ('t', 'qq')),
  add column servicio_riego boolean not null default false;

alter table public.cobros_arrendamiento drop constraint cobros_arrendamiento_toneladas_check;
alter table public.cobros_arrendamiento
  add column concepto text not null default 'arrendamiento' check (concepto in ('arrendamiento', 'riego', 'otro')),
  add constraint cobros_arrendamiento_toneladas_check check (toneladas >= 0 and (concepto <> 'arrendamiento' or toneladas > 0));

-- =====================================================================
-- 3) Ajustes imputables a un año de contrato
-- =====================================================================
alter table public.ajustes_devengamiento
  add column periodo_desde date,
  add column motivo text not null default 'otro' check (motivo in ('mala_campania', 'adicional', 'otro'));

drop view if exists public.v_arrendamiento_periodos;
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
  k.cobrado_via1_t, k.cobrado_via2_t, k.cobrado_t,
  k.facturado, k.retenciones, k.neto, k.recibido, k.facturado_sin_cobrar,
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
    coalesce(sum(x.toneladas) filter (where x.concepto = 'arrendamiento' and x.via_id = 1), 0) as cobrado_via1_t,
    coalesce(sum(x.toneladas) filter (where x.concepto = 'arrendamiento' and x.via_id = 2), 0) as cobrado_via2_t,
    coalesce(sum(x.toneladas) filter (where x.concepto = 'arrendamiento'), 0) as cobrado_t,
    coalesce(sum(x.importe_bruto) filter (where x.concepto = 'arrendamiento'), 0) as facturado,
    coalesce(sum(x.retencion_ganancias), 0) as retenciones,
    coalesce(sum(x.importe_neto) filter (where x.concepto = 'arrendamiento'), 0) as neto,
    coalesce(sum(x.importe_recibido), 0) as recibido,
    coalesce(sum(x.importe_bruto) filter (where x.fecha_cobro is null), 0) as facturado_sin_cobrar,
    coalesce(sum(x.importe_bruto) filter (where x.concepto <> 'arrendamiento'), 0) as riego_facturado,
    coalesce(sum(x.importe_neto) filter (where x.concepto <> 'arrendamiento'), 0) as riego_neto
  from public.cobros_arrendamiento x
  where x.contrato_id = b.contrato_id and x.periodo_desde = b.desde and x.estado = 'vigente'
) k;

-- El resumen del ejercicio considera solo toneladas del concepto arrendamiento.
create or replace function public.resumen_arrendamientos(p_empresa uuid, p_anio int)
returns table (
  contrato_id uuid, arrendatario text, campo text, lote text, cultivo text, toneladas_anuales numeric,
  fecha_inicio date, fecha_fin date, activo boolean,
  saldo_anterior numeric, devengado_ejercicio numeric, devengado_a_la_fecha numeric, ajustes numeric,
  cobrado_t numeric, cobrado_bruto numeric, retenciones numeric, cobrado_neto numeric, pendiente numeric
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
        - (select coalesce(sum(k.toneladas), 0) from public.cobros_arrendamiento k where k.contrato_id = c.id and k.estado = 'vigente' and k.fecha < lim.desde)
        as saldo_anterior,
      (select coalesce(sum(d.toneladas), 0) from public.v_devengado_mensual d where d.contrato_id = c.id and d.mes between lim.desde and lim.hasta) as dev_ej,
      (select coalesce(sum(d.toneladas), 0) from public.v_devengado_mensual d where d.contrato_id = c.id and d.mes between lim.desde and lim.corte) as dev_fecha,
      (select coalesce(sum(j.toneladas), 0) from public.ajustes_devengamiento j where j.contrato_id = c.id and j.estado = 'vigente' and j.fecha between lim.desde and lim.hasta) as aj,
      k.t, k.bruto, k.ret, k.neto
    from public.contratos_arrendamiento c
    cross join lim
    join public.arrendatarios a on a.id = c.arrendatario_id
    join public.campos ca on ca.id = c.campo_id
    left join public.cultivos cu on cu.id = c.cultivo_id
    left join lateral (
      select coalesce(sum(toneladas), 0) as t, coalesce(sum(importe_bruto), 0) as bruto,
             coalesce(sum(retencion_ganancias), 0) as ret, coalesce(sum(importe_neto), 0) as neto
      from public.cobros_arrendamiento
      where contrato_id = c.id and estado = 'vigente' and fecha between lim.desde and lim.hasta
    ) k on true
    where c.empresa_id = p_empresa
      and c.fecha_inicio <= lim.hasta
  )
  select id, razon_social, campo, lote, cultivo, toneladas_anuales, fecha_inicio, fecha_fin, activo,
         saldo_anterior, dev_ej, dev_fecha, aj, t, bruto, ret, neto,
         saldo_anterior + dev_fecha + aj - t
  from base
  order by razon_social, campo;
$$;

-- =====================================================================
-- Seguridad, auditoría e índices de lo nuevo
-- =====================================================================
alter table public.movimientos_empresas enable row level security;
create policy lectura on public.movimientos_empresas for select to authenticated using ((select app.es_activo()));
create policy alta on public.movimientos_empresas for insert to authenticated with check ((select app.es_activo()));
create policy edicion on public.movimientos_empresas for update to authenticated using ((select app.es_activo())) with check ((select app.es_activo()));
grant select, insert, update on public.movimientos_empresas to authenticated;
grant select on public.v_movimientos_empresas, public.v_cuenta_socios, public.v_arrendamiento_periodos to authenticated;
revoke all on public.movimientos_empresas, public.v_movimientos_empresas, public.v_cuenta_socios, public.v_arrendamiento_periodos from anon;
revoke execute on function public.resumen_arrendamientos(uuid, int) from public, anon;
grant execute on function public.resumen_arrendamientos(uuid, int) to authenticated;
revoke execute on all functions in schema app from public, anon;
grant execute on function app.es_activo(), app.es_estudio() to authenticated;

create trigger auditar after insert or update or delete on public.movimientos_empresas for each row execute function app.auditar();

create unique index on public.movimientos_empresas (movimiento_socio_id) where estado = 'vigente';
create index on public.movimientos_empresas (movimiento_socio_id);
create index on public.movimientos_empresas (acreedora_id, fecha);
create index on public.movimientos_empresas (deudora_id);
create index on public.movimientos_empresas (creado_por);
create index on public.movimientos_empresas (anulado_por);
create index on public.movimientos_socio (pagado_por_empresa_id);
create index on public.ajustes_devengamiento (contrato_id, periodo_desde);
