import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import './App.css'
import { supabase } from './lib/supabase'
import { AuthScreen } from './components/AuthScreen'
import { AppShell } from './components/AppShell'

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  // Sin credenciales de Supabase la app arranca directo en modo demostración.
  const [ready, setReady] = useState(!supabase)

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => subscription.unsubscribe()
  }, [])

  if (!ready) return <div className="loading-screen">Conectando con App Agro…</div>
  if (supabase && !session) return <AuthScreen />
  return <AppShell onSignOut={() => supabase?.auth.signOut()} />
}
