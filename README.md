# Torres Pasquini · Gestión agropecuaria

Gestión agropecuaria para **Sucesión Indivisa** y **Sol Negro**: existencias de granos por silo y vía, cuentas corrientes de socios y arrendamientos en quintales por ejercicio anual.

## Módulos

| Módulo | Empresas | Qué hace |
|---|---|---|
| Existencias | Ambas + consolidado | Silos, ingresos/salidas, reclasificación entre vías, transferencias, ajustes. Stock por silo, cultivo, empresa y vía, con consolidado de ambas vías. |
| Cuentas corrientes | Ambas | Debe (facturado) / Haber (cobrado) / saldo por socio y entidad. Saldo = Debe − Haber (positivo: la empresa le debe al socio). |
| Arrendamientos | Sucesión | Contratos en qq/año, devengado mensual automático, cobros con precio, importe y retención RG 830, liquidado y cobrado por separado, pendiente de liquidar con arrastre, cierre de ejercicio y comparativo anual. |
| Configuración | — | Vías (renombrables), campañas, cultivos, conceptos de socios, parámetros RG 830, usuarios y auditoría. |

## Accesos

- **Estudio contable** y **Cliente**. Ambos cargan y consultan datos.
- Solo el estudio habilita usuarios, asigna roles, carga los parámetros de retención y cierra/reabre ejercicios.
- Las personas se registran con "Solicitar acceso" y quedan pendientes hasta que el estudio las habilita.
- Los movimientos no se borran: se anulan con motivo. Todo cambio queda en la auditoría.

## Base de datos (Supabase)

El esquema está en `supabase/migrations/` (aplicar en orden). Reglas importantes que viven en la base:

- El stock no puede quedar negativo en ningún silo/vía.
- Las operaciones de stock se guardan con `guardar_operacion_stock` (todas sus líneas juntas) y se anulan con `anular_operacion_stock`.
- En un ejercicio cerrado no se cargan ni modifican liquidaciones ni ajustes; sí se registra el cobro posterior de lo ya liquidado.
- Un contrato con cobros de años anteriores no cambia lo pactado ni la fecha de inicio: se acorta y se carga uno nuevo.
- Cada silo tiene un solo cultivo y campaña; no se transfiere entre distintos.

## Desarrollo

1. Copiá `.env.example` como `.env.local` y completá `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`.
2. `npm install` y `npm run dev`.

## Publicación (Cloudflare Workers)

`npm run build` y luego `npx wrangler deploy` (configuración en `wrangler.toml`). Las variables `VITE_SUPABASE_*` deben estar definidas al momento del build.

En Supabase → Authentication → URL Configuration, el **Site URL** tiene que ser la dirección publicada (https://torres-pasquini.sistemas-estudiominin.workers.dev) y en **Redirect URLs** tienen que estar esa dirección y `http://localhost:5173`. Si no, los mails de alta y de recuperar contraseña llevan a `localhost:3000`.

Nunca publiques una clave `service_role` / secreta en el frontend.
