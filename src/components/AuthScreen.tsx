import { useState, type FormEvent, type ReactNode } from 'react'
import { Logo, NOMBRE_APP } from './Logo'
import { mensajeError, supabase } from '../lib/supabase'

type Modo = 'login' | 'registro' | 'recuperar'

function AuthCard({ titulo, sub, children }: { titulo: string; sub: string; children: ReactNode }) {
  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand">
          <div className="brand-mark">
            <Logo size={34} />
          </div>
          <p className="auth-name">{NOMBRE_APP}</p>
        </div>
        <h1>{titulo}</h1>
        <p className="sub">{sub}</p>
        {children}
      </section>
    </main>
  )
}

export function AuthScreen() {
  const [modo, setModo] = useState<Modo>('login')
  const [mensaje, setMensaje] = useState('')
  const [enviando, setEnviando] = useState(false)

  const enviar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const email = String(form.get('email')).trim()
    const password = String(form.get('password') ?? '')
    setEnviando(true)
    setMensaje('')
    if (modo === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setMensaje(error.message === 'Invalid login credentials' ? 'Correo o contraseña incorrectos.' : mensajeError(error))
    } else if (modo === 'registro') {
      const nombre = String(form.get('nombre')).trim()
      const { error } = await supabase.auth.signUp({ email, password, options: { data: { nombre }, emailRedirectTo: window.location.origin } })
      setMensaje(error ? mensajeError(error) : 'Solicitud enviada. Confirmá tu correo con el enlace que te enviamos; después el estudio contable habilitará tu acceso.')
    } else {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
      setMensaje(error ? mensajeError(error) : 'Si el correo está registrado, vas a recibir un enlace para crear una nueva contraseña.')
    }
    setEnviando(false)
  }

  const cambiar = (m: Modo) => {
    setModo(m)
    setMensaje('')
  }

  const textos = {
    login: ['Ingresar a la gestión', 'Usá tu cuenta autorizada para continuar.', 'Ingresar'],
    registro: ['Solicitar acceso', 'El estudio contable habilitará tu cuenta antes del primer ingreso.', 'Enviar solicitud'],
    recuperar: ['Recuperar contraseña', 'Te enviaremos un enlace a tu correo.', 'Enviar enlace'],
  }[modo]

  return (
    <AuthCard titulo={textos[0]} sub={textos[1]}>
      <form onSubmit={enviar}>
        {modo === 'registro' && (
          <label>
            Nombre y apellido
            <input name="nombre" required autoComplete="name" />
          </label>
        )}
        <label>
          Correo electrónico
          <input name="email" type="email" required autoComplete="email" />
        </label>
        {modo !== 'recuperar' && (
          <label>
            Contraseña
            <input name="password" type="password" minLength={8} required autoComplete={modo === 'login' ? 'current-password' : 'new-password'} />
          </label>
        )}
        {mensaje && <p className="auth-message">{mensaje}</p>}
        <button className="primary" type="submit" disabled={enviando}>
          {enviando ? 'Enviando…' : textos[2]}
        </button>
      </form>
      <div className="auth-links">
        {modo !== 'login' && (
          <button className="text-button" onClick={() => cambiar('login')}>
            Ya tengo una cuenta
          </button>
        )}
        {modo === 'login' && (
          <>
            <button className="text-button" onClick={() => cambiar('registro')}>
              Solicitar acceso
            </button>
            <button className="text-button" onClick={() => cambiar('recuperar')}>
              Olvidé mi contraseña
            </button>
          </>
        )}
      </div>
    </AuthCard>
  )
}

export function NuevaContrasena({ onListo }: { onListo: () => void }) {
  const [mensaje, setMensaje] = useState('')
  const enviar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const password = String(new FormData(e.currentTarget).get('password'))
    const { error } = await supabase.auth.updateUser({ password })
    if (error) setMensaje(mensajeError(error))
    else onListo()
  }
  return (
    <AuthCard titulo="Nueva contraseña" sub="Elegí una contraseña de al menos 8 caracteres.">
      <form onSubmit={enviar}>
        <label>
          Contraseña nueva
          <input name="password" type="password" minLength={8} required autoComplete="new-password" />
        </label>
        {mensaje && <p className="auth-message">{mensaje}</p>}
        <button className="primary" type="submit">
          Guardar contraseña
        </button>
      </form>
    </AuthCard>
  )
}

export function AccesoPendiente({ email }: { email: string }) {
  return (
    <AuthCard titulo="Acceso pendiente" sub={`La cuenta ${email} todavía no fue habilitada por el estudio contable. Cuando la habiliten vas a poder ingresar.`}>
      <div className="auth-links">
        <button className="text-button" onClick={() => window.location.reload()}>
          Volver a verificar
        </button>
        <button className="text-button" onClick={() => supabase.auth.signOut()}>
          Cerrar sesión
        </button>
      </div>
    </AuthCard>
  )
}

export function SinConfiguracion() {
  return (
    <AuthCard titulo="Falta configuración" sub="Definí VITE_SUPABASE_URL y VITE_SUPABASE_PUBLISHABLE_KEY (ver README).">
      <span />
    </AuthCard>
  )
}
