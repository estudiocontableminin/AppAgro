import { useState } from 'react'
import { ArrowLeft, Ban, FileDown, Pencil, Plus } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { mensajeError, supabase } from '../../lib/supabase'
import { navegar, useDatos } from '../../lib/hooks'
import type { MovimientoSocio, Socio, TipoMovimientoSocio } from '../../lib/db'
import { fecha, fechaHora, MESES, pesos, sumar } from '../../lib/format'
import { exportarCsv } from '../../lib/csv'
import { PageHeading } from '../../components/PageHeading'
import { AnularModal, avisar, Cargando, Card, ErrorCarga, EstadoPill, Tabs, Vacio } from '../../components/ui'
import { MovimientoSocioModal } from './MovimientoSocioModal'
import { FORMAS_PAGO, textoSaldo } from './saldo'

type Resumen = { clave: string; debe: number; haber: number }

function resumir(movs: MovimientoSocio[], clave: (m: MovimientoSocio) => string): Resumen[] {
  const r = new Map<string, Resumen>()
  for (const m of movs) {
    const k = clave(m)
    const x = r.get(k) ?? { clave: k, debe: 0, haber: 0 }
    x.debe += Number(m.debe)
    x.haber += Number(m.haber)
    r.set(k, x)
  }
  return [...r.values()]
}

export function CuentaSocio({ socioId }: { socioId: string }) {
  const { empresa, empresas } = useApp()
  // La cuenta es por empresa: en la vista consolidada se elige cuál ver.
  const [empresaElegida, setEmpresaElegida] = useState(empresas[0]?.id ?? '')
  const empresaId = empresa?.id ?? empresaElegida
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [tipo, setTipo] = useState('')
  const [entidad, setEntidad] = useState('')
  const [anulados, setAnulados] = useState(false)
  const [editando, setEditando] = useState<MovimientoSocio | 'nuevo' | null>(null)
  const [anulando, setAnulando] = useState<MovimientoSocio | null>(null)

  const { datos, error, cargando, recargar } = useDatos(async () => {
    const [s, m, t] = await Promise.all([
      supabase.from('socios').select('*').eq('id', socioId).single(),
      supabase.from('v_cuenta_socios').select('*').eq('socio_id', socioId).eq('empresa_id', empresaId).order('fecha').order('created_at').order('id'),
      supabase.from('tipos_movimiento_socio').select('*').order('orden'),
    ])
    if (s.error) throw new Error(mensajeError(s.error))
    if (m.error) throw new Error(mensajeError(m.error))
    return { socio: s.data as Socio, movimientos: m.data as MovimientoSocio[], tipos: (t.data as TipoMovimientoSocio[]) ?? [] }
  }, [socioId, empresaId])

  if (error) return <ErrorCarga error={error} />
  if (cargando && !datos) return <Cargando />
  if (!datos) return null

  const todos = datos.movimientos
  const vigentes = todos.filter((m) => m.estado === 'vigente')
  const entidades = [...new Set(todos.map((m) => m.entidad))].sort()
  const saldoAnterior = desde ? sumar(vigentes.filter((m) => m.fecha < desde), (m) => Number(m.debe) - Number(m.haber)) : 0
  const filas = todos.filter(
    (m) => (anulados || m.estado === 'vigente') && (!desde || m.fecha >= desde) && (!hasta || m.fecha <= hasta) && (!tipo || m.tipo_id === tipo) && (!entidad || m.entidad === entidad),
  )
  const filasVigentes = filas.filter((m) => m.estado === 'vigente')
  const saldoActual = sumar(vigentes, (m) => Number(m.debe) - Number(m.haber))
  const nombreEmpresa = empresas.find((e) => e.id === empresaId)?.nombre ?? ''

  const anular = async (motivo: string) => {
    const m = anulando!
    // Un endoso se anula completo (sus dos líneas).
    const q = supabase.from('movimientos_socio').update({ estado: 'anulado', motivo_anulacion: motivo })
    const { error } = m.grupo_id ? await q.eq('grupo_id', m.grupo_id) : await q.eq('id', m.id)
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
      `cuenta-corriente-${datos.socio.nombre}-${nombreEmpresa}`,
      [
        { titulo: 'Fecha', valor: (m: MovimientoSocio) => fecha(m.fecha) },
        { titulo: 'Tipo', valor: (m) => m.tipo },
        { titulo: 'Entidad', valor: (m) => m.entidad },
        { titulo: 'Concepto', valor: (m) => m.concepto },
        { titulo: 'Comprobante', valor: (m) => m.comprobante },
        { titulo: 'Forma de pago', valor: (m) => (m.forma_pago ? FORMAS_PAGO[m.forma_pago] : '') },
        { titulo: 'Pagado por', valor: (m) => m.pagado_por },
        { titulo: 'Debe (facturado)', valor: (m) => Number(m.debe) || null },
        { titulo: 'Haber (cobrado)', valor: (m) => Number(m.haber) || null },
        { titulo: 'Saldo', valor: (m) => (m.saldo === null ? null : Number(m.saldo)) },
        { titulo: 'Observaciones', valor: (m) => m.observaciones },
        { titulo: 'Estado', valor: (m) => m.estado },
        { titulo: 'Motivo anulación', valor: (m) => m.motivo_anulacion },
        { titulo: 'Cargado por', valor: (m) => m.creado_por },
      ],
      filas,
    )

  const porEntidad = resumir(filasVigentes, (m) => m.entidad).sort((a, b) => a.clave.localeCompare(b.clave))
  const porMes = resumir(filasVigentes, (m) => m.fecha.slice(0, 7)).sort((a, b) => a.clave.localeCompare(b.clave))

  return (
    <>
      <button className="text-button back" onClick={() => navegar('socios')}>
        <ArrowLeft size={16} />
        Volver a saldos
      </button>
      <PageHeading
        eyebrow={`CUENTA CORRIENTE · ${nombreEmpresa.toUpperCase()}`}
        title={datos.socio.nombre}
        sub={`${datos.socio.cuit ? `CUIT ${datos.socio.cuit} · ` : ''}Saldo actual ${pesos(saldoActual)} (${textoSaldo(saldoActual)})`}
      >
        {!empresa && (
          <Tabs items={empresas.map((e) => [e.id, e.nombre] as [string, string])} activo={empresaId} onCambiar={setEmpresaElegida} />
        )}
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
        <select value={entidad} onChange={(e) => setEntidad(e.target.value)} aria-label="Entidad">
          <option value="">Todas las entidades</option>
          {entidades.map((e) => (
            <option key={e} value={e}>
              {e}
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

      {filasVigentes.length > 0 && (
        <div className="two-col">
          <TablaResumen titulo="Por entidad" columna="Entidad" filas={porEntidad} etiqueta={(c) => c} />
          <TablaResumen titulo="Por mes" columna="Mes" filas={porMes} etiqueta={(c) => `${MESES[Number(c.slice(5, 7)) - 1]} ${c.slice(0, 4)}`} />
        </div>
      )}

      <Card titulo="Movimientos" detalle="El saldo acumulado considera todos los movimientos vigentes de esta cuenta, en orden de fecha." className="table-card">
        {filas.length === 0 ? (
          <Vacio titulo="Sin movimientos para los filtros elegidos" />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Concepto</th>
                  <th>Entidad</th>
                  <th className="right">Debe (facturado)</th>
                  <th className="right">Haber (cobrado)</th>
                  <th className="right">Saldo</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {desde && (
                  <tr className="saldo-anterior">
                    <td>{fecha(desde)}</td>
                    <td colSpan={4}>Saldo anterior</td>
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
                      {m.forma_pago && <small className="muted block">{FORMAS_PAGO[m.forma_pago]}</small>}
                      {m.pagado_por && m.pagado_por_empresa_id !== m.empresa_id && <small className="muted block">Pagado por {m.pagado_por} (genera deuda entre empresas)</small>}
                      {m.observaciones && <small className="muted block">{m.observaciones}</small>}
                      {m.motivo_anulacion && <small className="muted block">Anulado: {m.motivo_anulacion}</small>}
                      <small className="muted block" title={fechaHora(m.created_at)}>
                        {m.creado_por}
                      </small>
                    </td>
                    <td>{m.entidad}</td>
                    <td className="right num">{Number(m.debe) ? pesos(m.debe) : ''}</td>
                    <td className="right num">{Number(m.haber) ? pesos(m.haber) : ''}</td>
                    <td className="right num">
                      <b>{m.saldo === null ? '' : pesos(m.saldo)}</b>
                    </td>
                    <td className="row-actions">
                      {m.estado === 'vigente' && (
                        <>
                          {!m.grupo_id && (
                            <button className="icon-button" title="Editar" onClick={() => setEditando(m)}>
                              <Pencil size={16} />
                            </button>
                          )}
                          <button className="icon-button" title={m.grupo_id ? 'Anular endoso (ambas líneas)' : 'Anular'} onClick={() => setAnulando(m)}>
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
                  <td colSpan={3}>Totales del período</td>
                  <td className="right num">{pesos(sumar(filasVigentes, (m) => m.debe))}</td>
                  <td className="right num">{pesos(sumar(filasVigentes, (m) => m.haber))}</td>
                  <td className="right num">{pesos(saldoAnterior + sumar(filasVigentes, (m) => Number(m.debe) - Number(m.haber)))}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      {editando && (
        <MovimientoSocioModal
          empresaId={empresaId}
          socioId={socioId}
          existente={editando === 'nuevo' ? undefined : editando}
          onCerrar={() => setEditando(null)}
          onGuardado={recargar}
        />
      )}
      {anulando && (
        <AnularModal
          descripcion={`${anulando.tipo} del ${fecha(anulando.fecha)}${anulando.grupo_id ? ' · se anulan las dos líneas del endoso' : ''}`}
          onCerrar={() => setAnulando(null)}
          onAnular={anular}
        />
      )}
    </>
  )
}

function TablaResumen({ titulo, columna, filas, etiqueta }: { titulo: string; columna: string; filas: Resumen[]; etiqueta: (clave: string) => string }) {
  return (
    <Card titulo={titulo} className="table-card">
      <div className="table-wrap">
        <table className="compact">
          <thead>
            <tr>
              <th>{columna}</th>
              <th className="right">Facturado</th>
              <th className="right">Cobrado</th>
              <th className="right">Saldo neto</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.clave}>
                <td>{etiqueta(f.clave)}</td>
                <td className="right num">{pesos(f.debe)}</td>
                <td className="right num">{pesos(f.haber)}</td>
                <td className="right num">
                  <b>{pesos(f.debe - f.haber)}</b>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>Total</td>
              <td className="right num">{pesos(sumar(filas, (f) => f.debe))}</td>
              <td className="right num">{pesos(sumar(filas, (f) => f.haber))}</td>
              <td className="right num">{pesos(sumar(filas, (f) => f.debe - f.haber))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  )
}
