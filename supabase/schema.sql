-- Campo Claro · esquema inicial para Supabase (PostgreSQL)
create extension if not exists "uuid-ossp";
create table empresas (id uuid primary key default uuid_generate_v4(),nombre text not null unique,tipo text not null check(tipo in('sucesion','sociedad')),activa boolean not null default true,created_at timestamptz not null default now());
create table campanias (id uuid primary key default uuid_generate_v4(),nombre text not null unique,fecha_desde date not null,fecha_hasta date not null,activa boolean not null default true,check(fecha_hasta>=fecha_desde));
create table cultivos (id uuid primary key default uuid_generate_v4(),nombre text not null unique,activo boolean not null default true);
create table vias_comercializacion (id uuid primary key default uuid_generate_v4(),empresa_id uuid not null references empresas,nombre text not null,activa boolean not null default true,unique(empresa_id,nombre));
create table ubicaciones_stock (id uuid primary key default uuid_generate_v4(),empresa_id uuid not null references empresas,nombre text not null,tipo text not null,descripcion text,activa boolean not null default true);
create table depositos_grano (id uuid primary key default uuid_generate_v4(),empresa_id uuid not null references empresas,ubicacion_id uuid not null references ubicaciones_stock,cultivo_id uuid not null references cultivos,campania_id uuid not null references campanias,identificador text not null,activo boolean not null default true);
create table movimientos_stock (id uuid primary key default uuid_generate_v4(),empresa_id uuid not null references empresas,deposito_id uuid not null references depositos_grano,fecha date not null,tipo text not null check(tipo in('ingreso','salida','ajuste','reclasificacion','transferencia')),via_id uuid not null references vias_comercializacion,cantidad_kg numeric(14,3) not null check(cantidad_kg<>0),concepto text not null,observaciones text,estado text not null default 'vigente' check(estado in('vigente','anulado')),creado_por uuid references auth.users,created_at timestamptz not null default now(),anulado_por uuid references auth.users,anulado_at timestamptz);
create table socios (id uuid primary key default uuid_generate_v4(),empresa_id uuid not null references empresas,nombre text not null,cuit text,datos_contacto text,activo boolean not null default true);
create table tipos_movimiento_socio (id uuid primary key default uuid_generate_v4(),empresa_id uuid not null references empresas,nombre text not null,signo_por_defecto smallint not null check(signo_por_defecto in(-1,1)),activo boolean not null default true);
create table movimientos_socio (id uuid primary key default uuid_generate_v4(),socio_id uuid not null references socios,fecha date not null,tipo_id uuid references tipos_movimiento_socio,importe numeric(14,2) not null check(importe>=0),signo smallint not null check(signo in(-1,1)),concepto text not null,observaciones text,estado text not null default 'vigente',creado_por uuid references auth.users,created_at timestamptz not null default now());
create table campos (id uuid primary key default uuid_generate_v4(),empresa_id uuid not null references empresas,nombre text not null,ubicacion text,superficie_total numeric(12,2),activo boolean not null default true);
create table lotes (id uuid primary key default uuid_generate_v4(),campo_id uuid not null references campos,nombre text not null,superficie numeric(12,2));
create table arrendatarios (id uuid primary key default uuid_generate_v4(),empresa_id uuid not null references empresas,razon_social text not null,cuit text,contacto text,activo boolean not null default true);
create table ejercicios (id uuid primary key default uuid_generate_v4(),empresa_id uuid not null references empresas,anio integer not null,fecha_inicio date not null,fecha_fin date not null,estado text not null default 'abierto',unique(empresa_id,anio));
create table contratos_arrendamiento (id uuid primary key default uuid_generate_v4(),empresa_id uuid not null references empresas,arrendatario_id uuid not null references arrendatarios,campo_id uuid references campos,lote_id uuid references lotes,fecha_inicio date not null,fecha_fin date not null,superficie numeric(12,2),condiciones text,activo boolean not null default true,check(fecha_fin>=fecha_inicio));
create table condiciones_arrendamiento_ejercicio (id uuid primary key default uuid_generate_v4(),contrato_id uuid not null references contratos_arrendamiento,ejercicio_id uuid not null references ejercicios,quintales_pactados numeric(14,2) not null check(quintales_pactados>=0),regla_devengamiento text not null default 'manual',unique(contrato_id,ejercicio_id));
create table devengamientos_arrendamiento (id uuid primary key default uuid_generate_v4(),condicion_id uuid not null references condiciones_arrendamiento_ejercicio,fecha date not null,quintales numeric(14,2) not null check(quintales>=0),concepto text,estado text not null default 'vigente',created_at timestamptz not null default now());
create table cobros_arrendamiento (id uuid primary key default uuid_generate_v4(),condicion_id uuid not null references condiciones_arrendamiento_ejercicio,fecha date not null,quintales numeric(14,2) not null check(quintales>=0),concepto text,estado text not null default 'vigente',created_at timestamptz not null default now());
create table auditoria (id bigint generated always as identity primary key,usuario_id uuid references auth.users,tabla text not null,registro_id uuid not null,accion text not null,valores_anteriores jsonb,created_at timestamptz not null default now());
create view v_stock_actual as select d.empresa_id,d.id deposito_id,d.ubicacion_id,d.cultivo_id,d.campania_id,m.via_id,coalesce(sum(m.cantidad_kg) filter(where m.estado='vigente'),0) cantidad_kg from depositos_grano d left join movimientos_stock m on m.deposito_id=d.id group by d.empresa_id,d.id,d.ubicacion_id,d.cultivo_id,d.campania_id,m.via_id;
create view v_saldo_socios as select s.id socio_id,s.empresa_id,s.nombre,coalesce(sum(m.importe*m.signo) filter(where m.estado='vigente'),0) saldo from socios s left join movimientos_socio m on m.socio_id=s.id group by s.id,s.empresa_id,s.nombre;
alter view v_stock_actual set (security_invoker = true);
alter view v_saldo_socios set (security_invoker = true);

-- Datos de partida. Las vías siguen siendo editables desde Configuración.
insert into empresas (nombre,tipo) values ('Sucesión Indivisa','sucesion'),('Sol Negro','sociedad');
insert into campanias (nombre,fecha_desde,fecha_hasta) values ('2026/27','2026-07-01','2027-06-30');
insert into cultivos (nombre) values ('Soja'),('Maíz'),('Trigo');
insert into vias_comercializacion (empresa_id,nombre)
select id,'Comercial' from empresas union all select id,'Canje' from empresas;

-- El frontend solo puede acceder con una sesión autenticada.
alter table empresas enable row level security;
alter table campanias enable row level security;
alter table cultivos enable row level security;
alter table vias_comercializacion enable row level security;
alter table ubicaciones_stock enable row level security;
alter table depositos_grano enable row level security;
alter table movimientos_stock enable row level security;
alter table socios enable row level security;
alter table tipos_movimiento_socio enable row level security;
alter table movimientos_socio enable row level security;
alter table campos enable row level security;
alter table lotes enable row level security;
alter table arrendatarios enable row level security;
alter table ejercicios enable row level security;
alter table contratos_arrendamiento enable row level security;
alter table condiciones_arrendamiento_ejercicio enable row level security;
alter table devengamientos_arrendamiento enable row level security;
alter table cobros_arrendamiento enable row level security;
alter table auditoria enable row level security;

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on v_stock_actual, v_saldo_socios to authenticated;

do $$
declare t text;
begin
  foreach t in array array['empresas','campanias','cultivos','vias_comercializacion','ubicaciones_stock','depositos_grano','movimientos_stock','socios','tipos_movimiento_socio','movimientos_socio','campos','lotes','arrendatarios','ejercicios','contratos_arrendamiento','condiciones_arrendamiento_ejercicio','devengamientos_arrendamiento','cobros_arrendamiento']
  loop
    execute format('create policy authenticated_access on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;
create policy audit_read on auditoria for select to authenticated using (true);
revoke insert, update, delete on auditoria from authenticated;

-- Auditoría automática de altas, ediciones y bajas/anulaciones.
create or replace function public.registrar_auditoria() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into auditoria(usuario_id,tabla,registro_id,accion,valores_anteriores)
  values (auth.uid(),tg_table_name,case when tg_op = 'DELETE' then old.id else new.id end,tg_op,case when tg_op = 'INSERT' then null else to_jsonb(old) end);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
do $$
declare t text;
begin
  foreach t in array array['empresas','campanias','cultivos','vias_comercializacion','ubicaciones_stock','depositos_grano','movimientos_stock','socios','tipos_movimiento_socio','movimientos_socio','campos','lotes','arrendatarios','ejercicios','contratos_arrendamiento','condiciones_arrendamiento_ejercicio','devengamientos_arrendamiento','cobros_arrendamiento']
  loop
    execute format('create trigger audit_%I after insert or update or delete on public.%I for each row execute function public.registrar_auditoria()', t, t);
  end loop;
end $$;
