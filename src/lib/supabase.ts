import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const configurado = Boolean(url && publishableKey)

export const supabase = createClient(url || 'http://localhost', publishableKey || 'sin-configurar')

// La API entrega como máximo 1.000 filas por consulta: trae todas, de a páginas.
// `consulta` tiene que armar una consulta nueva cada vez, con un orden estable (que termine en id).
const PAGINA = 1000
type Pagina = PromiseLike<{ data: unknown[] | null; error: { message?: string; code?: string } | null }>
export async function traerTodo<T>(consulta: () => { range: (desde: number, hasta: number) => Pagina }): Promise<T[]> {
  const filas: T[] = []
  for (;;) {
    const { data, error } = await consulta().range(filas.length, filas.length + PAGINA - 1)
    if (error) throw new Error(mensajeError(error))
    filas.push(...((data ?? []) as T[]))
    if ((data?.length ?? 0) < PAGINA) return filas
  }
}

// Traduce errores de la base a mensajes entendibles para el usuario.
export function mensajeError(error: { message?: string; code?: string } | null | undefined): string {
  if (!error) return ''
  if (error.code === '23503') return 'No se puede eliminar: el registro está en uso en otros datos. Podés marcarlo como inactivo.'
  if (error.code === '23505') return 'Ya existe un registro con esos datos.'
  if (error.code === '23514') return 'Algún dato no cumple las validaciones (revisá fechas e importes).'
  if (error.code === '42501') return 'No tenés permisos para esta acción.'
  return error.message ?? 'Ocurrió un error inesperado.'
}
