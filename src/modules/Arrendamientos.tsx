import { ArrowDownLeft, BarChart3, Building2, Plus } from 'lucide-react'
import { Metric } from '../components/Metric'
import { PageHeading } from '../components/PageHeading'
import { contratosDemo } from '../data/demo'

export function Arrendamientos() {
  return (
    <>
      <PageHeading eyebrow="SUCESIÓN INDIVISA · EJERCICIO 2026" title="Arrendamientos" sub="Seguimiento de contratos, devengamientos y cobros.">
        <button className="primary">
          <Plus size={18} />
          Nuevo contrato
        </button>
      </PageHeading>

      <div className="metrics compact">
        <Metric icon={<Building2 />} label="Devengado" value="2.400 qq" detail="Ejercicio 2026" tone="purple" />
        <Metric icon={<ArrowDownLeft />} label="Cobrado" value="1.160 qq" detail="48,3% del devengado" tone="green" />
        <Metric icon={<BarChart3 />} label="Pendiente" value="1.240 qq" detail="3 contratos vigentes" tone="amber" />
      </div>

      <div className="card table-card">
        <div className="card-head">
          <div>
            <h2>Contratos del ejercicio</h2>
            <p>Estado de quintales pactados y cobrados</p>
          </div>
          <button className="text-button">Ver todos</button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Arrendatario</th>
                <th>Campo / lote</th>
                <th className="right">Pactado</th>
                <th className="right">Devengado</th>
                <th className="right">Pendiente</th>
              </tr>
            </thead>
            <tbody>
              {contratosDemo.map((c) => (
                <tr key={c.arrendatario}>
                  <td>
                    <b>{c.arrendatario}</b>
                  </td>
                  <td>{c.campo}</td>
                  <td className="right">{c.pactado}</td>
                  <td className="right">{c.devengado}</td>
                  <td className="right warning">
                    <b>{c.pendiente}</b>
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
