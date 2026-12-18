-- Ajustes según las planillas que llevaba el cliente (producción, arrendamiento Gatto, cuentas corrientes).
-- La base no tiene datos de negocio: se recrean las tablas afectadas.

-- =====================================================================
-- 1) Cuentas corrientes: ambas empresas, formato de la planilla
--    Debe = facturado por el socio · Haber = cobrado por el socio
--    Saldo = Debe − Haber (positivo: la empresa le debe al socio)
--    Columna "Empresa" de la planilla = entidad (la propia empresa, otra del grupo o un tercero)
-- =====================================================================
drop view if exists public.v_cuenta_socios, public.v_saldos_socios;
drop table if exists public.movimientos_socio, public.tipos_movimiento_socio, public.socios cascade;

update public.empresas set usa_socios = true;

create table public.socios (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  cuit text,
  email text,
  telefono text,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

-- Quién factura o paga en cada movimiento (columna "Empresa" de la planilla).
create table public.entidades (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  tipo text not null check (tipo in ('empresa', 'tercero')),
  empresa_id uuid unique references public.empresas,
  cuit text,
  activo boolean not null default true
);

create table public.tipos_movimiento_socio (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  lado text not null check (lado in ('debe', 'haber', 'libre')),
  signo smallint not null default 1 check (signo in (-1, 1)),
  es_endoso boolean not null default false,
  orden smallint not null default 0,
  activo boolean not null default true
);

create table public.movimientos_socio (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas,
  socio_id uuid not null references public.socios,
  entidad_id uuid not null references public.entidades,
  fecha date not null,
  tipo_id uuid not null references public.tipos_movimiento_socio,
  concepto text,
  comprobante text,
  forma_pago text check (forma_pago in ('transferencia', 'cheque', 'efectivo', 'endoso', 'otro')),
  debe numeric(14, 2) not null default 0,
  haber numeric(14, 2) not null default 0,
  -- Vincula las dos líneas de un endoso para anularlas juntas.
  grupo_id uuid,
  observaciones text,
  estado text not null default 'vigente' check (estado in ('vigente', 'anulado')),
  motivo_anulacion text,
  creado_por uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now(),
  anulado_por uuid references auth.users on delete set null,
  anulado_at timestamptz,
  check ((debe <> 0) <> (haber <> 0))
);

create or replace function app.validar_movimiento_socio() returns trigger language plpgsql set search_path = '' as $$
declare
  v_lado text;
  v_nombre text;
begin
  select lado, nombre into v_lado, v_nombre from public.tipos_movimiento_socio where id = new.tipo_id;
  if v_lado = 'debe' and new.haber <> 0 then
    raise exception '"%" se registra en el Debe (facturado)', v_nombre;
  elsif v_lado = 'haber' and new.debe <> 0 then
    raise exception '"%" se registra en el Haber (cobrado)', v_nombre;
  end if;
  return new;
end $$;

create trigger validar_movimiento before insert or update on public.movimientos_socio for each row execute function app.validar_movimiento_socio();
create trigger control_anulacion before update on public.movimientos_socio for each row execute function app.control_anulacion();

create view public.v_cuenta_socios with (security_invoker = true) as
select
  m.id, m.empresa_id, m.socio_id, s.nombre as socio, m.entidad_id, en.nombre as entidad, m.fecha, m.tipo_id, t.nombre as tipo,
  m.concepto, m.comprobante, m.forma_pago, m.debe, m.haber, m.grupo_id, m.observaciones, m.estado, m.motivo_anulacion,
  case when m.estado = 'vigente' then
    sum(m.debe - m.haber) filter (where m.estado = 'vigente')
      over (partition by m.empresa_id, m.socio_id order by m.fecha, m.created_at, m.id rows unbounded preceding)
  end as saldo,
  m.created_at, pc.email as creado_por, m.anulado_at, pa.email as anulado_por
from public.movimientos_socio m
join public.socios s on s.id = m.socio_id
join public.entidades en on en.id = m.entidad_id
join public.tipos_movimiento_socio t on t.id = m.tipo_id
left join public.perfiles pc on pc.id = m.creado_por
left join public.perfiles pa on pa.id = m.anulado_por;

-- Saldos por empresa, socio y entidad (la tabla dinámica de la planilla).
create view public.v_saldos_socios with (security_invoker = true) as
select
  e.id as empresa_id, s.id as socio_id, s.nombre, s.activo, m.entidad_id, en.nombre as entidad,
  coalesce(sum(m.debe) filter (where m.estado = 'vigente'), 0) as total_debe,
  coalesce(sum(m.haber) filter (where m.estado = 'vigente'), 0) as total_haber,
  coalesce(sum(m.debe - m.haber) filter (where m.estado = 'vigente'), 0) as saldo,
  max(m.fecha) filter (where m.estado = 'vigente') as ultimo_movimiento
from public.socios s
cross join public.empresas e
left join public.movimientos_socio m on m.socio_id = s.id and m.empresa_id = e.id
left join public.entidades en on en.id = m.entidad_id
group by e.id, s.id, m.entidad_id, en.nombre;

-- =====================================================================
-- 2) Arrendamientos en TONELADAS (como la planilla de Gatto)
--    Contrato: ha × qq/ha ÷ 10 = t anuales · año contractual según inicio (ej. septiembre–agosto)
--    Cobro: fecha de emisión, fecha de cobro, t, precio por t, facturado, retención, transferencia recibida,
--    vía y año contractual al que se imputa.
-- =====================================================================
drop function if exists public.resumen_arrendamientos(uuid, int);
drop view if exists public.v_arrendamientos_por_anio, public.v_devengado_mensual;
drop table if exists public.cobros_arrendamiento, public.ajustes_devengamiento, public.contratos_arrendamiento cascade;

create table public.contratos_arrendamiento (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas,
  arrendatario_id uuid not null references public.arrendatarios,
  campo_id uuid not null references public.campos,
  lote text,
  superficie_ha numeric(12, 2) check (superficie_ha >= 0),
  qq_por_ha numeric(10, 2) check (qq_por_ha >= 0),
  toneladas_anuales numeric(14, 3) not null check (toneladas_anuales >= 0),
  cultivo_id uuid references public.cultivos,
  fecha_inicio date not null,
  fecha_fin date not null,
  condiciones text,
  activo boolean not null default true,
  creado_por uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now(),
  check (fecha_fin >= fecha_inicio)
);

create table public.ajustes_devengamiento (
  id uuid primary key default gen_random_uuid(),
  contrato_id uuid not null references public.contratos_arrendamiento,
  fecha date not null,
  toneladas numeric(14, 3) not null check (toneladas <> 0),
  concepto text not null,
  estado text not null default 'vigente' check (estado in ('vigente', 'anulado')),
  motivo_anulacion text,
  creado_por uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now(),
  anulado_por uuid references auth.users on delete set null,
  anulado_at timestamptz
);

create table public.cobros_arrendamiento (
  id uuid primary key default gen_random_uuid(),
  contrato_id uuid not null references public.contratos_arrendamiento,
  -- Año contractual que cancela (fecha de inicio de ese año de contrato).
  periodo_desde date not null,
  fecha date not null,
  fecha_cobro date,
  via_id smallint not null default 1 references public.vias,
  toneladas numeric(14, 3) not null check (toneladas > 0),
  precio_tn numeric(14, 2) not null check (precio_tn >= 0),
  importe_bruto numeric(14, 2) not null check (importe_bruto >= 0),
  alicuota_retencion numeric(6, 3) not null default 0 check (alicuota_retencion between 0 and 100),
  retencion_ganancias numeric(14, 2) not null default 0 check (retencion_ganancias >= 0),
  importe_neto numeric(14, 2) generated always as (importe_bruto - retencion_ganancias) stored,
  importe_recibido numeric(14, 2) check (importe_recibido >= 0),
  comprobante text,
  observaciones text,
  estado text not null default 'vigente' check (estado in ('vigente', 'anulado')),
  motivo_anulacion text,
  creado_por uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now(),
  anulado_por uuid references auth.users on delete set null,
  anulado_at timestamptz,
  check (retencion_ganancias <= importe_bruto)
);

create trigger control_anulacion before update on public.ajustes_devengamiento for each row execute function app.control_anulacion();
create trigger control_anulacion before update on public.cobros_arrendamiento for each row execute function app.control_anulacion();
create trigger validar_ejercicio before insert or update on public.ajustes_devengamiento for each row execute function app.validar_ejercicio_abierto();
create trigger validar_ejercicio before insert or update on public.cobros_arrendamiento for each row execute function app.validar_ejercicio_abierto();

-- Devengado mensual en toneladas: t anuales / 12, prorrateado por días en meses incompletos.
create view public.v_devengado_mensual with (security_invoker = true) as
select
  c.id as contrato_id, c.empresa_id, m.mes::date as mes,
  round(
    c.toneladas_anuales / 12
    * (least(c.fecha_fin, (m.mes + interval '1 month')::date - 1) - greatest(c.fecha_inicio, m.mes::date) + 1)
    / ((m.mes + interval '1 month')::date - m.mes::date),
    3
  ) as toneladas
from public.contratos_arrendamiento c
cross join lateral generate_series(date_trunc('month', c.fecha_inicio::timestamp), c.fecha_fin::timestamp, interval '1 month') as m(mes);

-- Años contractuales de cada contrato (ej. 01/09/2024–31/08/2025) con lo pactado y lo cobrado.
create view public.v_arrendamiento_periodos with (security_invoker = true) as
with periodos as (
  select c.id as contrato_id, c.empresa_id, c.toneladas_anuales,
         (c.fecha_inicio + make_interval(years => g.n))::date as desde,
         least(c.fecha_fin, (c.fecha_inicio + make_interval(years => g.n + 1))::date - 1) as hasta
  from public.contratos_arrendamiento c
  cross join lateral generate_series(0, extract(year from age(c.fecha_fin, c.fecha_inicio))::int) as g(n)
  where (c.fecha_inicio + make_interval(years => g.n))::date <= c.fecha_fin
)
select
  p.contrato_id, p.empresa_id, p.desde, p.hasta,
  extract(year from p.desde)::int || '/' || extract(year from p.hasta)::int as periodo,
  -- Un año incompleto al final del contrato se prorratea por días.
  round(p.toneladas_anuales * least(1, (p.hasta - p.desde + 1)::numeric / ((p.desde + interval '1 year')::date - p.desde)), 3) as pactado_t,
  coalesce(sum(k.toneladas) filter (where k.via_id = 1), 0) as cobrado_via1_t,
  coalesce(sum(k.toneladas) filter (where k.via_id = 2), 0) as cobrado_via2_t,
  coalesce(sum(k.toneladas), 0) as cobrado_t,
  coalesce(sum(k.importe_bruto), 0) as facturado,
  coalesce(sum(k.retencion_ganancias), 0) as retenciones,
  coalesce(sum(k.importe_neto), 0) as neto,
  coalesce(sum(k.importe_recibido), 0) as recibido,
  coalesce(sum(k.importe_bruto) filter (where k.fecha_cobro is null), 0) as facturado_sin_cobrar
from periodos p
left join public.cobros_arrendamiento k on k.contrato_id = p.contrato_id and k.periodo_desde = p.desde and k.estado = 'vigente'
group by p.contrato_id, p.empresa_id, p.desde, p.hasta, p.toneladas_anuales;

-- Resumen por contrato de un ejercicio calendario (01/01 al 31/12), en toneladas.
create function public.resumen_arrendamientos(p_empresa uuid, p_anio int)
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

create view public.v_arrendamientos_por_anio with (security_invoker = true) as
with movs as (
  select d.empresa_id, extract(year from d.mes)::int as anio, d.toneladas as devengado, 0::numeric as ajustes,
         0::numeric as cobrado_t, 0::numeric as bruto, 0::numeric as retenciones, 0::numeric as neto
  from public.v_devengado_mensual d
  union all
  select c.empresa_id, extract(year from j.fecha)::int, 0, j.toneladas, 0, 0, 0, 0
  from public.ajustes_devengamiento j join public.contratos_arrendamiento c on c.id = j.contrato_id
  where j.estado = 'vigente'
  union all
  select c.empresa_id, extract(year from k.fecha)::int, 0, 0, k.toneladas, k.importe_bruto, k.retencion_ganancias, k.importe_neto
  from public.cobros_arrendamiento k join public.contratos_arrendamiento c on c.id = k.contrato_id
  where k.estado = 'vigente'
)
select empresa_id, anio,
       sum(devengado) as devengado, sum(ajustes) as ajustes, sum(cobrado_t) as cobrado_t,
       sum(bruto) as cobrado_bruto, sum(retenciones) as retenciones, sum(neto) as cobrado_neto
from movs
group by empresa_id, anio;

-- =====================================================================
-- 3) Producción: lotes, siembra por campaña y rinde; datos de la carga en salidas
-- =====================================================================
create table public.lotes (
  id uuid primary key default gen_random_uuid(),
  campo_id uuid not null references public.campos,
  nombre text not null,
  superficie_ha numeric(12, 2) check (superficie_ha >= 0),
  activo boolean not null default true,
  unique (campo_id, nombre)
);

create table public.siembras (
  id uuid primary key default gen_random_uuid(),
  campania_id uuid not null references public.campanias,
  lote_id uuid not null references public.lotes,
  cultivo_id uuid not null references public.cultivos,
  superficie_ha numeric(12, 2) not null check (superficie_ha > 0),
  fecha_siembra date,
  observaciones text,
  unique (campania_id, lote_id, cultivo_id)
);

alter table public.operaciones_stock
  add column lote_id uuid references public.lotes,
  add column contraparte text,
  add column transportista text,
  add column localidad text;

drop view if exists public.v_movimientos_stock;
create view public.v_movimientos_stock with (security_invoker = true) as
select
  m.id, o.id as operacion_id, o.empresa_id, e.nombre as empresa, o.fecha, o.tipo, o.motivo,
  o.concepto, o.comprobante, o.observaciones, o.estado, o.motivo_anulacion,
  o.lote_id, l.nombre as lote, o.contraparte, o.transportista, o.localidad,
  m.silo_id, s.nombre as silo, s.cultivo_id, c.nombre as cultivo, s.campania_id, ca.nombre as campania,
  m.via_id, v.nombre as via, m.cantidad_kg,
  o.created_at, pc.email as creado_por, o.anulado_at, pa.email as anulado_por
from public.movimientos_stock m
join public.operaciones_stock o on o.id = m.operacion_id
join public.empresas e on e.id = o.empresa_id
join public.silos s on s.id = m.silo_id
join public.cultivos c on c.id = s.cultivo_id
join public.campanias ca on ca.id = s.campania_id
join public.vias v on v.id = m.via_id
left join public.lotes l on l.id = o.lote_id
left join public.perfiles pc on pc.id = o.creado_por
left join public.perfiles pa on pa.id = o.anulado_por;

-- Rinde por lote: kg cosechados (ingresos por cosecha del lote en silos de ese cultivo y campaña) / ha / 100.
create view public.v_produccion with (security_invoker = true) as
select
  si.id as siembra_id, si.campania_id, ca.nombre as campania, cp.empresa_id, e.nombre as empresa,
  cp.id as campo_id, cp.nombre as campo, l.id as lote_id, l.nombre as lote, si.cultivo_id, cu.nombre as cultivo,
  si.superficie_ha,
  coalesce(k.kg, 0) as kg,
  coalesce(k.kg_via1, 0) as kg_via1,
  coalesce(k.kg_via2, 0) as kg_via2,
  round(coalesce(k.kg, 0) / nullif(si.superficie_ha, 0) / 100, 2) as rinde_qq_ha
from public.siembras si
join public.lotes l on l.id = si.lote_id
join public.campos cp on cp.id = l.campo_id
join public.empresas e on e.id = cp.empresa_id
join public.campanias ca on ca.id = si.campania_id
join public.cultivos cu on cu.id = si.cultivo_id
left join lateral (
  select sum(m.cantidad_kg) as kg,
         sum(m.cantidad_kg) filter (where m.via_id = 1) as kg_via1,
         sum(m.cantidad_kg) filter (where m.via_id = 2) as kg_via2
  from public.operaciones_stock o
  join public.movimientos_stock m on m.operacion_id = o.id
  join public.silos s on s.id = m.silo_id
  where o.estado = 'vigente' and o.tipo = 'ingreso' and o.motivo = 'cosecha' and o.lote_id = si.lote_id
    and s.cultivo_id = si.cultivo_id and s.campania_id = si.campania_id
) k on true;

drop function if exists public.guardar_operacion_stock(uuid, uuid, date, text, text, text, text, text, jsonb);
create function public.guardar_operacion_stock(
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
-- Auditoría, índices, seguridad y datos estructurales de lo nuevo
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array['socios', 'entidades', 'tipos_movimiento_socio', 'movimientos_socio', 'contratos_arrendamiento',
                           'ajustes_devengamiento', 'cobros_arrendamiento', 'lotes', 'siembras'] loop
    execute format('create trigger auditar after insert or update or delete on public.%I for each row execute function app.auditar()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy lectura on public.%I for select to authenticated using ((select app.es_activo()))', t);
    execute format('create policy alta on public.%I for insert to authenticated with check ((select app.es_activo()))', t);
    execute format('create policy edicion on public.%I for update to authenticated using ((select app.es_activo())) with check ((select app.es_activo()))', t);
  end loop;
  foreach t in array array['socios', 'entidades', 'tipos_movimiento_socio', 'contratos_arrendamiento', 'lotes', 'siembras'] loop
    execute format('create policy baja on public.%I for delete to authenticated using ((select app.es_activo()))', t);
  end loop;
end $$;

grant select on all tables in schema public to authenticated;
grant insert, update, delete on public.socios, public.entidades, public.tipos_movimiento_socio, public.contratos_arrendamiento, public.lotes, public.siembras to authenticated;
grant insert, update on public.movimientos_socio, public.ajustes_devengamiento, public.cobros_arrendamiento to authenticated;
revoke all on all tables in schema public from anon;

revoke execute on function public.guardar_operacion_stock(uuid, uuid, date, text, text, text, text, text, jsonb, uuid, text, text, text) from public, anon;
revoke execute on function public.resumen_arrendamientos(uuid, int) from public, anon;
grant execute on function public.guardar_operacion_stock(uuid, uuid, date, text, text, text, text, text, jsonb, uuid, text, text, text) to authenticated;
grant execute on function public.resumen_arrendamientos(uuid, int) to authenticated;

create index on public.movimientos_socio (empresa_id, socio_id, fecha);
create index on public.movimientos_socio (socio_id);
create index on public.movimientos_socio (entidad_id);
create index on public.movimientos_socio (tipo_id);
create index on public.movimientos_socio (grupo_id);
create index on public.movimientos_socio (creado_por);
create index on public.movimientos_socio (anulado_por);
create index on public.entidades (empresa_id);
create index on public.contratos_arrendamiento (empresa_id);
create index on public.contratos_arrendamiento (arrendatario_id);
create index on public.contratos_arrendamiento (campo_id);
create index on public.contratos_arrendamiento (cultivo_id);
create index on public.contratos_arrendamiento (creado_por);
create index on public.ajustes_devengamiento (contrato_id, fecha);
create index on public.ajustes_devengamiento (creado_por);
create index on public.ajustes_devengamiento (anulado_por);
create index on public.cobros_arrendamiento (contrato_id, periodo_desde);
create index on public.cobros_arrendamiento (contrato_id, fecha);
create index on public.cobros_arrendamiento (via_id);
create index on public.cobros_arrendamiento (creado_por);
create index on public.cobros_arrendamiento (anulado_por);
create index on public.lotes (campo_id);
create index on public.siembras (lote_id);
create index on public.siembras (cultivo_id);
create index on public.operaciones_stock (lote_id);

insert into public.entidades (nombre, tipo, empresa_id)
select nombre, 'empresa', id from public.empresas;
insert into public.entidades (nombre, tipo) values ('Terceros', 'tercero');

insert into public.tipos_movimiento_socio (nombre, lado, signo, es_endoso, orden) values
  ('Facturación de servicios (monotributo)', 'debe', 1, false, 1),
  ('Nota de crédito', 'debe', -1, false, 2),
  ('Aporte de capital', 'debe', 1, false, 3),
  ('Préstamo del socio', 'debe', 1, false, 4),
  ('Cobro', 'haber', 1, false, 5),
  ('Retiro / devolución', 'haber', 1, false, 6),
  ('Endoso', 'haber', 1, true, 7),
  ('Otro concepto', 'libre', 1, false, 8);
