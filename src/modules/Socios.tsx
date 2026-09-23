import { BarChart3, FileDown, Plus, Users } from 'lucide-react'
import { Metric } from '../components/Metric'
import { PageHeading } from '../components/PageHeading'
import { sociosDemo } from '../data/demo'

export function Socios() {
  return (
    <>
      <PageHeading eyebrow="SOL NEGRO" title="Cuentas corrientes" sub="Saldos y movimientos de los socios.">
        <button className="primary">
          <Plus size={18} />
          Nuevo movimiento
        </button>
      </PageHeading>

      <div className="metrics compact">
        <Metric icon={<Users />} label="Socios activos" value="4" detail="" tone="blue" />
        <Metric icon={<BarChart3 />} label="Saldo total" value="$ 12.480.000" detail="A favor de socios" tone="green" />
      </div>

      <div className="card table-card">
        <div className="card-head">
          <div>
            <h2>Estado de cuenta por socio</h2>
            <p>Saldo actualizado al 17 sep. 2026</p>
          </div>
          <button className="outline">
            <FileDown size={16} />
            Exportar
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Socio</th>
                <th>Último concepto</th>
                <th className="right">Saldo</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sociosDemo.map((s) => (
                <tr key={s.nombre}>
                  <td>
                    <b>{s.nombre}</b>
                  </td>
                  <td>{s.ultimoConcepto}</td>
                  <td className="right positive">
                    <b>{s.saldo}</b>
                  </td>
                  <td>
                    <button className="text-button">Ver cuenta</button>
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
