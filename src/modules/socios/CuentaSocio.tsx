import { useMemo, useState } from 'react'
import { ArrowLeft, Ban, FileDown, Pencil, Plus } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { mensajeError, supabase } from '../../lib/supabase'
import { navegar, useDatos } from '../../lib/hooks'
import type { MovimientoSocio, Socio, TipoMovimientoSocio } from '../../lib/db'
import { fecha, fechaHora, pesos, sumar } from '../../lib/format'
import { exportarCsv } from '../../lib/csv'
import { PageHeading } from '../../components/PageHeading'
import { AnularModal, avisar, Cargando, Card, ErrorCarga, EstadoPill, Vacio } from '../../components/ui'
import { MovimientoSocioModal } from './MovimientoSocioModal'
import { textoSaldo } from './Socios'

export function CuentaSocio({ socioId }: { socioId: string }) {
  const { empresa } = useApp()
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [tipo, setTipo] = useState('')
  const [anulados, setAnulados] = useState(false)
  const [editando, setEditando] = useState<MovimientoSocio | 'nuevo' | null>(null)
  const [anulando, setAnulando] = useState<MovimientoSocio | null>(null)

  const { datos, error, cargando, recargar } = useDatos(async () => {
    const [s, m, t] = await Promise.all([
      supabase.from('socios').select('*').eq('id', socioId).single(),
      supabase.from('v_cuenta_socios').select('*').eq('socio_id', socioId).order('fecha').order('created_at').order('id'),
      supabase.from('tipos_movimiento_socio').select('*').order('orden'),
    ])
    if (s.error) throw new Error(mensajeError(s.error))
    if (m.error) throw new Error(mensajeError(m.error))
    return { socio: s.data as Socio, movimientos: m.data as MovimientoSocio[], tipos: (t.data as TipoMovimientoSocio[]) ?? [] }
  }, [socioId])

  const todos = useMemo(() => datos?.movimientos ?? [], [datos])
  const vigentes = todos.filter((m) => m.estado === 'vigente')
  // Saldo anterior al período filtrado.
  const saldoAnterior = desde ? sumar(vigentes.filter((m) => m.fecha < desde), (m) => Number(m.haber) - Number(m.debe)) : 0
  const filas = todos.filter((m) => (anulados || m.estado === 'vigente') && (!desde || m.fecha >= desde) && (!hasta || m.fecha <= hasta) && (!tipo || m.tipo_id === tipo))
  const filasVigentes = filas.filter((m) => m.estado === 'vigente')
  const saldoActual = sumar(vigentes, (m) => Number(m.haber) - Number(m.debe))

  const anular = async (motivo: string) => {
    const { error } = await supabase.from('movimientos_socio').update({ estado: 'anulado', motivo_anulacion: motivo }).eq('id', anulando!.id)
    if (error) {
      avisar(mensajeError(error), 'error')
      return false
    }
    avisar('Movimiento anulado')
    recargar()
    return true
  }

  if (error) return <ErrorCarga error={error} />
  if (cargando && !datos) return <Cargando />
  if (!datos || !empresa) return null

  const exportar = () =>
    exportarCsv(
      `cuenta-corriente-${datos.socio.nombre}`,
      [
        { titulo: 'Fecha', valor: (m: MovimientoSocio) => fecha(m.fecha) },
        { titulo: 'Tipo', valor: (m) => m.tipo },
        { titulo: 'Concepto', valor: (m) => m.concepto },
        { titulo: 'Comprobante', valor: (m) => m.comprobante },
        { titulo: 'Debe', valor: (m) => Number(m.debe) || null },
        { titulo: 'Haber', valor: (m) => Number(m.haber) || null },
        { titulo: 'Saldo', valor: (m) => (m.saldo === null ? null : Number(m.saldo)) },
        { titulo: 'Observaciones', valor: (m) => m.observaciones },
        { titulo: 'Estado', valor: (m) => m.estado },
        { titulo: 'Motivo anulación', valor: (m) => m.motivo_anulacion },
        { titulo: 'Cargado por', valor: (m) => m.creado_por },
      ],
      filas,
    )

  return (
    <>
      <button className="text-button back" onClick={() => navegar('socios')}>
        <ArrowLeft size={16} />
        Volver a saldos
      </button>
      <PageHeading eyebrow={`CUENTA CORRIENTE · ${empresa.nombre.toUpperCase()}`} title={datos.socio.nombre} sub={`${datos.socio.cuit ? `CUIT ${datos.socio.cuit} · ` : ''}Saldo actual ${pesos(saldoActual)} (${textoSaldo(saldoActual)})`}>
        <button className="primary" onClick={() => setEditando('nuevo')}>
          <Plus size={18} />
          Nuevo movimiento
        </button>
      </PageHeading>

      <div className="filters">
        <label className="filter-date">
          Desde
          <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
        </label>
        <label className="filter-date">
          Hasta
          <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </label>
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo">
          <option value="">Todos los conceptos</option>
          {datos.tipos.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre}
            </option>
          ))}
        </select>
        <label className="check inline">
          <input type="checkbox" checked={anulados} onChange={(e) => setAnulados(e.target.checked)} />
          Ver anulados
        </label>
        <button className="outline" onClick={exportar} disabled={!filas.length}>
          <FileDown size={16} />
          Exportar
        </button>
      </div>

      <Card titulo="Movimientos" detalle="El saldo acumulado considera todos los movimientos vigentes, en orden de fecha." className="table-card">
        {filas.length === 0 ? (
          <Vacio titulo="Sin movimientos para los filtros elegidos" />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Concepto</th>
                  <th className="right">Debe</th>
                  <th className="right">Haber</th>
                  <th className="right">Saldo</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {desde && (
                  <tr className="saldo-anterior">
                    <td>{fecha(desde)}</td>
                    <td colSpan={3}>Saldo anterior</td>
                    <td className="right num">{pesos(saldoAnterior)}</td>
                    <td />
                  </tr>
                )}
                {filas.map((m) => (
                  <tr key={m.id} className={m.estado === 'anulado' ? 'anulada' : ''}>
                    <td className="nowrap">{fecha(m.fecha)}</td>
                    <td>
                      <b>{m.tipo}</b> <EstadoPill estado={m.estado} />
                      {m.concepto && <small className="muted block">{m.concepto}</small>}
                      {m.comprobante && <small className="muted block">Comp.: {m.comprobante}</small>}
                      {m.observaciones && <small className="muted block">{m.observaciones}</small>}
                      {m.motivo_anulacion && <small className="muted block">Anulado: {m.motivo_anulacion}</small>}
                      <small className="muted block" title={fechaHora(m.created_at)}>
                        {m.creado_por}
                      </small>
                    </td>
                    <td className="right num">{Number(m.debe) ? pesos(m.debe) : ''}</td>
                    <td className="right num">{Number(m.haber) ? pesos(m.haber) : ''}</td>
                    <td className="right num">
                      <b>{m.saldo === null ? '' : pesos(m.saldo)}</b>
                    </td>
                    <td className="row-actions">
                      {m.estado === 'vigente' && (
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
              <tfoot>
                <tr>
                  <td colSpan={2}>Totales del período</td>
                  <td className="right num">{pesos(sumar(filasVigentes, (m) => m.debe))}</td>
                  <td className="right num">{pesos(sumar(filasVigentes, (m) => m.haber))}</td>
                  <td className="right num">{pesos(saldoAnterior + sumar(filasVigentes, (m) => Number(m.haber) - Number(m.debe)))}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      {editando && (
        <MovimientoSocioModal
          empresaId={empresa.id}
          socioId={socioId}
          existente={editando === 'nuevo' ? undefined : editando}
          onCerrar={() => setEditando(null)}
          onGuardado={recargar}
        />
      )}
      {anulando && <AnularModal descripcion={`${anulando.tipo} del ${fecha(anulando.fecha)}`} onCerrar={() => setAnulando(null)} onAnular={anular} />}
    </>
  )
}
