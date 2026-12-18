import { useMemo, useState } from 'react'
import { Ban, FileDown, Pencil } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { mensajeError, supabase, traerTodo } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import type { MovimientoStock, Silo } from '../../lib/db'
import { fecha, fechaHora, kg } from '../../lib/format'
import { exportarCsv } from '../../lib/csv'
import { AnularModal, avisar, Cargando, Card, ErrorCarga, EstadoPill, Vacio } from '../../components/ui'
import { etiquetaSilo, MOTIVOS, TIPOS_OPERACION } from './stock'
import { OperacionModal } from './OperacionModal'

export function MovimientosStock() {
  const { empresa, empresas, vias, cultivos, campanias } = useApp()
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [tipo, setTipo] = useState('')
  const [via, setVia] = useState('')
  const [silo, setSilo] = useState('')
  const [anulados, setAnulados] = useState(false)
  const [editando, setEditando] = useState<MovimientoStock[] | null>(null)
  const [anulando, setAnulando] = useState<MovimientoStock | null>(null)

  const { datos, error, cargando, recargar } = useDatos(async () => {
    const movimientos = () => {
      const q = supabase.from('v_movimientos_stock').select('*')
      return (empresa ? q.eq('empresa_id', empresa.id) : q).order('fecha').order('created_at').order('id')
    }
    let qs = supabase.from('silos').select('*').order('nombre')
    if (empresa) qs = qs.eq('empresa_id', empresa.id)
    const [m, s] = await Promise.all([traerTodo<MovimientoStock>(movimientos), qs])
    return { movimientos: m, silos: (s.data as Silo[]) ?? [] }
  }, [empresa?.id])

  // Saldo acumulado cuando se filtra un silo (sobre todos sus movimientos vigentes, en orden).
  const filas = useMemo(() => {
    const todas = datos?.movimientos ?? []
    let saldo = 0
    const conSaldo = todas.map((m) => {
      if (silo && m.silo_id === silo && m.estado === 'vigente' && (!via || m.via_id === Number(via))) saldo += Number(m.cantidad_kg)
      return { ...m, saldo }
    })
    return conSaldo
      .filter(
        (m) =>
          (anulados || m.estado === 'vigente') &&
          (!desde || m.fecha >= desde) &&
          (!hasta || m.fecha <= hasta) &&
          (!tipo || m.tipo === tipo) &&
          (!via || m.via_id === Number(via)) &&
          (!silo || m.silo_id === silo),
      )
      .reverse()
  }, [datos, desde, hasta, tipo, via, silo, anulados])

  const anular = async (motivo: string) => {
    const { error } = await supabase.rpc('anular_operacion_stock', { p_id: anulando!.operacion_id, p_motivo: motivo })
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
      'movimientos-stock',
      [
        { titulo: 'Fecha', valor: (m: MovimientoStock) => fecha(m.fecha) },
        { titulo: 'Empresa', valor: (m) => m.empresa },
        { titulo: 'Tipo', valor: (m) => TIPOS_OPERACION[m.tipo] },
        { titulo: 'Motivo', valor: (m) => MOTIVOS[m.motivo] },
        { titulo: 'Silo', valor: (m) => m.silo },
        { titulo: 'Cultivo', valor: (m) => m.cultivo },
        { titulo: 'Campaña', valor: (m) => m.campania },
        { titulo: 'Vía', valor: (m) => m.via },
        { titulo: 'Entrada (kg)', valor: (m) => (Number(m.cantidad_kg) > 0 ? Number(m.cantidad_kg) : null) },
        { titulo: 'Salida (kg)', valor: (m) => (Number(m.cantidad_kg) < 0 ? -Number(m.cantidad_kg) : null) },
        { titulo: 'Lote', valor: (m) => m.lote },
        { titulo: 'Destino / procedencia', valor: (m) => m.contraparte },
        { titulo: 'Transportista', valor: (m) => m.transportista },
        { titulo: 'Localidad', valor: (m) => m.localidad },
        { titulo: 'Concepto', valor: (m) => m.concepto },
        { titulo: 'Comprobante', valor: (m) => m.comprobante },
        { titulo: 'Observaciones', valor: (m) => m.observaciones },
        { titulo: 'Estado', valor: (m) => m.estado },
        { titulo: 'Motivo anulación', valor: (m) => m.motivo_anulacion },
        { titulo: 'Cargado por', valor: (m) => m.creado_por },
        { titulo: 'Cargado el', valor: (m) => fechaHora(m.created_at) },
      ],
      filas,
    )

  if (error) return <ErrorCarga error={error} />
  if (cargando && !datos) return <Cargando />

  const empresaDe = (id: string) => empresas.find((e) => e.id === id)!

  return (
    <>
      <div className="filters">
        <label className="filter-date">
          Desde
          <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
        </label>
        <label className="filter-date">
          Hasta
          <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </label>
        <select value={silo} onChange={(e) => setSilo(e.target.value)} aria-label="Silo">
          <option value="">Todos los silos</option>
          {datos?.silos.map((s) => (
            <option key={s.id} value={s.id}>
              {etiquetaSilo(s, cultivos, campanias)}
            </option>
          ))}
        </select>
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo">
          <option value="">Todos los tipos</option>
          {Object.entries(TIPOS_OPERACION).map(([id, t]) => (
            <option key={id} value={id}>
              {t}
            </option>
          ))}
        </select>
        <select value={via} onChange={(e) => setVia(e.target.value)} aria-label="Vía">
          <option value="">Todas las vías</option>
          {vias.map((v) => (
            <option key={v.id} value={v.id}>
              {v.nombre}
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

      <Card titulo="Historial de movimientos" detalle={silo ? 'Con saldo acumulado del silo filtrado' : 'Elegí un silo para ver su saldo acumulado'} className="table-card">
        {filas.length === 0 ? (
          <Vacio titulo="No hay movimientos para los filtros elegidos" />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  {!empresa && <th>Empresa</th>}
                  <th>Movimiento</th>
                  <th>Silo</th>
                  <th>Vía</th>
                  <th className="right">Entrada</th>
                  <th className="right">Salida</th>
                  {silo && <th className="right">Saldo</th>}
                  <th>Destino / detalle</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filas.map((m) => (
                  <tr key={m.id} className={m.estado === 'anulado' ? 'anulada' : ''}>
                    <td className="nowrap">{fecha(m.fecha)}</td>
                    {!empresa && <td>{m.empresa}</td>}
                    <td>
                      <b>{TIPOS_OPERACION[m.tipo]}</b>
                      <small className="muted block">{MOTIVOS[m.motivo]}</small>
                      <EstadoPill estado={m.estado} />
                    </td>
                    <td>
                      {m.silo}
                      <small className="muted block">
                        {m.cultivo} · {m.campania}
                      </small>
                    </td>
                    <td>
                      <span className={`pill via${m.via_id}`}>{m.via}</span>
                    </td>
                    <td className="right num positive">{Number(m.cantidad_kg) > 0 ? kg(m.cantidad_kg) : ''}</td>
                    <td className="right num warning">{Number(m.cantidad_kg) < 0 ? kg(-Number(m.cantidad_kg)) : ''}</td>
                    {silo && <td className="right num">{m.estado === 'vigente' ? kg(m.saldo) : ''}</td>}
                    <td>
                      {m.contraparte && <b className="block">{m.contraparte}</b>}
                      {m.concepto}
                      {m.lote && <small className="muted block">Lote: {m.lote}</small>}
                      {(m.transportista || m.localidad) && <small className="muted block">{[m.transportista && `Flete: ${m.transportista}`, m.localidad].filter(Boolean).join(' · ')}</small>}
                      {m.comprobante && <small className="muted block">Comp.: {m.comprobante}</small>}
                      {m.motivo_anulacion && <small className="muted block">Anulado: {m.motivo_anulacion}</small>}
                      <small className="muted block" title={fechaHora(m.created_at)}>
                        {m.creado_por}
                      </small>
                    </td>
                    <td className="row-actions">
                      {m.estado === 'vigente' && (
                        <>
                          <button className="icon-button" title="Editar" onClick={() => setEditando((datos?.movimientos ?? []).filter((x) => x.operacion_id === m.operacion_id))}>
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

      {editando && <OperacionModal empresa={empresaDe(editando[0].empresa_id)} existente={editando} onCerrar={() => setEditando(null)} onGuardado={recargar} />}
      {anulando && (
        <AnularModal
          descripcion={`${TIPOS_OPERACION[anulando.tipo]} del ${fecha(anulando.fecha)} · ${anulando.silo}. Se anulan todas las líneas de la operación.`}
          onCerrar={() => setAnulando(null)}
          onAnular={anular}
        />
      )}
    </>
  )
}
