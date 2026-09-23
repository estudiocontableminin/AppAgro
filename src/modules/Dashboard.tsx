import { ArrowDownLeft, ArrowUpRight, BarChart3, Building2, FileDown, MoreHorizontal, Users, Warehouse } from 'lucide-react'
import type { Empresa, Modulo, Stock } from '../types'
import { Activity, Metric } from '../components/Metric'
import { PageHeading } from '../components/PageHeading'
import { sumarVia, toneladas } from '../lib/format'

type Props = { empresa: Empresa; rows: Stock[]; total: number; go: (m: Modulo) => void }

export function Dashboard({ empresa, rows, total, go }: Props) {
  const porEmpresa = Object.entries(
    rows.reduce<Record<string, number>>((acc, s) => ({ ...acc, [s.empresa]: (acc[s.empresa] ?? 0) + s.toneladas }), {}),
  )

  return (
    <>
      <PageHeading eyebrow="RESUMEN GENERAL" title="Buen día, Administrador" sub="Así está la operación al día de hoy.">
        <button className="outline">
          <FileDown size={17} />
          Exportar resumen
        </button>
      </PageHeading>

      <section className="metrics">
        <Metric icon={<Warehouse />} label="Stock disponible" value={toneladas(total)} detail="En todos los depósitos" tone="green" />
        <Metric icon={<BarChart3 />} label="Vía comercial" value={toneladas(sumarVia(rows, 'Comercial'))} detail="Stock asignado" tone="amber" />
        {empresa !== 'sucesion' && <Metric icon={<Users />} label="Saldo socios" value="$ 12.480.000" detail="Sol Negro · 4 socios" tone="blue" />}
        {empresa !== 'solnegro' && <Metric icon={<Building2 />} label="Arrendamientos" value="1.240 qq" detail="Pendiente de cobro" tone="purple" />}
      </section>

      <section className="two-col">
        <div className="card">
          <div className="card-head">
            <div>
              <h2>Stock por empresa</h2>
              <p>Existencias actuales</p>
            </div>
            <button className="text-button" onClick={() => go('existencias')}>
              Ver detalle
            </button>
          </div>
          {porEmpresa.map(([nombre, valor], i) => (
            <div className="bar-row" key={nombre}>
              <div className="bar-label">
                <span>
                  <i className={`dot d${i}`} />
                  {nombre}
                </span>
                <b>{toneladas(valor)}</b>
              </div>
              <div className="bar">
                <span className={`fill f${i}`} style={{ width: `${(valor / total) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h2>Actividad reciente</h2>
              <p>Últimos movimientos cargados</p>
            </div>
            <MoreHorizontal size={20} />
          </div>
          <Activity icon={<ArrowDownLeft />} title="Ingreso de cosecha" desc="Silo bolsa 01 · Soja" value="+ 85,4 t" />
          <Activity icon={<ArrowUpRight />} title="Venta de grano" desc="Acopio La Unión · Soja" value="− 32,0 t" />
          <Activity icon={<ArrowDownLeft />} title="Cobro de arrendamiento" desc="Contrato La Esperanza" value="+ 180 qq" />
        </div>
      </section>
    </>
  )
}
