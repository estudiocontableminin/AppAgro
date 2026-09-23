import { useMemo, useState } from 'react'
import { FileDown, Layers, Warehouse } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { supabase, mensajeError } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import type { StockFila } from '../../lib/db'
import { toneladas } from '../../lib/format'
import { exportarCsv } from '../../lib/csv'
import { Metric } from '../../components/Metric'
import { Cargando, Card, ErrorCarga, Vacio } from '../../components/ui'
import { agrupar, TIPOS_SILO, type Grupo } from './stock'

export function StockReporte() {
  const { empresa, vias, campanias, cultivos } = useApp()
  const [campania, setCampania] = useState('')
  const [cultivo, setCultivo] = useState('')
  const [via, setVia] = useState('')
  const [conCero, setConCero] = useState(false)

  const { datos, error, cargando } = useDatos(async () => {
    let q = supabase.from('v_stock').select('*')
    if (empresa) q = q.eq('empresa_id', empresa.id)
    const { data, error } = await q
    if (error) throw new Error(mensajeError(error))
    return data as StockFila[]
  }, [empresa?.id])

  const filas = useMemo(
    () => (datos ?? []).filter((f) => (!campania || f.campania_id === campania) && (!cultivo || f.cultivo_id === cultivo) && (!via || f.via_id === Number(via))),
    [datos, campania, cultivo, via],
  )
  const viasVisibles = via ? vias.filter((v) => v.id === Number(via)) : vias

  const porSilo = agrupar(filas, (f) => f.silo_id, (f) => `${f.empresa} ${f.silo}`, (f) => [f.empresa, f.silo, TIPOS_SILO[f.tipo], f.cultivo, f.campania]).filter(
    (g) => conCero || g.total !== 0 || Object.values(g.porVia).some((v) => v !== 0),
  )
  const porEmpresa = agrupar(filas, (f) => f.empresa_id, (f) => f.empresa)
  const porCultivo = agrupar(filas, (f) => `${f.cultivo_id}|${f.campania_id}`, (f) => `${f.cultivo} ${f.campania}`, (f) => [f.cultivo, f.campania]).filter((g) => g.total !== 0)
  const total = filas.reduce((t, f) => t + Number(f.kg), 0)

  const exportar = () =>
    exportarCsv(
      'stock-por-silo',
      [
        { titulo: 'Empresa', valor: (g: Grupo) => g.extra[0] },
        { titulo: 'Silo', valor: (g: Grupo) => g.extra[1] },
        { titulo: 'Tipo', valor: (g: Grupo) => g.extra[2] },
        { titulo: 'Cultivo', valor: (g: Grupo) => g.extra[3] },
        { titulo: 'Campaña', valor: (g: Grupo) => g.extra[4] },
        ...viasVisibles.map((v) => ({ titulo: `${v.nombre} (kg)`, valor: (g: Grupo) => g.porVia[v.id] ?? 0 })),
        { titulo: 'Total (kg)', valor: (g: Grupo) => g.total },
      ],
      porSilo,
    )

  if (error) return <ErrorCarga error={error} />
  if (cargando && !datos) return <Cargando />

  return (
    <>
      <div className="filters">
        <select value={campania} onChange={(e) => setCampania(e.target.value)} aria-label="Campaña">
          <option value="">Todas las campañas</option>
          {campanias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
        <select value={cultivo} onChange={(e) => setCultivo(e.target.value)} aria-label="Cultivo">
          <option value="">Todos los cultivos</option>
          {cultivos.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
        <select value={via} onChange={(e) => setVia(e.target.value)} aria-label="Vía">
          <option value="">Todas las vías (consolidado)</option>
          {vias.map((v) => (
            <option key={v.id} value={v.id}>
              {v.nombre}
            </option>
          ))}
        </select>
        <label className="check inline">
          <input type="checkbox" checked={conCero} onChange={(e) => setConCero(e.target.checked)} />
          Mostrar silos vacíos
        </label>
        <button className="outline" onClick={exportar} disabled={!porSilo.length}>
          <FileDown size={16} />
          Exportar
        </button>
      </div>

      <section className="metrics compact">
        {viasVisibles.map((v, i) => (
          <Metric
            key={v.id}
            icon={<Layers />}
            label={v.nombre}
            value={toneladas(filas.filter((f) => f.via_id === v.id).reduce((t, f) => t + Number(f.kg), 0))}
            detail="Stock asignado a la vía"
            tone={i === 0 ? 'amber' : 'blue'}
          />
        ))}
        <Metric icon={<Warehouse />} label={via ? 'Total filtrado' : 'Total consolidado (ambas vías)'} value={toneladas(total)} detail={empresa ? empresa.nombre : 'Ambas empresas'} tone="green" />
      </section>

      {datos && datos.length === 0 ? (
        <Card>
          <Vacio titulo="Todavía no hay silos cargados">Primero cargá campañas y cultivos en Configuración, y luego los silos en la pestaña "Silos y ubicaciones".</Vacio>
        </Card>
      ) : (
        <>
          <div className="two-col">
            {!empresa && <TablaGrupo titulo="Stock por empresa" columna="Empresa" grupos={porEmpresa} vias={viasVisibles} />}
            <TablaGrupo titulo="Stock por cultivo y campaña" columna="Cultivo · Campaña" grupos={porCultivo} vias={viasVisibles} etiqueta={(g) => `${g.extra[0]} · ${g.extra[1]}`} />
          </div>

          <Card titulo="Detalle por silo" detalle="Stock actual discriminado por vía" className="table-card mt">
            {porSilo.length === 0 ? (
              <Vacio titulo="Sin stock para los filtros elegidos" />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      {!empresa && <th>Empresa</th>}
                      <th>Silo / ubicación</th>
                      <th>Cultivo</th>
                      <th>Campaña</th>
                      {viasVisibles.map((v) => (
                        <th key={v.id} className="right">
                          {v.nombre}
                        </th>
                      ))}
                      <th className="right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {porSilo.map((g) => (
                      <tr key={g.clave}>
                        {!empresa && <td>{g.extra[0]}</td>}
                        <td>
                          <b>{g.extra[1]}</b>
                          <small className="muted block">{g.extra[2]}</small>
                        </td>
                        <td>{g.extra[3]}</td>
                        <td>{g.extra[4]}</td>
                        {viasVisibles.map((v) => (
                          <td key={v.id} className="right num">
                            {toneladas(g.porVia[v.id] ?? 0)}
                          </td>
                        ))}
                        <td className="right num">
                          <b>{toneladas(g.total)}</b>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={empresa ? 3 : 4}>Total</td>
                      {viasVisibles.map((v) => (
                        <td key={v.id} className="right num">
                          {toneladas(porSilo.reduce((t, g) => t + (g.porVia[v.id] ?? 0), 0))}
                        </td>
                      ))}
                      <td className="right num">{toneladas(porSilo.reduce((t, g) => t + g.total, 0))}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </>
  )
}

function TablaGrupo({ titulo, columna, grupos, vias, etiqueta = (g) => g.etiqueta }: { titulo: string; columna: string; grupos: Grupo[]; vias: { id: number; nombre: string }[]; etiqueta?: (g: Grupo) => string }) {
  return (
    <Card titulo={titulo} className="table-card">
      {grupos.length === 0 ? (
        <Vacio titulo="Sin stock" />
      ) : (
        <div className="table-wrap">
          <table className="compact">
            <thead>
              <tr>
                <th>{columna}</th>
                {vias.map((v) => (
                  <th key={v.id} className="right">
                    {v.nombre}
                  </th>
                ))}
                <th className="right">Total</th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((g) => (
                <tr key={g.clave}>
                  <td>
                    <b>{etiqueta(g)}</b>
                  </td>
                  {vias.map((v) => (
                    <td key={v.id} className="right num">
                      {toneladas(g.porVia[v.id] ?? 0)}
                    </td>
                  ))}
                  <td className="right num">
                    <b>{toneladas(g.total)}</b>
                  </td>
                </tr>
              ))}
            </tbody>
            {grupos.length > 1 && (
              <tfoot>
                <tr>
                  <td>Total</td>
                  {vias.map((v) => (
                    <td key={v.id} className="right num">
                      {toneladas(grupos.reduce((t, g) => t + (g.porVia[v.id] ?? 0), 0))}
                    </td>
                  ))}
                  <td className="right num">{toneladas(grupos.reduce((t, g) => t + g.total, 0))}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </Card>
  )
}
