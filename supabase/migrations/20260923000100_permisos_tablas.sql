-- Permisos a nivel tabla para usuarios autenticados (las políticas RLS definen qué filas).
-- El proyecto no otorga privilegios por defecto a tablas nuevas.
grant select on all tables in schema public to authenticated;

grant insert, update, delete on
  public.campanias, public.cultivos, public.silos, public.socios, public.tipos_movimiento_socio,
  public.campos, public.arrendatarios, public.contratos_arrendamiento,
  public.ejercicios, public.parametros_retencion
to authenticated;

-- Movimientos: se anulan, nunca se borran.
grant insert, update on public.movimientos_socio, public.ajustes_devengamiento, public.cobros_arrendamiento to authenticated;

grant update on public.perfiles, public.vias to authenticated;
