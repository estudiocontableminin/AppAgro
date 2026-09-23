# Campo Claro

Aplicación de gestión agropecuaria para Sucesión Indivisa y Sol Negro.

## Desarrollo

1. Copiá `.env.example` como `.env.local` y completá las credenciales de Supabase.
2. Ejecutá `supabase/schema.sql` en el SQL Editor de Supabase.
3. Ejecutá `npm run dev`.

## Cloudflare Pages

- Framework preset: Vite
- Build command: `npm run build`
- Build output directory: `dist`
- Variables: `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`

Nunca publiques una clave `service_role` en Cloudflare Pages ni en el frontend.
