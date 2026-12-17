import { useState } from 'react'
import { Ban, Droplets, FileDown, Pencil, Plus, Scale, SlidersHorizontal, Wheat } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { mensajeError, supabase } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import { liquidadoT, type Ajuste, type PeriodoContrato } from '../../lib/db'
import { enUnidad, fecha, hoy, pesos, sumar, tn, tnYqq } from '../../lib/format'
import { exportarCsv } from '../../lib/csv'
import { Metric } from '../../components/Metric'
import { AnularModal, avisar, Cargando, Card, ErrorCarga, EstadoPill, Vacio } from '../../components/ui'
import { cargarContratos, type ContratoConNombre } from './Cobros'
import { AjusteModal, MOTIVOS_AJUSTE } from './AjusteModal'

// Vista equivalente a la planilla del cliente: por cada año de contrato, lo pactado, los ajustes
// (menos por mala campaña o adicional acordado), lo liquidado por vía, lo cobrado y lo pendiente de liquidar, valorizable a un precio de referencia.
export function PorPeriodo({ empresaId }: { empresaId: string }) {
  const { vias } = useApp()
  const [precioRef, setPrecioRef] = useState('')
  const [ajustando, setAjustando] = useState<{ contrato: ContratoConNombre; periodo?: string; existente?: Ajuste } | null>(null)
  const [anulando, setAnulando] = useState<Ajuste | null>(null)
  const [verAnulados, setVerAnulados] = useState(false)

  const { datos, error, cargando, recargar } = useDatos(async () => {
    const contratos = await cargarContratos(empresaId)
    const ids = contratos.map((c) => c.id)
    const [p, aj, ultimo] = await Promise.all([
      supabase.from('v_arrendamiento_periodos').select('*').eq('empresa_id', empresaId).order('desde'),
      ids.length ? supabase.from('ajustes_devengamiento').select('*').in('contrato_id', ids).order('fecha') : Promise.resolve({ data: [] }),
      supabase.from('cobros_arrendamiento').select('precio_tn, fecha').eq('estado', 'vigente').eq('concepto', 'arrendamiento').order('fecha', { ascending: false }).limit(1),
    ])
    if (p.error) throw new Error(mensajeError(p.error))
    return {
      contratos,
      periodos: p.data as PeriodoContrato[],
      ajustes: (aj.data as Ajuste[]) ?? [],
      ultimoPrecio: (ultimo.data?.[0] as { precio_tn: number } | undefined)?.precio_tn,
    }
  }, [empresaId])

  if (error) return <ErrorCarga error={error} />
  if (cargando && !datos) return <Cargando />
  if (!datos) return null

  const precio = Number(precioRef || datos.ultimoPrecio || 0)
  const iniciados = datos.periodos.filter((p) => p.desde <= hoy())
  const pendiente = (p: PeriodoContrato) => Number(p.a_cobrar_t) - liquidadoT(p)
  const liquidadoVia = (p: PeriodoContrato, via: number) => (via === 1 ? (p.liquidado_via1_t ?? p.cobrado_via1_t) : (p.liquidado_via2_t ?? p.cobrado_via2_t))
  const pendienteTotal = sumar(iniciados, pendiente)
  const nombre = (id: string) => datos.contratos.find((c) => c.id === id)?.nombre ?? ''

  const anular = async (motivo: string) => {
    const { error } = await supabase.from('ajustes_devengamiento').update({ estado: 'anulado', motivo_anulacion: motivo }).eq('id', anulando!.id)
    if (error) {
      avisar(mensajeError(error), 'error')
      return false
    }
    avisar('Ajuste anulado')
    recargar()
    return true
  }

  const exportar = () =>
    exportarCsv(
      'arrendamientos-por-anio-de-contrato',
      [
        { titulo: 'Contrato', valor: (p: PeriodoContrato) => nombre(p.contrato_id) },
        { titulo: 'Año de contrato', valor: (p) => p.periodo },
        { titulo: 'Desde', valor: (p) => fecha(p.desde) },
        { titulo: 'Hasta', valor: (p) => fecha(p.hasta) },
        { titulo: 'Pactado (t)', valor: (p) => Number(p.pactado_t) },
        { titulo: 'Ajustes (t)', valor: (p) => Number(p.ajustes_t) },
        { titulo: 'A cobrar (t)', valor: (p) => Number(p.a_cobrar_t) },
        ...vias.map((v) => ({ titulo: `Liquidado ${v.nombre} (t)`, valor: (p: PeriodoContrato) => Number(liquidadoVia(p, v.id)) })),
        { titulo: 'Liquidado total (t)', valor: (p) => liquidadoT(p) },
        { titulo: 'Pendiente de liquidar (t)', valor: (p) => pendiente(p) },
        { titulo: 'Cobrado (t)', valor: (p) => Number(p.cobrado_t) },
        { titulo: 'Liquidado sin cobrar (t)', valor: (p) => Number(p.sin_cobrar_t ?? 0) },
        { titulo: 'Facturado arrendamiento ($)', valor: (p) => Number(p.facturado) },
        { titulo: 'Riego y otros ($)', valor: (p) => Number(p.riego_facturado) },
        { titulo: 'Retenciones ($)', valor: (p) => Number(p.retenciones) },
        { titulo: 'Neto arrendamiento ($)', valor: (p) => Number(p.neto) },
        { titulo: 'Neto cobrado ($)', valor: (p) => Number(p.neto_cobrado ?? p.neto) },
        { titulo: 'Facturado sin cobrar ($)', valor: (p) => Number(p.facturado_sin_cobrar) },
      ],
      datos.periodos,
    )

  const porContrato = datos.contratos.map((c) => ({ contrato: c, periodos: datos.periodos.filter((p) => p.contrato_id === c.id) })).filter((x) => x.periodos.length)

  return (
    <>
      <section className="metrics">
        <Metric icon={<Wheat />} label="Pendiente de liquidar" value={tnYqq(pendienteTotal)} detail="Años iniciados: pactado ± ajustes − liquidado" tone="amber" />
        <Metric icon={<Scale />} label="Pendiente valorizado" value={pesos(pendienteTotal * precio)} detail={precio ? `A ${pesos(precio)} por t` : 'Ingresá un precio de referencia'} tone="purple" />
        <Metric icon={<Droplets />} label="Riego y otros conceptos" value={pesos(sumar(datos.periodos, (p) => p.riego_facturado))} detail="Facturado en pesos" tone="blue" />
        <Metric icon={<Wheat />} label="Facturado sin cobrar" value={pesos(sumar(datos.periodos, (p) => p.facturado_sin_cobrar))} detail={`${tn(sumar(datos.periodos, (p) => p.sin_cobrar_t))} liquidadas sin fecha de cobro`} tone="green" />
      </section>

      <div className="filters">
        <label className="filter-date">
          Precio de referencia ($ por t)
          <input type="number" min="0" step="1" value={precioRef} placeholder={datos.ultimoPrecio ? String(datos.ultimoPrecio) : '0'} onChange={(e) => setPrecioRef(e.target.value)} />
        </label>
        <span className="hint">{datos.ultimoPrecio ? `Por defecto, el precio del último cobro (${pesos(datos.ultimoPrecio)} por t).` : ''}</span>
        <label className="check inline">
          <input type="checkbox" checked={verAnulados} onChange={(e) => setVerAnulados(e.target.checked)} />
          Ver ajustes anulados
        </label>
        <button className="outline" onClick={exportar} disabled={!datos.periodos.length}>
          <FileDown size={16} />
          Exportar
        </button>
      </div>

      {porContrato.length === 0 ? (
        <Card>
          <Vacio titulo="Todavía no hay contratos cargados" />
        </Card>
      ) : (
        porContrato.map(({ contrato, periodos }) => {
          const u = contrato.unidad
          const ajustes = datos.ajustes.filter((a) => a.contrato_id === contrato.id && (verAnulados || a.estado === 'vigente'))
          return (
            <Card
              key={contrato.id}
              titulo={contrato.nombre}
              detalle={`${enUnidad(contrato.toneladas_anuales, u)} por año · ${fecha(contrato.fecha_inicio)} al ${fecha(contrato.fecha_fin)}${contrato.servicio_riego ? ' · con servicio de riego' : ''}`}
              className="table-card mb"
              acciones={
                <button className="outline" onClick={() => setAjustando({ contrato })}>
                  <SlidersHorizontal size={16} />
                  Ajustar
                </button>
              }
            >
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Año de contrato</th>
                      <th className="right">Pactado</th>
                      <th className="right">Ajustes</th>
                      <th className="right">A cobrar</th>
                      {vias.map((v) => (
                        <th key={v.id} className="right">
                          Liquidado {v.nombre}
                        </th>
                      ))}
                      <th className="right">Pendiente de liquidar</th>
                      <th className="right">Cobrado</th>
                      <th className="right">Facturado</th>
                      {contrato.servicio_riego && <th className="right">Riego</th>}
                      <th className="right">Neto cobrado</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {periodos.map((p) => {
                      const futuro = p.desde > hoy()
                      const pend = pendiente(p)
                      return (
                        <tr key={p.desde} className={futuro ? 'futuro' : ''}>
                          <td>
                            <b>{p.periodo}</b>
                            <small className="muted block">
                              {fecha(p.desde)} al {fecha(p.hasta)}
                              {futuro ? ' · aún no comenzó' : ''}
                            </small>
                          </td>
                          <td className="right num">{enUnidad(p.pactado_t, u)}</td>
                          <td className={`right num ${Number(p.ajustes_t) < 0 ? 'warning' : Number(p.ajustes_t) > 0 ? 'positive' : ''}`}>
                            {Number(p.ajustes_t) ? enUnidad(p.ajustes_t, u) : ''}
                          </td>
                          <td className="right num">{enUnidad(p.a_cobrar_t, u)}</td>
                          {vias.map((v) => (
                            <td key={v.id} className="right num">
                              {enUnidad(liquidadoVia(p, v.id), u)}
                            </td>
                          ))}
                          <td className={`right num ${!futuro && pend > 0 ? 'warning' : ''}`}>
                            <b>{pend < 0 ? `${enUnidad(-pend, u)} de más` : enUnidad(pend, u)}</b>
                            {!futuro && pend > 0 && precio > 0 && <small className="muted block">{pesos(pend * precio)}</small>}
                          </td>
                          <td className="right num positive">
                            {enUnidad(p.cobrado_t, u)}
                            {Number(p.sin_cobrar_t) > 0 && <small className="warning block">Sin cobrar {enUnidad(p.sin_cobrar_t, u)}</small>}
                          </td>
                          <td className="right num">
                            {pesos(p.facturado)}
                            {Number(p.facturado_sin_cobrar) > 0 && <small className="muted block">Sin cobrar {pesos(p.facturado_sin_cobrar)}</small>}
                          </td>
                          {contrato.servicio_riego && <td className="right num">{pesos(p.riego_facturado)}</td>}
                          <td className="right num">{pesos(p.neto_cobrado ?? p.neto)}</td>
                          <td className="row-actions">
                            <button className="icon-button" title="Ajustar este año" onClick={() => setAjustando({ contrato, periodo: p.desde })}>
                              <Plus size={16} />
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              {ajustes.length > 0 && (
                <>
                  <div className="subhead">
                    <h3>Ajustes registrados</h3>
                  </div>
                  <table className="compact">
                    <tbody>
                      {ajustes.map((a) => (
                        <tr key={a.id} className={a.estado === 'anulado' ? 'anulada' : ''}>
                          <td className="nowrap">{fecha(a.fecha)}</td>
                          <td>
                            <b>{MOTIVOS_AJUSTE[a.motivo]}</b> <EstadoPill estado={a.estado} />
                            <small className="muted block">
                              {a.periodo_desde ? `Año ${periodos.find((p) => p.desde === a.periodo_desde)?.periodo ?? fecha(a.periodo_desde)} · ` : ''}
                              {a.concepto}
                            </small>
                            {a.motivo_anulacion && <small className="muted block">Anulado: {a.motivo_anulacion}</small>}
                          </td>
                          <td className={`right num ${Number(a.toneladas) < 0 ? 'warning' : 'positive'}`}>{enUnidad(a.toneladas, u)}</td>
                          <td className="row-actions">
                            {a.estado === 'vigente' && (
                              <>
                                <button className="icon-button" title="Editar" onClick={() => setAjustando({ contrato, existente: a })}>
                                  <Pencil size={16} />
                                </button>
                                <button className="icon-button" title="Anular" onClick={() => setAnulando(a)}>
                                  <Ban size={16} />
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </Card>
          )
        })
      )}

      {ajustando && (
        <AjusteModal
          contratoId={ajustando.contrato.id}
          unidad={ajustando.contrato.unidad}
          periodos={datos.periodos.filter((p) => p.contrato_id === ajustando.contrato.id)}
          periodoDesde={ajustando.periodo}
          existente={ajustando.existente}
          onCerrar={() => setAjustando(null)}
          onGuardado={recargar}
        />
      )}
      {anulando && <AnularModal descripcion={`${MOTIVOS_AJUSTE[anulando.motivo]} · ${anulando.concepto}`} onCerrar={() => setAnulando(null)} onAnular={anular} />}
    </>
  )
}
