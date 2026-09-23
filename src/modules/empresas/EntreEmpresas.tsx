import { useState } from 'react'
import { ArrowLeftRight, Ban, FileDown, Link2, Pencil, Plus } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { mensajeError, supabase } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import type { MovimientoEmpresa, TipoMovimientoEmpresa } from '../../lib/db'
import { fecha, fechaHora, hoy, pesos, sumar } from '../../lib/format'
import { exportarCsv } from '../../lib/csv'
import { PageHeading } from '../../components/PageHeading'
import { Metric } from '../../components/Metric'
import { AnularModal, avisar, Cargando, Card, ErrorCarga, EstadoPill, Modal, Vacio } from '../../components/ui'

const TIPOS: Record<TipoMovimientoEmpresa, string> = {
  pago_por_cuenta: 'Pago por cuenta de la otra',
  prestamo: 'Préstamo',
  venta_grano: 'Venta / entrega de grano',
  servicio: 'Servicio prestado',
  devolucion: 'Devolución / cancelación',
  otro: 'Otro',
}

// Cuenta corriente entre las empresas del grupo. Cada movimiento dice quién puso la plata o el bien
// (acreedora) y quién queda debiendo (deudora). El saldo neto indica quién le debe a quién.
export function EntreEmpresas() {
  const { empresas } = useApp()
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [anulados, setAnulados] = useState(false)
  const [editando, setEditando] = useState<MovimientoEmpresa | 'nuevo' | null>(null)
  const [anulando, setAnulando] = useState<MovimientoEmpresa | null>(null)

  const { datos, error, cargando, recargar } = useDatos(async () => {
    const { data, error } = await supabase.from('v_movimientos_empresas').select('*').order('fecha').order('created_at')
    if (error) throw new Error(mensajeError(error))
    return data as MovimientoEmpresa[]
  }, [])

  if (error) return <ErrorCarga error={error} />
  if (cargando && !datos) return <Cargando />

  // Se muestra desde el punto de vista de la primera empresa (A) frente a la segunda (B).
  const [a, b] = empresas
  const signo = (m: MovimientoEmpresa) => (m.deudora_id === a?.id ? 1 : -1) // + = A le debe a B
  const todos = datos ?? []
  const vigentes = todos.filter((m) => m.estado === 'vigente')
  const saldo = sumar(vigentes, (m) => signo(m) * Number(m.importe))
  const textoSaldo = saldo > 0 ? `${a?.nombre} le debe a ${b?.nombre}` : saldo < 0 ? `${b?.nombre} le debe a ${a?.nombre}` : 'Sin saldo entre empresas'

  let acumulado = 0
  const conSaldo = todos.map((m) => {
    if (m.estado === 'vigente') acumulado += signo(m) * Number(m.importe)
    return { ...m, saldo: acumulado }
  })
  const filas = conSaldo.filter((m) => (anulados || m.estado === 'vigente') && (!desde || m.fecha >= desde) && (!hasta || m.fecha <= hasta)).reverse()

  const anular = async (motivo: string) => {
    const { error } = await supabase.from('movimientos_empresas').update({ estado: 'anulado', motivo_anulacion: motivo }).eq('id', anulando!.id)
    if (error) {
      avisar(mensajeError(error), 'error')
      return false
    }
    avisar('Movimiento anulado')
    recargar()
    return true
  }

  const exportar = () =>
    exportarCsv(
      'cuenta-entre-empresas',
      [
        { titulo: 'Fecha', valor: (m: (typeof filas)[number]) => fecha(m.fecha) },
        { titulo: 'Tipo', valor: (m) => TIPOS[m.tipo] },
        { titulo: 'Pagó / entregó', valor: (m) => m.acreedora },
        { titulo: 'Queda debiendo', valor: (m) => m.deudora },
        { titulo: 'Importe', valor: (m) => Number(m.importe) },
        { titulo: `Saldo (${a?.nombre} debe a ${b?.nombre})`, valor: (m) => m.saldo },
        { titulo: 'Concepto', valor: (m) => m.concepto },
        { titulo: 'Comprobante', valor: (m) => m.comprobante },
        { titulo: 'Origen', valor: (m) => (m.movimiento_socio_id ? 'Cuenta de socio' : 'Manual') },
        { titulo: 'Estado', valor: (m) => m.estado },
        { titulo: 'Motivo anulación', valor: (m) => m.motivo_anulacion },
      ],
      filas,
    )

  return (
    <>
      <PageHeading eyebrow="GRUPO" title="Cuenta entre empresas" sub="Lo que una empresa paga o entrega por cuenta de la otra, préstamos y devoluciones.">
        <button className="primary" onClick={() => setEditando('nuevo')}>
          <Plus size={18} />
          Nuevo movimiento
        </button>
      </PageHeading>

      <section className="metrics compact">
        <Metric icon={<ArrowLeftRight />} label="Saldo neto" value={pesos(Math.abs(saldo))} detail={textoSaldo} tone={saldo === 0 ? 'green' : 'amber'} />
        <Metric icon={<Link2 />} label="Generados desde cuentas de socios" value={String(vigentes.filter((m) => m.movimiento_socio_id).length)} detail="Pagos a socios hechos por la otra empresa" tone="blue" />
      </section>

      <div className="filters">
        <label className="filter-date">
          Desde
          <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
        </label>
        <label className="filter-date">
          Hasta
          <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </label>
        <label className="check inline">
          <input type="checkbox" checked={anulados} onChange={(e) => setAnulados(e.target.checked)} />
          Ver anulados
        </label>
        <button className="outline" onClick={exportar} disabled={!filas.length}>
          <FileDown size={16} />
          Exportar
        </button>
      </div>

      <Card
        titulo="Movimientos"
        detalle={`Saldo acumulado: positivo = ${a?.nombre} le debe a ${b?.nombre}. Los pagos a socios hechos por la otra empresa se generan solos desde la cuenta del socio.`}
        className="table-card"
      >
        {filas.length === 0 ? (
          <Vacio titulo="Sin movimientos entre empresas" />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Movimiento</th>
                  <th>Pagó / entregó → queda debiendo</th>
                  <th className="right">Importe</th>
                  <th className="right">Saldo</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filas.map((m) => (
                  <tr key={m.id} className={m.estado === 'anulado' ? 'anulada' : ''}>
                    <td className="nowrap">{fecha(m.fecha)}</td>
                    <td>
                      <b>{TIPOS[m.tipo]}</b> <EstadoPill estado={m.estado} />
                      {m.concepto && <small className="muted block">{m.concepto}</small>}
                      {m.comprobante && <small className="muted block">Comp.: {m.comprobante}</small>}
                      {m.movimiento_socio_id && <small className="muted block">Generado desde la cuenta del socio</small>}
                      {m.motivo_anulacion && <small className="muted block">Anulado: {m.motivo_anulacion}</small>}
                      <small className="muted block" title={fechaHora(m.created_at)}>
                        {m.creado_por_email}
                      </small>
                    </td>
                    <td>
                      {m.acreedora} → {m.deudora}
                    </td>
                    <td className="right num">{pesos(m.importe)}</td>
                    <td className="right num">
                      <b>{m.estado === 'vigente' ? pesos(m.saldo) : ''}</b>
                    </td>
                    <td className="row-actions">
                      {m.estado === 'vigente' && !m.movimiento_socio_id && (
                        <>
                          <button className="icon-button" title="Editar" onClick={() => setEditando(m)}>
                            <Pencil size={16} />
                          </button>
                          <button className="icon-button" title="Anular" onClick={() => setAnulando(m)}>
                            <Ban size={16} />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {editando && <MovimientoEmpresaModal existente={editando === 'nuevo' ? undefined : editando} onCerrar={() => setEditando(null)} onGuardado={recargar} />}
      {anulando && <AnularModal descripcion={`${TIPOS[anulando.tipo]} del ${fecha(anulando.fecha)} · ${pesos(anulando.importe)}`} onCerrar={() => setAnulando(null)} onAnular={anular} />}
    </>
  )
}

function MovimientoEmpresaModal({ existente, onCerrar, onGuardado }: { existente?: MovimientoEmpresa; onCerrar: () => void; onGuardado: () => void }) {
  const { empresas } = useApp()
  const [f, setF] = useState({
    fecha: existente?.fecha ?? hoy(),
    acreedora_id: existente?.acreedora_id ?? empresas[1]?.id ?? '',
    deudora_id: existente?.deudora_id ?? empresas[0]?.id ?? '',
    tipo: existente?.tipo ?? ('pago_por_cuenta' as TipoMovimientoEmpresa),
    importe: existente ? String(existente.importe) : '',
    concepto: existente?.concepto ?? '',
    comprobante: existente?.comprobante ?? '',
    observaciones: existente?.observaciones ?? '',
  })
  const set = (c: Partial<typeof f>) => setF((x) => ({ ...x, ...c }))

  const guardar = async () => {
    if (f.acreedora_id === f.deudora_id) {
      avisar('Elegí dos empresas distintas.', 'error')
      return false
    }
    if (!(Number(f.importe) > 0)) {
      avisar('El importe debe ser mayor a cero.', 'error')
      return false
    }
    const registro = { ...f, importe: Number(f.importe), concepto: f.concepto || null, comprobante: f.comprobante || null, observaciones: f.observaciones || null }
    const { error } = existente
      ? await supabase.from('movimientos_empresas').update(registro).eq('id', existente.id)
      : await supabase.from('movimientos_empresas').insert(registro)
    if (error) {
      avisar(mensajeError(error), 'error')
      return false
    }
    avisar(existente ? 'Movimiento actualizado' : 'Movimiento registrado')
    onGuardado()
  }

  const selector = (valor: string, onCambio: (v: string) => void) => (
    <select required value={valor} onChange={(e) => onCambio(e.target.value)}>
      {empresas.map((e) => (
        <option key={e.id} value={e.id}>
          {e.nombre}
        </option>
      ))}
    </select>
  )

  return (
    <Modal titulo={existente ? 'Editar movimiento entre empresas' : 'Nuevo movimiento entre empresas'} onCerrar={onCerrar} onGuardar={guardar}>
      <div className="form-grid">
        <label>
          Fecha *
          <input type="date" required value={f.fecha} onChange={(e) => set({ fecha: e.target.value })} />
        </label>
        <label>
          Tipo *
          <select value={f.tipo} onChange={(e) => set({ tipo: e.target.value as TipoMovimientoEmpresa })}>
            {Object.entries(TIPOS).map(([id, t]) => (
              <option key={id} value={id}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label>
          Pagó / entregó *{selector(f.acreedora_id, (v) => set({ acreedora_id: v }))}
          <small className="field-help">Queda como acreedora.</small>
        </label>
        <label>
          Queda debiendo *{selector(f.deudora_id, (v) => set({ deudora_id: v }))}
          <small className="field-help">En una devolución, es la que recibe el pago.</small>
        </label>
        <label>
          Importe ($) *
          <input type="number" min="0.01" step="0.01" required value={f.importe} onChange={(e) => set({ importe: e.target.value })} />
        </label>
        <label>
          Comprobante
          <input value={f.comprobante} onChange={(e) => set({ comprobante: e.target.value })} />
        </label>
      </div>
      <label className="full">
        Concepto
        <input value={f.concepto} onChange={(e) => set({ concepto: e.target.value })} />
      </label>
      <label className="full">
        Observaciones
        <textarea value={f.observaciones} onChange={(e) => set({ observaciones: e.target.value })} />
      </label>
    </Modal>
  )
}
