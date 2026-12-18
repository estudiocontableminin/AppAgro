import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CheckCircle2, Inbox, TriangleAlert, X } from 'lucide-react'

// ---------- Avisos flotantes ----------
type Aviso = { id: number; texto: string; tipo: 'ok' | 'error' }

export function avisar(texto: string, tipo: Aviso['tipo'] = 'ok') {
  window.dispatchEvent(new CustomEvent<Omit<Aviso, 'id'>>('torrespasquini:aviso', { detail: { texto, tipo } }))
}

export function Avisos() {
  const [avisos, setAvisos] = useState<Aviso[]>([])
  useEffect(() => {
    const alAvisar = (e: Event) => {
      const { texto, tipo } = (e as CustomEvent<Omit<Aviso, 'id'>>).detail
      const id = Date.now() + Math.random()
      setAvisos((a) => [...a, { id, texto, tipo }])
      setTimeout(() => setAvisos((a) => a.filter((x) => x.id !== id)), tipo === 'error' ? 8000 : 3500)
    }
    window.addEventListener('torrespasquini:aviso', alAvisar)
    return () => window.removeEventListener('torrespasquini:aviso', alAvisar)
  }, [])
  return (
    <div className="toasts" role="status">
      {avisos.map((a) => (
        <div key={a.id} className={`toast ${a.tipo}`}>
          {a.tipo === 'ok' ? <CheckCircle2 size={17} /> : <TriangleAlert size={17} />}
          <span>{a.texto}</span>
          <button onClick={() => setAvisos((x) => x.filter((y) => y.id !== a.id))} aria-label="Cerrar">
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  )
}

// ---------- Modal con formulario ----------
type ModalProps = {
  titulo: string
  subtitulo?: string
  onCerrar: () => void
  onGuardar: () => Promise<boolean | void> | boolean | void
  textoGuardar?: string
  ancho?: 'normal' | 'ancho'
  peligro?: boolean
  children: ReactNode
}

export function Modal({ titulo, subtitulo, onCerrar, onGuardar, textoGuardar = 'Guardar', ancho = 'normal', peligro, children }: ModalProps) {
  const [guardando, setGuardando] = useState(false)
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setGuardando(true)
    try {
      const ok = await onGuardar()
      if (ok !== false) onCerrar()
    } finally {
      setGuardando(false)
    }
  }
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <form className={`modal ${ancho}`} onSubmit={enviar}>
        <div className="modal-head">
          <div>
            <h2>{titulo}</h2>
            {subtitulo && <p>{subtitulo}</p>}
          </div>
          <button type="button" className="icon-button" onClick={onCerrar} aria-label="Cerrar">
            <X />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        <div className="modal-actions">
          <button type="button" className="outline" onClick={onCerrar}>
            Cancelar
          </button>
          <button className={peligro ? 'danger' : 'primary'} type="submit" disabled={guardando}>
            {guardando ? 'Guardando…' : textoGuardar}
          </button>
        </div>
      </form>
    </div>
  )
}

// ---------- Anulación con motivo ----------
export function AnularModal({ descripcion, onCerrar, onAnular }: { descripcion: string; onCerrar: () => void; onAnular: (motivo: string) => Promise<boolean> }) {
  const [motivo, setMotivo] = useState('')
  return (
    <Modal titulo="Anular registro" subtitulo={descripcion} onCerrar={onCerrar} onGuardar={() => onAnular(motivo.trim())} textoGuardar="Anular" peligro>
      <p className="hint">El registro no se borra: queda marcado como anulado, con tu usuario, la fecha y el motivo.</p>
      <label className="full">
        Motivo de la anulación
        <textarea required value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: cargado por error, duplicado…" />
      </label>
    </Modal>
  )
}

// ---------- Pestañas ----------
export function Tabs<T extends string>({ items, activo, onCambiar }: { items: [T, string][]; activo: T; onCambiar: (t: T) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  // En pantallas angostas las pestañas se deslizan: lleva la activa a la vista.
  useEffect(() => {
    const cont = ref.current
    const tab = cont?.querySelector<HTMLElement>('.tab.active')
    if (cont && tab) cont.scrollLeft = tab.offsetLeft - (cont.clientWidth - tab.offsetWidth) / 2
  }, [activo])
  return (
    <div className="tabs" role="tablist" ref={ref}>
      {items.map(([id, texto]) => (
        <button key={id} role="tab" aria-selected={activo === id} className={activo === id ? 'tab active' : 'tab'} onClick={() => onCambiar(id)}>
          {texto}
        </button>
      ))}
    </div>
  )
}

// ---------- Estados ----------
export function Vacio({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Inbox size={28} />
      <b>{titulo}</b>
      {children && <span>{children}</span>}
    </div>
  )
}

export function Cargando() {
  return <div className="empty">Cargando…</div>
}

export function ErrorCarga({ error }: { error: string }) {
  return <div className="error-box">No se pudieron cargar los datos: {error}</div>
}

export function EstadoPill({ estado }: { estado: string }) {
  return estado === 'anulado' ? <span className="pill anulado">Anulado</span> : null
}

export function Card({ titulo, detalle, acciones, children, className = '' }: { titulo?: string; detalle?: string; acciones?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`card ${className}`}>
      {(titulo || acciones) && (
        <div className="card-head">
          <div>
            {titulo && <h2>{titulo}</h2>}
            {detalle && <p>{detalle}</p>}
          </div>
          {acciones && <div className="card-actions">{acciones}</div>}
        </div>
      )}
      {children}
    </div>
  )
}
