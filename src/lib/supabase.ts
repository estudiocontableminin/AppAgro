import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const configurado = Boolean(url && publishableKey)

export const supabase = createClient(url || 'http://localhost', publishableKey || 'sin-configurar')

// Traduce errores de la base a mensajes entendibles para el usuario.
export function mensajeError(error: { message?: string; code?: string } | null | undefined): string {
  if (!error) return ''
  if (error.code === '23503') return 'No se puede eliminar: el registro está en uso en otros datos. Podés marcarlo como inactivo.'
  if (error.code === '23505') return 'Ya existe un registro con ese nombre.'
  if (error.code === '23514') return 'Algún dato no cumple las validaciones (revisá fechas e importes).'
  if (error.code === '42501') return 'No tenés permisos para esta acción.'
  return error.message ?? 'Ocurrió un error inesperado.'
}
