import { ChevronDown, Settings } from 'lucide-react'
import { PageHeading } from '../components/PageHeading'

const secciones = [
  ['Empresas', 'Sucesión Indivisa y Sol Negro'],
  ['Campañas', 'Períodos productivos'],
  ['Cultivos', 'Soja, maíz, trigo y más'],
  ['Vías de comercialización', 'Comercial y Canje'],
  ['Ubicaciones', 'Silos, plantas y acopios'],
  ['Usuarios', 'Accesos y permisos'],
]

export function Configuracion() {
  return (
    <>
      <PageHeading eyebrow="ADMINISTRACIÓN" title="Configuración" sub="Catálogos y parámetros de la aplicación." />
      <div className="settings-grid">
        {secciones.map(([titulo, detalle]) => (
          <button className="setting" key={titulo}>
            <div className="setting-icon">
              <Settings size={20} />
            </div>
            <div>
              <b>{titulo}</b>
              <span>{detalle}</span>
            </div>
            <ChevronDown size={18} />
          </button>
        ))}
      </div>
    </>
  )
}
