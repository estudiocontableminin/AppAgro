import { useState, type FormEvent } from 'react'
import { Sprout } from 'lucide-react'
import { supabase } from '../lib/supabase'

export function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [message, setMessage] = useState('')
  const login = mode === 'login'

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!supabase) return
    const form = new FormData(e.currentTarget)
    const email = String(form.get('email'))
    const password = String(form.get('password'))
    const result = login
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password })
    if (result.error) setMessage(result.error.message)
    else setMessage(login ? 'Acceso correcto.' : 'Revisá tu correo para confirmar la cuenta y luego iniciá sesión.')
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="brand-mark">
          <Sprout size={26} />
        </div>
        <p className="eyebrow">APP AGRO</p>
        <h1>{login ? 'Ingresar a la gestión' : 'Crear acceso inicial'}</h1>
        <p className="sub">{login ? 'Usá tu cuenta autorizada para continuar.' : 'Creá la primera cuenta administradora de la aplicación.'}</p>
        <form onSubmit={submit}>
          <label>
            Correo electrónico
            <input name="email" type="email" required autoComplete="email" />
          </label>
          <label>
            Contraseña
            <input name="password" type="password" minLength={8} required autoComplete={login ? 'current-password' : 'new-password'} />
          </label>
          {message && <p className="auth-message">{message}</p>}
          <button className="primary" type="submit">
            {login ? 'Ingresar' : 'Crear cuenta'}
          </button>
        </form>
        <button
          className="text-button auth-switch"
          onClick={() => {
            setMode(login ? 'register' : 'login')
            setMessage('')
          }}
        >
          {login ? '¿Primera vez? Crear cuenta' : 'Ya tengo una cuenta'}
        </button>
      </section>
    </main>
  )
}
