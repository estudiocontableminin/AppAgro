-- Unifica las políticas de lectura de perfiles (propio o usuario activo) en una sola.
drop policy lectura on public.perfiles;
drop policy propio on public.perfiles;
create policy lectura on public.perfiles for select to authenticated
  using (id = (select auth.uid()) or (select app.es_activo()));
