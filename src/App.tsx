import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import './App.css'
import { configurado, supabase } from './lib/supabase'
import type { Perfil } from './lib/db'
import { AccesoPendiente, AuthScreen, NuevaContrasena, SinConfiguracion } from './components/AuthScreen'
import { AppShell } from './components/AppShell'
import { AppProvider } from './context/AppContext'
import { Avisos } from './components/ui'

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [listo, setListo] = useState(false)
  const [recuperando, setRecuperando] = useState(false)

  useEffect(() => {
    if (!configurado) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      if (!data.session) setListo(true)
    })
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((evento, nueva) => {
      if (evento === 'PASSWORD_RECOVERY') setRecuperando(true)
      setSession(nueva)
      if (!nueva) {
        setPerfil(null)
        setListo(true)
      }
    })
    return () => subscription.unsubscribe()
  }, [])

  const usuarioId = session?.user.id
  useEffect(() => {
    if (!usuarioId) return
    supabase
      .from('perfiles')
      .select('*')
      .eq('id', usuarioId)
      .single()
      .then(({ data }) => {
        setPerfil(data as Perfil | null)
        setListo(true)
      })
  }, [usuarioId])

  if (!configurado) return <SinConfiguracion />
  if (!listo) return <div className="loading-screen">Conectando con Torres Pasquini…</div>
  if (recuperando && session) return <NuevaContrasena onListo={() => setRecuperando(false)} />
  if (!session) return <AuthScreen />
  if (!perfil?.activo) return <AccesoPendiente email={session.user.email ?? ''} />

  return (
    <AppProvider perfil={perfil}>
      <AppShell />
      <Avisos />
    </AppProvider>
  )
}
