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
  // Un solo cuadro, como en la planilla: cada empresa con su stock por cultivo y campaña, y el subtotal de la empresa.
  const porEmpresa = agrupar(filas, (f) => f.empresa_id, (f) => f.empresa)
    .map((e) => ({
      ...e,
      cultivos: agrupar(
        filas.filter((f) => f.empresa_id === e.clave),
        (f) => `${f.cultivo_id}|${f.campania_id}`,
        (f) => `${f.cultivo} ${f.campania}`,
        (f) => [f.cultivo, f.campania],
      ).filter((g) => g.total !== 0 || Object.values(g.porVia).some((v) => v !== 0)),
    }))
    .filter((e) => e.cultivos.length > 0)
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
          <TablaStock empresas={porEmpresa} vias={viasVisibles} conEmpresa={!empresa} />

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

type EmpresaStock = Grupo & { cultivos: Grupo[] }

function TablaStock({ empresas, vias, conEmpresa }: { empresas: EmpresaStock[]; vias: { id: number; nombre: string }[]; conEmpresa: boolean }) {
  const celdas = (g: { porVia: Record<number, number>; total: number }) => (
    <>
      {vias.map((v) => (
        <td key={v.id} className="right num">
          {toneladas(g.porVia[v.id] ?? 0)}
        </td>
      ))}
      <td className="right num">
        <b>{toneladas(g.total)}</b>
      </td>
    </>
  )
  const general = {
    porVia: Object.fromEntries(vias.map((v) => [v.id, empresas.reduce((t, e) => t + (e.porVia[v.id] ?? 0), 0)])),
    total: empresas.reduce((t, e) => t + e.total, 0),
  }
  return (
    <Card titulo={conEmpresa ? 'Stock por empresa, cultivo y campaña' : 'Stock por cultivo y campaña'} className="table-card">
      {empresas.length === 0 ? (
        <Vacio titulo="Sin stock" />
      ) : (
        <div className="table-wrap">
          <table className="compact">
            <thead>
              <tr>
                <th>{conEmpresa ? 'Empresa / Cultivo · Campaña' : 'Cultivo · Campaña'}</th>
                {vias.map((v) => (
                  <th key={v.id} className="right">
                    {v.nombre}
                  </th>
                ))}
                <th className="right">Total</th>
              </tr>
            </thead>
            {empresas.map((e) => (
              <tbody key={e.clave}>
                {conEmpresa && (
                  <tr className="fila-grupo">
                    <td colSpan={vias.length + 2}>{e.etiqueta}</td>
                  </tr>
                )}
                {e.cultivos.map((g) => (
                  <tr key={g.clave}>
                    <td className={conEmpresa ? 'sangria' : undefined}>
                      <b>
                        {g.extra[0]} · {g.extra[1]}
                      </b>
                    </td>
                    {celdas(g)}
                  </tr>
                ))}
                {conEmpresa && (
                  <tr className="fila-subtotal">
                    <td>Total {e.etiqueta}</td>
                    {celdas(e)}
                  </tr>
                )}
              </tbody>
            ))}
            {(conEmpresa ? empresas.length > 1 : empresas[0].cultivos.length > 1) && (
              <tfoot>
                <tr>
                  <td>{conEmpresa ? 'Total general' : 'Total'}</td>
                  {celdas(general)}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </Card>
  )
}
