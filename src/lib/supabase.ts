import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

// Permite navegar la interfaz con datos de demostración hasta recibir credenciales.
export const supabase = url && publishableKey ? createClient(url, publishableKey) : null
