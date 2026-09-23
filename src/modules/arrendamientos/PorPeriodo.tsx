import { useState } from 'react'
import { FileDown, Scale, Wheat } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { mensajeError, supabase } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import type { PeriodoContrato } from '../../lib/db'
import { fecha, hoy, pesos, sumar, tn, tnYqq } from '../../lib/format'
import { exportarCsv } from '../../lib/csv'
import { Metric } from '../../components/Metric'
import { Cargando, Card, ErrorCarga, Vacio } from '../../components/ui'
import { cargarContratos } from './Cobros'

// Vista equivalente a la planilla del cliente: por cada año de contrato (ej. 2023/2024 = 1.008 t),
// lo pactado, lo cobrado por vía y lo pendiente. El pendiente se puede valorizar a un precio de referencia.
export function PorPeriodo({ empresaId }: { empresaId: string }) {
  const { vias } = useApp()
  const [precioRef, setPrecioRef] = useState('')

  const { datos, error, cargando } = useDatos(async () => {
    const [contratos, p, ultimo] = await Promise.all([
      cargarContratos(empresaId),
      supabase.from('v_arrendamiento_periodos').select('*').eq('empresa_id', empresaId).order('desde'),
      supabase.from('cobros_arrendamiento').select('precio_tn, fecha').eq('estado', 'vigente').order('fecha', { ascending: false }).limit(1),
    ])
    if (p.error) throw new Error(mensajeError(p.error))
    return { contratos, periodos: p.data as PeriodoContrato[], ultimoPrecio: (ultimo.data?.[0] as { precio_tn: number } | undefined)?.precio_tn }
  }, [empresaId])

  if (error) return <ErrorCarga error={error} />
  if (cargando && !datos) return <Cargando />
  if (!datos) return null

  const precio = Number(precioRef || datos.ultimoPrecio || 0)
  const iniciados = datos.periodos.filter((p) => p.desde <= hoy())
  const pendiente = (p: PeriodoContrato) => Number(p.pactado_t) - Number(p.cobrado_t)
  const pendienteTotal = sumar(iniciados, pendiente)
  const nombre = (id: string) => datos.contratos.find((c) => c.id === id)?.nombre ?? ''

  const exportar = () =>
    exportarCsv(
      'arrendamientos-por-anio-de-contrato',
      [
        { titulo: 'Contrato', valor: (p: PeriodoContrato) => nombre(p.contrato_id) },
        { titulo: 'Año de contrato', valor: (p) => p.periodo },
        { titulo: 'Desde', valor: (p) => fecha(p.desde) },
        { titulo: 'Hasta', valor: (p) => fecha(p.hasta) },
        { titulo: 'Pactado (t)', valor: (p) => Number(p.pactado_t) },
        ...vias.map((v) => ({ titulo: `Cobrado ${v.nombre} (t)`, valor: (p: PeriodoContrato) => Number(v.id === 1 ? p.cobrado_via1_t : p.cobrado_via2_t) })),
        { titulo: 'Cobrado total (t)', valor: (p) => Number(p.cobrado_t) },
        { titulo: 'Pendiente (t)', valor: (p) => pendiente(p) },
        { titulo: 'Facturado ($)', valor: (p) => Number(p.facturado) },
        { titulo: 'Retenciones ($)', valor: (p) => Number(p.retenciones) },
        { titulo: 'Neto ($)', valor: (p) => Number(p.neto) },
        { titulo: 'Facturado sin cobrar ($)', valor: (p) => Number(p.facturado_sin_cobrar) },
      ],
      datos.periodos,
    )

  const porContrato = datos.contratos.map((c) => ({ contrato: c, periodos: datos.periodos.filter((p) => p.contrato_id === c.id) })).filter((x) => x.periodos.length)

  return (
    <>
      <section className="metrics compact">
        <Metric icon={<Wheat />} label="Pendiente de años ya iniciados" value={tnYqq(pendienteTotal)} detail="Pactado − cobrado, ambas vías" tone="amber" />
        <Metric icon={<Scale />} label="Pendiente valorizado" value={pesos(pendienteTotal * precio)} detail={precio ? `A ${pesos(precio)} por t` : 'Ingresá un precio de referencia'} tone="purple" />
        <Metric icon={<Wheat />} label="Facturado sin cobrar" value={pesos(sumar(datos.periodos, (p) => p.facturado_sin_cobrar))} detail="Cobros sin fecha de cobro" tone="blue" />
      </section>

      <div className="filters">
        <label className="filter-date">
          Precio de referencia ($ por t)
          <input type="number" min="0" step="1" value={precioRef} placeholder={datos.ultimoPrecio ? String(datos.ultimoPrecio) : '0'} onChange={(e) => setPrecioRef(e.target.value)} />
        </label>
        <span className="hint">{datos.ultimoPrecio ? `Por defecto se usa el precio del último cobro (${pesos(datos.ultimoPrecio)}).` : ''}</span>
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
        porContrato.map(({ contrato, periodos }) => (
          <Card key={contrato.id} titulo={contrato.nombre} detalle={`${tnYqq(contrato.toneladas_anuales)} por año · ${fecha(contrato.fecha_inicio)} al ${fecha(contrato.fecha_fin)}`} className="table-card mb">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Año de contrato</th>
                    <th className="right">Pactado</th>
                    {vias.map((v) => (
                      <th key={v.id} className="right">
                        Cobrado {v.nombre}
                      </th>
                    ))}
                    <th className="right">Pendiente</th>
                    <th className="right">Facturado</th>
                    <th className="right">Retención</th>
                    <th className="right">Neto</th>
                  </tr>
                </thead>
                <tbody>
                  {periodos.map((p) => {
                    const futuro = p.desde > hoy()
                    return (
                      <tr key={p.desde} className={futuro ? 'futuro' : ''}>
                        <td>
                          <b>{p.periodo}</b>
                          <small className="muted block">
                            {fecha(p.desde)} al {fecha(p.hasta)}
                            {futuro ? ' · aún no comenzó' : ''}
                          </small>
                        </td>
                        <td className="right num">{tn(p.pactado_t)}</td>
                        {vias.map((v) => (
                          <td key={v.id} className="right num">
                            {tn(v.id === 1 ? p.cobrado_via1_t : p.cobrado_via2_t)}
                          </td>
                        ))}
                        <td className={`right num ${!futuro && pendiente(p) > 0 ? 'warning' : ''}`}>
                          <b>{tn(pendiente(p))}</b>
                          {!futuro && pendiente(p) > 0 && precio > 0 && <small className="muted block">{pesos(pendiente(p) * precio)}</small>}
                        </td>
                        <td className="right num">
                          {pesos(p.facturado)}
                          {Number(p.facturado_sin_cobrar) > 0 && <small className="muted block">Sin cobrar {pesos(p.facturado_sin_cobrar)}</small>}
                        </td>
                        <td className="right num">{pesos(p.retenciones)}</td>
                        <td className="right num">{pesos(p.neto)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        ))
      )}
    </>
  )
}
