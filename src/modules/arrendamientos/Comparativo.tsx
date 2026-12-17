import { FileDown } from 'lucide-react'
import { mensajeError, supabase } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import { liquidadoT, type ResumenAnual } from '../../lib/db'
import { pesos, tn } from '../../lib/format'
import { exportarCsv } from '../../lib/csv'
import { Cargando, Card, ErrorCarga, Vacio } from '../../components/ui'

// Comparación entre ejercicios: totales por año y pendiente de liquidar acumulado al cierre de cada uno.
export function Comparativo({ empresaId }: { empresaId: string }) {
  const { datos, error, cargando } = useDatos(async () => {
    const { data, error } = await supabase.from('v_arrendamientos_por_anio').select('*').eq('empresa_id', empresaId).order('anio')
    if (error) throw new Error(mensajeError(error))
    return data as ResumenAnual[]
  }, [empresaId])

  if (error) return <ErrorCarga error={error} />
  if (cargando && !datos) return <Cargando />

  let acumulado = 0
  const filas = (datos ?? []).map((a) => {
    const dev = Number(a.devengado) + Number(a.ajustes)
    acumulado += dev - liquidadoT(a)
    return { ...a, dev, pendienteCierre: acumulado }
  })

  const exportar = () =>
    exportarCsv(
      'arrendamientos-comparativo',
      [
        { titulo: 'Ejercicio', valor: (f: (typeof filas)[number]) => f.anio },
        { titulo: 'Devengado + ajustes (t)', valor: (f) => f.dev },
        { titulo: 'Liquidado (t)', valor: (f) => liquidadoT(f) },
        { titulo: 'Pendiente de liquidar al cierre (t)', valor: (f) => f.pendienteCierre },
        { titulo: 'Cobrado (t)', valor: (f) => Number(f.cobrado_t) },
        { titulo: 'Bruto cobrado ($)', valor: (f) => Number(f.cobrado_bruto) },
        { titulo: 'Retenciones ($)', valor: (f) => Number(f.retenciones) },
        { titulo: 'Neto percibido ($)', valor: (f) => Number(f.cobrado_neto) },
      ],
      filas,
    )

  return (
    <Card
      titulo="Comparativo entre ejercicios"
      detalle="Incluye el devengado del contrato completo, también de ejercicios futuros. Lo liquidado va por fecha de emisión; lo cobrado, por fecha de cobro."
      className="table-card"
      acciones={
        <button className="outline" onClick={exportar} disabled={!filas.length}>
          <FileDown size={16} />
          Exportar
        </button>
      }
    >
      {filas.length === 0 ? (
        <Vacio titulo="Todavía no hay contratos cargados" />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Ejercicio</th>
                <th className="right">Devengado</th>
                <th className="right">Liquidado</th>
                <th className="right">Pendiente de liquidar</th>
                <th className="right">Cobrado</th>
                <th className="right">Bruto cobrado</th>
                <th className="right">Retenciones</th>
                <th className="right">Neto percibido</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.anio}>
                  <td>
                    <b>{f.anio}</b>
                  </td>
                  <td className="right num">{tn(f.dev)}</td>
                  <td className="right num">{tn(liquidadoT(f))}</td>
                  <td className={`right num ${f.pendienteCierre > 0 ? 'warning' : ''}`}>{tn(f.pendienteCierre)}</td>
                  <td className="right num">{tn(f.cobrado_t)}</td>
                  <td className="right num">{pesos(f.cobrado_bruto)}</td>
                  <td className="right num">{pesos(f.retenciones)}</td>
                  <td className="right num">
                    <b>{pesos(f.cobrado_neto)}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
