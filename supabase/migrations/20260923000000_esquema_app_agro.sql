-- App Agro · esquema de base de datos (Supabase / PostgreSQL)
--
-- Convenciones:
--   * Cantidades de grano en kg (numeric exacto). La interfaz muestra toneladas.
--   * Los movimientos no se borran: se anulan con motivo (estado = 'anulado').
--   * Toda alta, edición o anulación queda en public.auditoria (quién, cuándo, antes/después).
--   * Acceso: solo usuarios con perfil activo. Rol 'estudio' (estudio contable) o 'cliente'.

-- Reemplaza el esquema preliminar (sin datos de negocio cargados).
drop view if exists public.v_stock_actual, public.v_saldo_socios;
drop table if exists public.auditoria, public.cobros_arrendamiento, public.devengamientos_arrendamiento,
  public.condiciones_arrendamiento_ejercicio, public.contratos_arrendamiento, public.ejercicios,
  public.arrendatarios, public.lotes, public.campos, public.movimientos_socio, public.tipos_movimiento_socio,
  public.socios, public.movimientos_stock, public.depositos_grano, public.ubicaciones_stock,
  public.vias_comercializacion, public.cultivos, public.campanias, public.empresas cascade;
drop function if exists public.registrar_auditoria();

-- Esquema privado (no expuesto por la API) para funciones internas.
create schema if not exists app;
grant usage on schema app to authenticated;

-- =====================================================================
-- Usuarios y permisos
-- =====================================================================
create table public.perfiles (
  id uuid primary key references auth.users on delete cascade,
  email text not null,
  nombre text,
  rol text not null default 'cliente' check (rol in ('estudio', 'cliente')),
  activo boolean not null default false,
  created_at timestamptz not null default now()
);

create function app.es_activo() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and activo)
$$;

create function app.es_estudio() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and activo and rol = 'estudio')
$$;

-- Cada cuenta nueva queda pendiente hasta que el estudio la habilite.
create function app.crear_perfil() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfiles (id, email, nombre) values (new.id, new.email, new.raw_user_meta_data ->> 'nombre');
  return new;
end $$;

create trigger al_crear_usuario after insert on auth.users for each row execute function app.crear_perfil();

-- =====================================================================
-- Catálogos generales
-- =====================================================================
create table public.empresas (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  nombre text not null,
  usa_socios boolean not null default false,
  usa_arrendamientos boolean not null default false
);

-- Exactamente dos vías, compartidas por ambas empresas; solo se edita el nombre.
create table public.vias (
  id smallint primary key check (id in (1, 2)),
  nombre text not null unique check (trim(nombre) <> '')
);

create table public.campanias (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  fecha_desde date not null,
  fecha_hasta date not null,
  activa boolean not null default true,
  check (fecha_hasta >= fecha_desde)
);

create table public.cultivos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  activo boolean not null default true
);

-- =====================================================================
-- Existencias de granos
-- =====================================================================
create table public.silos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas,
  nombre text not null,
  tipo text not null check (tipo in ('silo_bolsa', 'silo_planta', 'planta_terceros', 'otro')),
  cultivo_id uuid not null references public.cultivos,
  campania_id uuid not null references public.campanias,
  ubicacion text,
  observaciones text,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (empresa_id, nombre)
);

-- Cabecera de cada operación. Sus líneas (movimientos_stock) se cargan y anulan juntas.
create table public.operaciones_stock (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas,
  fecha date not null,
  tipo text not null check (tipo in ('ingreso', 'salida', 'reclasificacion', 'transferencia', 'ajuste')),
  motivo text not null check (motivo in ('cosecha', 'compra', 'venta', 'consumo', 'reclasificacion', 'transferencia', 'ajuste', 'otro')),
  concepto text,
  comprobante text,
  observaciones text,
  estado text not null default 'vigente' check (estado in ('vigente', 'anulado')),
  motivo_anulacion text,
  creado_por uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now(),
  anulado_por uuid references auth.users on delete set null,
  anulado_at timestamptz
);

-- Cantidad con signo: positiva entra, negativa sale.
create table public.movimientos_stock (
  id uuid primary key default gen_random_uuid(),
  operacion_id uuid not null references public.operaciones_stock on delete cascade,
  silo_id uuid not null references public.silos,
  via_id smallint not null references public.vias,
  cantidad_kg numeric(14, 3) not null check (cantidad_kg <> 0)
);

-- =====================================================================
-- Cuentas corrientes de socios (Sol Negro)
-- Saldo = Haber - Debe. Positivo: la sociedad le debe al socio.
-- =====================================================================
create table public.socios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas,
  nombre text not null,
  cuit text,
  email text,
  telefono text,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.tipos_movimiento_socio (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  lado text not null check (lado in ('debe', 'haber', 'libre')),
  orden smallint not null default 0,
  activo boolean not null default true
);

create table public.movimientos_socio (
  id uuid primary key default gen_random_uuid(),
  socio_id uuid not null references public.socios,
  fecha date not null,
  tipo_id uuid not null references public.tipos_movimiento_socio,
  concepto text,
  comprobante text,
  debe numeric(14, 2) not null default 0 check (debe >= 0),
  haber numeric(14, 2) not null default 0 check (haber >= 0),
  observaciones text,
  estado text not null default 'vigente' check (estado in ('vigente', 'anulado')),
  motivo_anulacion text,
  creado_por uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now(),
  anulado_por uuid references auth.users on delete set null,
  anulado_at timestamptz,
  check ((debe > 0) <> (haber > 0))
);

-- =====================================================================
-- Arrendamientos (Sucesión) · ejercicio anual al 31/12 · devengado mensual
-- =====================================================================
create table public.campos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas,
  nombre text not null,
  ubicacion text,
  superficie_ha numeric(12, 2) check (superficie_ha >= 0),
  activo boolean not null default true
);

create table public.arrendatarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas,
  razon_social text not null,
  cuit text,
  contacto text,
  activo boolean not null default true
);

create table public.contratos_arrendamiento (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas,
  arrendatario_id uuid not null references public.arrendatarios,
  campo_id uuid not null references public.campos,
  lote text,
  superficie_ha numeric(12, 2) check (superficie_ha >= 0),
  cultivo_id uuid references public.cultivos,
  quintales_anuales numeric(14, 2) not null check (quintales_anuales >= 0),
  fecha_inicio date not null,
  fecha_fin date not null,
  condiciones text,
  activo boolean not null default true,
  creado_por uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now(),
  check (fecha_fin >= fecha_inicio)
);

-- Correcciones manuales al devengado automático (positivas o negativas).
create table public.ajustes_devengamiento (
  id uuid primary key default gen_random_uuid(),
  contrato_id uuid not null references public.contratos_arrendamiento,
  fecha date not null,
  quintales numeric(14, 2) not null check (quintales <> 0),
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
  fecha date not null,
  quintales numeric(14, 2) not null check (quintales > 0),
  precio_qq numeric(14, 2) not null check (precio_qq >= 0),
  importe_bruto numeric(14, 2) not null check (importe_bruto >= 0),
  alicuota_retencion numeric(6, 3) not null default 0 check (alicuota_retencion between 0 and 100),
  retencion_ganancias numeric(14, 2) not null default 0 check (retencion_ganancias >= 0),
  importe_neto numeric(14, 2) generated always as (importe_bruto - retencion_ganancias) stored,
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

-- Solo existen filas para ejercicios cerrados o reabiertos; sin fila = abierto.
create table public.ejercicios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas,
  anio integer not null check (anio between 2000 and 2100),
  estado text not null default 'cerrado' check (estado in ('abierto', 'cerrado')),
  actualizado_por uuid default auth.uid() references auth.users on delete set null,
  updated_at timestamptz not null default now(),
  unique (empresa_id, anio)
);

-- Retención de Ganancias RG 830 (arrendamiento de inmuebles rurales). La carga el estudio.
create table public.parametros_retencion (
  id uuid primary key default gen_random_uuid(),
  vigencia_desde date not null unique,
  alicuota numeric(6, 3) not null check (alicuota between 0 and 100),
  minimo_no_sujeto numeric(14, 2) not null default 0 check (minimo_no_sujeto >= 0),
  observaciones text
);

-- =====================================================================
-- Auditoría
-- =====================================================================
create table public.auditoria (
  id bigint generated always as identity primary key,
  usuario_id uuid references auth.users on delete set null,
  tabla text not null,
  registro_id text not null,
  accion text not null,
  antes jsonb,
  despues jsonb,
  created_at timestamptz not null default now()
);

create function app.auditar() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.auditoria (usuario_id, tabla, registro_id, accion, antes, despues)
  values (
    auth.uid(), tg_table_name,
    case when tg_op = 'DELETE' then old.id::text else new.id::text end,
    tg_op,
    case when tg_op = 'INSERT' then null else to_jsonb(old) end,
    case when tg_op = 'DELETE' then null else to_jsonb(new) end
  );
  return null;
end $$;

-- =====================================================================
-- Reglas de negocio
-- =====================================================================

-- Anulación: exige motivo, registra quién/cuándo y bloquea cambios posteriores.
create function app.control_anulacion() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.estado = 'anulado' then
    raise exception 'El registro está anulado y no se puede modificar';
  end if;
  if new.estado = 'anulado' then
    if coalesce(trim(new.motivo_anulacion), '') = '' then
      raise exception 'Indicá el motivo de la anulación';
    end if;
    new.anulado_por := auth.uid();
    new.anulado_at := now();
  end if;
  new.creado_por := old.creado_por;
  new.created_at := old.created_at;
  return new;
end $$;

-- El tipo de movimiento define si va al Debe o al Haber.
create function app.validar_movimiento_socio() returns trigger language plpgsql set search_path = '' as $$
declare
  v_lado text;
  v_nombre text;
begin
  select lado, nombre into v_lado, v_nombre from public.tipos_movimiento_socio where id = new.tipo_id;
  if v_lado = 'debe' and new.haber > 0 then
    raise exception '"%" se registra en el Debe', v_nombre;
  elsif v_lado = 'haber' and new.debe > 0 then
    raise exception '"%" se registra en el Haber', v_nombre;
  end if;
  return new;
end $$;

-- No se pueden cargar ni modificar cobros/ajustes de un ejercicio cerrado.
create function app.validar_ejercicio_abierto() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid;
  v_anios int[];
  v_anio int;
begin
  select empresa_id into v_empresa from public.contratos_arrendamiento where id = new.contrato_id;
  v_anios := array[extract(year from new.fecha)::int];
  if tg_op = 'UPDATE' then
    v_anios := v_anios || extract(year from old.fecha)::int;
  end if;
  select anio into v_anio from public.ejercicios
  where empresa_id = v_empresa and estado = 'cerrado' and anio = any (v_anios) limit 1;
  if found then
    raise exception 'El ejercicio % está cerrado', v_anio;
  end if;
  return new;
end $$;

create function app.validar_stock_no_negativo(p_empresa uuid) returns void language plpgsql set search_path = '' as $$
declare
  v_silo text;
  v_via text;
begin
  select s.nombre, v.nombre into v_silo, v_via
  from public.movimientos_stock m
  join public.operaciones_stock o on o.id = m.operacion_id
  join public.silos s on s.id = m.silo_id
  join public.vias v on v.id = m.via_id
  where o.estado = 'vigente' and o.empresa_id = p_empresa
  group by s.nombre, v.nombre
  having sum(m.cantidad_kg) < 0
  limit 1;
  if found then
    raise exception 'La operación deja stock negativo en % · %', v_silo, v_via;
  end if;
end $$;

-- Alta o edición atómica de una operación de stock con todas sus líneas.
-- p_lineas: [{"silo_id": uuid, "via_id": 1|2, "cantidad_kg": número con signo}, ...]
create function public.guardar_operacion_stock(
  p_id uuid, p_empresa_id uuid, p_fecha date, p_tipo text, p_motivo text,
  p_concepto text, p_comprobante text, p_observaciones text, p_lineas jsonb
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
    insert into public.operaciones_stock (empresa_id, fecha, tipo, motivo, concepto, comprobante, observaciones)
    values (p_empresa_id, p_fecha, p_tipo, p_motivo, p_concepto, p_comprobante, p_observaciones)
    returning id into v_id;
  else
    select id into v_id from public.operaciones_stock
    where id = p_id and empresa_id = p_empresa_id and estado = 'vigente' for update;
    if v_id is null then
      raise exception 'La operación no existe o está anulada';
    end if;
    update public.operaciones_stock
    set fecha = p_fecha, tipo = p_tipo, motivo = p_motivo, concepto = p_concepto,
        comprobante = p_comprobante, observaciones = p_observaciones
    where id = v_id;
    delete from public.movimientos_stock where operacion_id = v_id;
  end if;

  insert into public.movimientos_stock (operacion_id, silo_id, via_id, cantidad_kg)
  select v_id, silo_id, via_id, cantidad_kg from _lineas;

  perform app.validar_stock_no_negativo(p_empresa_id);
  return v_id;
end $$;

create function public.anular_operacion_stock(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid;
begin
  if not app.es_activo() then
    raise exception 'Usuario no autorizado';
  end if;
  update public.operaciones_stock set estado = 'anulado', motivo_anulacion = p_motivo
  where id = p_id returning empresa_id into v_empresa;
  if v_empresa is null then
    raise exception 'La operación no existe';
  end if;
  perform app.validar_stock_no_negativo(v_empresa);
end $$;

-- =====================================================================
-- Vistas e informes
-- =====================================================================

-- Stock actual por silo y vía (incluye combinaciones en cero).
create view public.v_stock with (security_invoker = true) as
select
  s.id as silo_id, s.empresa_id, e.nombre as empresa, s.nombre as silo, s.tipo, s.ubicacion, s.activo,
  s.cultivo_id, c.nombre as cultivo, s.campania_id, ca.nombre as campania,
  v.id as via_id, v.nombre as via,
  coalesce((
    select sum(m.cantidad_kg)
    from public.movimientos_stock m join public.operaciones_stock o on o.id = m.operacion_id
    where o.estado = 'vigente' and m.silo_id = s.id and m.via_id = v.id
  ), 0) as kg
from public.silos s
join public.empresas e on e.id = s.empresa_id
join public.cultivos c on c.id = s.cultivo_id
join public.campanias ca on ca.id = s.campania_id
cross join public.vias v;

-- Historial de movimientos de stock (una fila por línea).
create view public.v_movimientos_stock with (security_invoker = true) as
select
  m.id, o.id as operacion_id, o.empresa_id, e.nombre as empresa, o.fecha, o.tipo, o.motivo,
  o.concepto, o.comprobante, o.observaciones, o.estado, o.motivo_anulacion,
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
left join public.perfiles pc on pc.id = o.creado_por
left join public.perfiles pa on pa.id = o.anulado_por;

-- Cuenta corriente con saldo acumulado (Haber - Debe) en orden cronológico.
create view public.v_cuenta_socios with (security_invoker = true) as
select
  m.id, m.socio_id, s.nombre as socio, s.empresa_id, m.fecha, m.tipo_id, t.nombre as tipo,
  m.concepto, m.comprobante, m.debe, m.haber, m.observaciones, m.estado, m.motivo_anulacion,
  case when m.estado = 'vigente' then
    sum(m.haber - m.debe) filter (where m.estado = 'vigente')
      over (partition by m.socio_id order by m.fecha, m.created_at, m.id rows unbounded preceding)
  end as saldo,
  m.created_at, pc.email as creado_por, m.anulado_at, pa.email as anulado_por
from public.movimientos_socio m
join public.socios s on s.id = m.socio_id
join public.tipos_movimiento_socio t on t.id = m.tipo_id
left join public.perfiles pc on pc.id = m.creado_por
left join public.perfiles pa on pa.id = m.anulado_por;

create view public.v_saldos_socios with (security_invoker = true) as
select
  s.id as socio_id, s.empresa_id, s.nombre, s.cuit, s.activo,
  coalesce(sum(m.debe) filter (where m.estado = 'vigente'), 0) as total_debe,
  coalesce(sum(m.haber) filter (where m.estado = 'vigente'), 0) as total_haber,
  coalesce(sum(m.haber - m.debe) filter (where m.estado = 'vigente'), 0) as saldo,
  max(m.fecha) filter (where m.estado = 'vigente') as ultimo_movimiento
from public.socios s
left join public.movimientos_socio m on m.socio_id = s.id
group by s.id;

-- Devengado mensual: quintales anuales / 12, prorrateado por días en meses incompletos.
create view public.v_devengado_mensual with (security_invoker = true) as
select
  c.id as contrato_id, c.empresa_id, m.mes::date as mes,
  round(
    c.quintales_anuales / 12
    * (least(c.fecha_fin, (m.mes + interval '1 month')::date - 1) - greatest(c.fecha_inicio, m.mes::date) + 1)
    / ((m.mes + interval '1 month')::date - m.mes::date),
    2
  ) as quintales
from public.contratos_arrendamiento c
cross join lateral generate_series(date_trunc('month', c.fecha_inicio::timestamp), c.fecha_fin::timestamp, interval '1 month') as m(mes);

-- Resumen por contrato de un ejercicio (01/01 al 31/12).
-- El pendiente se calcula con lo devengado hasta el mes en curso (o todo el año si ya terminó).
create function public.resumen_arrendamientos(p_empresa uuid, p_anio int)
returns table (
  contrato_id uuid, arrendatario text, campo text, lote text, cultivo text, quintales_anuales numeric,
  fecha_inicio date, fecha_fin date, activo boolean,
  saldo_anterior numeric, devengado_ejercicio numeric, devengado_a_la_fecha numeric, ajustes numeric,
  cobrado_qq numeric, cobrado_bruto numeric, retenciones numeric, cobrado_neto numeric, pendiente numeric
) language sql stable security invoker set search_path = '' as $$
  with lim as (
    select make_date(p_anio, 1, 1) as desde,
           make_date(p_anio, 12, 31) as hasta,
           least(make_date(p_anio, 12, 31), (date_trunc('month', current_date) + interval '1 month')::date - 1) as corte
  ),
  base as (
    select
      c.id, a.razon_social, ca.nombre as campo, c.lote, cu.nombre as cultivo, c.quintales_anuales,
      c.fecha_inicio, c.fecha_fin, c.activo,
      (select coalesce(sum(d.quintales), 0) from public.v_devengado_mensual d where d.contrato_id = c.id and d.mes < lim.desde)
        + (select coalesce(sum(j.quintales), 0) from public.ajustes_devengamiento j where j.contrato_id = c.id and j.estado = 'vigente' and j.fecha < lim.desde)
        - (select coalesce(sum(k.quintales), 0) from public.cobros_arrendamiento k where k.contrato_id = c.id and k.estado = 'vigente' and k.fecha < lim.desde)
        as saldo_anterior,
      (select coalesce(sum(d.quintales), 0) from public.v_devengado_mensual d where d.contrato_id = c.id and d.mes between lim.desde and lim.hasta) as dev_ej,
      (select coalesce(sum(d.quintales), 0) from public.v_devengado_mensual d where d.contrato_id = c.id and d.mes between lim.desde and lim.corte) as dev_fecha,
      (select coalesce(sum(j.quintales), 0) from public.ajustes_devengamiento j where j.contrato_id = c.id and j.estado = 'vigente' and j.fecha between lim.desde and lim.hasta) as aj,
      k.qq, k.bruto, k.ret, k.neto
    from public.contratos_arrendamiento c
    cross join lim
    join public.arrendatarios a on a.id = c.arrendatario_id
    join public.campos ca on ca.id = c.campo_id
    left join public.cultivos cu on cu.id = c.cultivo_id
    left join lateral (
      select coalesce(sum(quintales), 0) as qq, coalesce(sum(importe_bruto), 0) as bruto,
             coalesce(sum(retencion_ganancias), 0) as ret, coalesce(sum(importe_neto), 0) as neto
      from public.cobros_arrendamiento
      where contrato_id = c.id and estado = 'vigente' and fecha between lim.desde and lim.hasta
    ) k on true
    where c.empresa_id = p_empresa
      and c.fecha_inicio <= lim.hasta
  )
  select id, razon_social, campo, lote, cultivo, quintales_anuales, fecha_inicio, fecha_fin, activo,
         saldo_anterior, dev_ej, dev_fecha, aj, qq, bruto, ret, neto,
         saldo_anterior + dev_fecha + aj - qq
  from base
  order by razon_social, campo;
$$;

-- Totales por ejercicio para comparar años.
create view public.v_arrendamientos_por_anio with (security_invoker = true) as
with movs as (
  select d.empresa_id, extract(year from d.mes)::int as anio, d.quintales as devengado, 0::numeric as ajustes,
         0::numeric as cobrado_qq, 0::numeric as bruto, 0::numeric as retenciones, 0::numeric as neto
  from public.v_devengado_mensual d
  union all
  select c.empresa_id, extract(year from j.fecha)::int, 0, j.quintales, 0, 0, 0, 0
  from public.ajustes_devengamiento j join public.contratos_arrendamiento c on c.id = j.contrato_id
  where j.estado = 'vigente'
  union all
  select c.empresa_id, extract(year from k.fecha)::int, 0, 0, k.quintales, k.importe_bruto, k.retencion_ganancias, k.importe_neto
  from public.cobros_arrendamiento k join public.contratos_arrendamiento c on c.id = k.contrato_id
  where k.estado = 'vigente'
)
select empresa_id, anio,
       sum(devengado) as devengado, sum(ajustes) as ajustes, sum(cobrado_qq) as cobrado_qq,
       sum(bruto) as cobrado_bruto, sum(retenciones) as retenciones, sum(neto) as cobrado_neto
from movs
group by empresa_id, anio;

-- =====================================================================
-- Triggers
-- =====================================================================
create trigger control_anulacion before update on public.operaciones_stock for each row execute function app.control_anulacion();
create trigger control_anulacion before update on public.movimientos_socio for each row execute function app.control_anulacion();
create trigger control_anulacion before update on public.ajustes_devengamiento for each row execute function app.control_anulacion();
create trigger control_anulacion before update on public.cobros_arrendamiento for each row execute function app.control_anulacion();

create trigger validar_movimiento before insert or update on public.movimientos_socio for each row execute function app.validar_movimiento_socio();
create trigger validar_ejercicio before insert or update on public.ajustes_devengamiento for each row execute function app.validar_ejercicio_abierto();
create trigger validar_ejercicio before insert or update on public.cobros_arrendamiento for each row execute function app.validar_ejercicio_abierto();

do $$
declare t text;
begin
  foreach t in array array[
    'perfiles', 'empresas', 'vias', 'campanias', 'cultivos', 'silos', 'operaciones_stock', 'movimientos_stock',
    'socios', 'tipos_movimiento_socio', 'movimientos_socio', 'campos', 'arrendatarios', 'contratos_arrendamiento',
    'ajustes_devengamiento', 'cobros_arrendamiento', 'ejercicios', 'parametros_retencion'
  ] loop
    execute format('create trigger auditar after insert or update or delete on public.%I for each row execute function app.auditar()', t);
  end loop;
end $$;

-- =====================================================================
-- Índices
-- =====================================================================
create index on public.silos (empresa_id);
create index on public.silos (cultivo_id);
create index on public.silos (campania_id);
create index on public.operaciones_stock (empresa_id, fecha);
create index on public.operaciones_stock (creado_por);
create index on public.operaciones_stock (anulado_por);
create index on public.movimientos_stock (operacion_id);
create index on public.movimientos_stock (silo_id, via_id);
create index on public.movimientos_stock (via_id);
create index on public.socios (empresa_id);
create index on public.movimientos_socio (socio_id, fecha);
create index on public.movimientos_socio (tipo_id);
create index on public.movimientos_socio (creado_por);
create index on public.movimientos_socio (anulado_por);
create index on public.campos (empresa_id);
create index on public.arrendatarios (empresa_id);
create index on public.contratos_arrendamiento (empresa_id);
create index on public.contratos_arrendamiento (arrendatario_id);
create index on public.contratos_arrendamiento (campo_id);
create index on public.contratos_arrendamiento (cultivo_id);
create index on public.contratos_arrendamiento (creado_por);
create index on public.ajustes_devengamiento (contrato_id, fecha);
create index on public.ajustes_devengamiento (creado_por);
create index on public.ajustes_devengamiento (anulado_por);
create index on public.cobros_arrendamiento (contrato_id, fecha);
create index on public.cobros_arrendamiento (creado_por);
create index on public.cobros_arrendamiento (anulado_por);
create index on public.ejercicios (actualizado_por);
create index on public.auditoria (tabla, registro_id);
create index on public.auditoria (usuario_id);

-- =====================================================================
-- Seguridad (RLS)
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array[
    'perfiles', 'empresas', 'vias', 'campanias', 'cultivos', 'silos', 'operaciones_stock', 'movimientos_stock',
    'socios', 'tipos_movimiento_socio', 'movimientos_socio', 'campos', 'arrendatarios', 'contratos_arrendamiento',
    'ajustes_devengamiento', 'cobros_arrendamiento', 'ejercicios', 'parametros_retencion', 'auditoria'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy lectura on public.%I for select to authenticated using ((select app.es_activo()))', t);
  end loop;

  -- Catálogos: alta, edición y baja (la baja falla si el registro está en uso).
  foreach t in array array['campanias', 'cultivos', 'silos', 'socios', 'tipos_movimiento_socio', 'campos', 'arrendatarios', 'contratos_arrendamiento'] loop
    execute format('create policy alta on public.%I for insert to authenticated with check ((select app.es_activo()))', t);
    execute format('create policy edicion on public.%I for update to authenticated using ((select app.es_activo())) with check ((select app.es_activo()))', t);
    execute format('create policy baja on public.%I for delete to authenticated using ((select app.es_activo()))', t);
  end loop;

  -- Movimientos: alta y edición/anulación, nunca borrado.
  foreach t in array array['movimientos_socio', 'ajustes_devengamiento', 'cobros_arrendamiento'] loop
    execute format('create policy alta on public.%I for insert to authenticated with check ((select app.es_activo()))', t);
    execute format('create policy edicion on public.%I for update to authenticated using ((select app.es_activo())) with check ((select app.es_activo()))', t);
  end loop;

  -- Solo el estudio contable.
  foreach t in array array['ejercicios', 'parametros_retencion'] loop
    execute format('create policy alta on public.%I for insert to authenticated with check ((select app.es_estudio()))', t);
    execute format('create policy edicion on public.%I for update to authenticated using ((select app.es_estudio())) with check ((select app.es_estudio()))', t);
    execute format('create policy baja on public.%I for delete to authenticated using ((select app.es_estudio()))', t);
  end loop;
end $$;

-- Cada usuario ve su propio perfil aunque esté pendiente de habilitación.
create policy propio on public.perfiles for select to authenticated using (id = (select auth.uid()));
create policy gestion on public.perfiles for update to authenticated
  using ((select app.es_estudio())) with check ((select app.es_estudio()));
create policy edicion on public.vias for update to authenticated
  using ((select app.es_activo())) with check ((select app.es_activo()));

-- Operaciones de stock solo mediante las funciones que validan (sin escritura directa).
revoke all on all tables in schema public from anon;
revoke insert, update, delete on public.operaciones_stock, public.movimientos_stock, public.auditoria from authenticated;

revoke execute on all functions in schema app from public, anon;
grant execute on function app.es_activo(), app.es_estudio() to authenticated;

revoke execute on function public.guardar_operacion_stock(uuid, uuid, date, text, text, text, text, text, jsonb) from public, anon;
revoke execute on function public.anular_operacion_stock(uuid, text) from public, anon;
revoke execute on function public.resumen_arrendamientos(uuid, int) from public, anon;
grant execute on function public.guardar_operacion_stock(uuid, uuid, date, text, text, text, text, text, jsonb) to authenticated;
grant execute on function public.anular_operacion_stock(uuid, text) to authenticated;
grant execute on function public.resumen_arrendamientos(uuid, int) to authenticated;

revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

-- =====================================================================
-- Datos estructurales (el resto lo carga el cliente)
-- =====================================================================
insert into public.empresas (codigo, nombre, usa_socios, usa_arrendamientos) values
  ('sucesion', 'Sucesión Indivisa', false, true),
  ('solnegro', 'Sol Negro', true, false);

insert into public.vias (id, nombre) values (1, 'Vía 1'), (2, 'Vía 2');

insert into public.tipos_movimiento_socio (nombre, lado, orden) values
  ('Facturación de servicios (monotributo)', 'haber', 1),
  ('Aporte de capital', 'haber', 2),
  ('Préstamo del socio', 'haber', 3),
  ('Cobro del socio', 'debe', 4),
  ('Retiro / devolución', 'debe', 5),
  ('Otro concepto', 'libre', 6);
