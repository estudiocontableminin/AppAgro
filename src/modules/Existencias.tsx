import { ArrowDownLeft, FileDown, MoreHorizontal, Plus, Warehouse } from 'lucide-react'
import type { Empresa, Stock } from '../types'
import { Metric } from '../components/Metric'
import { PageHeading } from '../components/PageHeading'
import { sumarVia, toneladas } from '../lib/format'

type Props = { empresa: Empresa; rows: Stock[]; total: number; onNew: () => void }

export function Existencias({ empresa, rows, total, onNew }: Props) {
  return (
    <>
      <PageHeading eyebrow="EXISTENCIAS" title="Stock de granos" sub="Control de depósitos, cultivos y vías de comercialización.">
        {empresa !== 'consolidado' && (
          <button className="primary" onClick={onNew}>
            <Plus size={18} />
            Nuevo movimiento
          </button>
        )}
      </PageHeading>

      <div className="filters">
        <select>
          <option>Todos los cultivos</option>
          <option>Soja</option>
          <option>Maíz</option>
        </select>
        <select>
          <option>Todas las vías</option>
          <option>Comercial</option>
          <option>Canje</option>
        </select>
        <button className="outline">
          <FileDown size={16} />
          Exportar
        </button>
      </div>

      <section className="metrics compact">
        <Metric icon={<Warehouse />} label="Stock total" value={toneladas(total)} detail="Todos los silos" tone="green" />
        <Metric icon={<ArrowDownLeft />} label="Vía comercial" value={toneladas(sumarVia(rows, 'Comercial'))} detail="" tone="amber" />
        <Metric icon={<ArrowDownLeft />} label="Vía canje" value={toneladas(sumarVia(rows, 'Canje'))} detail="" tone="blue" />
      </section>

      <div className="card table-card">
        <div className="card-head">
          <div>
            <h2>Detalle por silo</h2>
            <p>Stock disponible por cultivo y vía</p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Empresa</th>
                <th>Ubicación</th>
                <th>Cultivo</th>
                <th>Vía</th>
                <th className="right">Stock</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((s, i) => (
                <tr key={i}>
                  <td>{s.empresa}</td>
                  <td>
                    <b>{s.ubicacion}</b>
                  </td>
                  <td>{s.cultivo}</td>
                  <td>
                    <span className={`pill ${s.via === 'Comercial' ? 'commercial' : 'canje'}`}>{s.via}</span>
                  </td>
                  <td className="right">
                    <b>{toneladas(s.toneladas)}</b>
                  </td>
                  <td>
                    <button className="icon-button">
                      <MoreHorizontal size={19} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}
