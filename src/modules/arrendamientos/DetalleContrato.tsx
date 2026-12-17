import { useState } from 'react'
import { Ban, Plus, X } from 'lucide-react'
import { mensajeError, supabase } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import type { Ajuste, Cobro, ResumenContrato } from '../../lib/db'
import { fecha, hoy, MESES, pesos, sumar, tn, tnYqq } from '../../lib/format'
import { AnularModal, avisar, Cargando, EstadoPill, Modal } from '../../components/ui'

type Props = { resumen: ResumenContrato; anio: number; cerrado: boolean; onCerrar: () => void; onCambio: () => void }

// Detalle mes a mes del ejercicio: devengado, ajustes, liquidado (por emisión), cobrado (por fecha de cobro) y pendiente de liquidar.
export function DetalleContrato({ resumen, anio, cerrado, onCerrar, onCambio }: Props) {
  const [nuevoAjuste, setNuevoAjuste] = useState(false)
  const [anulando, setAnulando] = useState<Ajuste | null>(null)
  const desde = `${anio}-01-01`
  const hasta = `${anio}-12-31`

  const { datos, recargar } = useDatos(async () => {
    const [d, c, a] = await Promise.all([
      supabase.from('v_devengado_mensual').select('mes, toneladas').eq('contrato_id', resumen.contrato_id).gte('mes', desde).lte('mes', hasta),
      supabase.from('cobros_arrendamiento').select('*').eq('contrato_id', resumen.contrato_id).eq('estado', 'vigente').or(`and(fecha.gte.${desde},fecha.lte.${hasta}),and(fecha_cobro.gte.${desde},fecha_cobro.lte.${hasta})`),
      supabase.from('ajustes_devengamiento').select('*').eq('contrato_id', resumen.contrato_id).gte('fecha', desde).lte('fecha', hasta).order('fecha'),
    ])
    return {
      devengado: (d.data as { mes: string; toneladas: number }[]) ?? [],
      cobros: (c.data as Cobro[]) ?? [],
      ajustes: (a.data as Ajuste[]) ?? [],
    }
  }, [resumen.contrato_id, anio])

  const refrescar = () => {
    recargar()
    onCambio()
  }

  let acumulado = Number(resumen.saldo_anterior)
  const meses = MESES.map((nombre, i) => {
    const mm = String(i + 1).padStart(2, '0')
    const delMes = <T extends { fecha: string }>(xs: T[]) => xs.filter((x) => x.fecha.slice(5, 7) === mm)
    const dev = sumar(datos?.devengado.filter((d) => d.mes.slice(5, 7) === mm) ?? [], (d) => d.toneladas)
    const aj = sumar(delMes(datos?.ajustes.filter((a) => a.estado === 'vigente') ?? []), (a) => a.toneladas)
    const liq = sumar(datos?.cobros.filter((c) => c.fecha.startsWith(`${anio}-${mm}`)) ?? [], (c) => c.toneladas)
    const cobrados = datos?.cobros.filter((c) => c.fecha_cobro?.startsWith(`${anio}-${mm}`)) ?? []
    acumulado += dev + aj - liq
    return { nombre, dev, aj, liq, cob: sumar(cobrados, (c) => c.toneladas), neto: sumar(cobrados, (c) => c.importe_neto), acumulado }
  })

  const anular = async (motivo: string) => {
    const { error } = await supabase.from('ajustes_devengamiento').update({ estado: 'anulado', motivo_anulacion: motivo }).eq('id', anulando!.id)
    if (error) {
      avisar(mensajeError(error), 'error')
      return false
    }
    avisar('Ajuste anulado')
    refrescar()
    return true
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div className="modal ancho">
        <div className="modal-head">
          <div>
            <h2>
              {resumen.arrendatario} · {resumen.campo}
              {resumen.lote ? ` · ${resumen.lote}` : ''}
            </h2>
            <p>
              Ejercicio {anio} · {tnYqq(resumen.toneladas_anuales)} anuales de {resumen.cultivo ?? 'grano'} · vigencia {fecha(resumen.fecha_inicio)} al {fecha(resumen.fecha_fin)}
            </p>
          </div>
          <button type="button" className="icon-button" onClick={onCerrar} aria-label="Cerrar">
            <X />
          </button>
        </div>
        <div className="modal-body">
          {!datos ? (
            <Cargando />
          ) : (
            <>
              <div className="table-wrap flush">
                <table className="compact">
                  <thead>
                    <tr>
                      <th>Mes</th>
                      <th className="right">Devengado</th>
                      <th className="right">Ajustes</th>
                      <th className="right">Liquidado</th>
                      <th className="right">Pendiente de liquidar</th>
                      <th className="right">Cobrado</th>
                      <th className="right">Neto percibido</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="saldo-anterior">
                      <td colSpan={4}>Saldo de ejercicios anteriores</td>
                      <td className="right num">{tn(resumen.saldo_anterior)}</td>
                      <td colSpan={2} />
                    </tr>
                    {meses.map((m) => (
                      <tr key={m.nombre}>
                        <td>{m.nombre}</td>
                        <td className="right num">{m.dev ? tn(m.dev) : ''}</td>
                        <td className="right num">{m.aj ? tn(m.aj) : ''}</td>
                        <td className="right num">{m.liq ? tn(m.liq) : ''}</td>
                        <td className="right num">
                          <b>{tn(m.acumulado)}</b>
                        </td>
                        <td className="right num positive">{m.cob ? tn(m.cob) : ''}</td>
                        <td className="right num">{m.neto ? pesos(m.neto) : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="subhead">
                <h3>Ajustes manuales al devengado</h3>
                {!cerrado && (
                  <button className="outline" onClick={() => setNuevoAjuste(true)}>
                    <Plus size={16} />
                    Nuevo ajuste
                  </button>
                )}
              </div>
              {datos.ajustes.length === 0 ? (
                <p className="hint">Sin ajustes en este ejercicio. Usalos para corregir el devengado automático (bonificaciones, cláusulas especiales, etc.).</p>
              ) : (
                <table className="compact">
                  <tbody>
                    {datos.ajustes.map((a) => (
                      <tr key={a.id} className={a.estado === 'anulado' ? 'anulada' : ''}>
                        <td>{fecha(a.fecha)}</td>
                        <td>
                          {a.concepto} <EstadoPill estado={a.estado} />
                          {a.motivo_anulacion && <small className="muted block">Anulado: {a.motivo_anulacion}</small>}
                        </td>
                        <td className="right num">{tn(a.toneladas)}</td>
                        <td className="row-actions">
                          {a.estado === 'vigente' && !cerrado && (
                            <button className="icon-button" title="Anular" onClick={() => setAnulando(a)}>
                              <Ban size={16} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </div>
      </div>
      {nuevoAjuste && <AjusteModal contratoId={resumen.contrato_id} anio={anio} onCerrar={() => setNuevoAjuste(false)} onGuardado={refrescar} />}
      {anulando && <AnularModal descripcion={`Ajuste del ${fecha(anulando.fecha)}: ${anulando.concepto}`} onCerrar={() => setAnulando(null)} onAnular={anular} />}
    </div>
  )
}

function AjusteModal({ contratoId, anio, onCerrar, onGuardado }: { contratoId: string; anio: number; onCerrar: () => void; onGuardado: () => void }) {
  const [f, setF] = useState({ fecha: hoy().startsWith(String(anio)) ? hoy() : `${anio}-12-31`, cantidad: '', signo: '1', concepto: '' })
  const guardar = async () => {
    const q = Number(f.cantidad)
    if (!(q > 0)) {
      avisar('Ingresá una cantidad mayor a cero.', 'error')
      return false
    }
    const { error } = await supabase.from('ajustes_devengamiento').insert({ contrato_id: contratoId, fecha: f.fecha, toneladas: q * Number(f.signo), concepto: f.concepto })
    if (error) {
      avisar(mensajeError(error), 'error')
      return false
    }
    avisar('Ajuste registrado')
    onGuardado()
  }
  return (
    <Modal titulo="Nuevo ajuste de devengado" onCerrar={onCerrar} onGuardar={guardar}>
      <div className="form-grid">
        <label>
          Fecha *
          <input type="date" required value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} />
        </label>
        <label>
          Sentido *
          <select value={f.signo} onChange={(e) => setF({ ...f, signo: e.target.value })}>
            <option value="1">Suma al devengado</option>
            <option value="-1">Resta al devengado</option>
          </select>
        </label>
        <label>
          Toneladas *
          <input type="number" min="0.001" step="0.001" required value={f.cantidad} onChange={(e) => setF({ ...f, cantidad: e.target.value })} />
        </label>
        <label>
          Concepto *
          <input required value={f.concepto} onChange={(e) => setF({ ...f, concepto: e.target.value })} />
        </label>
      </div>
    </Modal>
  )
}
