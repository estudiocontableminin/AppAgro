import { useMemo, useState } from 'react'
import { Building2, ChevronDown, LayoutDashboard, LogOut, Menu, Settings, Sprout, Users, Warehouse, X } from 'lucide-react'
import { empresas, moduloDisponible, type Empresa, type Modulo } from '../types'
import { stockDemo } from '../data/demo'
import { Dashboard } from '../modules/Dashboard'
import { Existencias } from '../modules/Existencias'
import { Socios } from '../modules/Socios'
import { Arrendamientos } from '../modules/Arrendamientos'
import { Configuracion } from '../modules/Configuracion'
import { MovimientoModal } from '../modules/MovimientoModal'

const navItems: { id: Modulo; icon: typeof LayoutDashboard; label: string }[] = [
  { id: 'inicio', icon: LayoutDashboard, label: 'Inicio' },
  { id: 'existencias', icon: Warehouse, label: 'Existencias' },
  { id: 'socios', icon: Users, label: 'Cuentas corrientes' },
  { id: 'arrendamientos', icon: Building2, label: 'Arrendamientos' },
]

export function AppShell({ onSignOut }: { onSignOut: () => void }) {
  const [empresa, setEmpresa] = useState<Empresa>('consolidado')
  const [modulo, setModulo] = useState<Modulo>('inicio')
  const [menu, setMenu] = useState(false)
  const [modal, setModal] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const visible = useMemo(() => stockDemo.filter((s) => empresa === 'consolidado' || s.empresa === empresas[empresa]), [empresa])
  const total = visible.reduce((n, s) => n + s.toneladas, 0)

  const go = (m: Modulo) => {
    setModulo(m)
    setMenu(false)
  }
  const cambiarEmpresa = (e: Empresa) => {
    setEmpresa(e)
    if (!moduloDisponible(modulo, e)) setModulo('inicio')
  }

  return (
    <div className="app-shell">
      <aside className={menu ? 'sidebar open' : 'sidebar'}>
        <div className="brand">
          <div className="brand-mark">
            <Sprout size={25} />
          </div>
          <span>Campo Claro</span>
          <button className="close" onClick={() => setMenu(false)}>
            <X size={20} />
          </button>
        </div>
        <p className="section-label">GESTIÓN</p>
        <nav>
          {navItems
            .filter((n) => moduloDisponible(n.id, empresa))
            .map(({ id, icon: Icon, label }) => (
              <button key={id} className={modulo === id ? 'nav-item active' : 'nav-item'} onClick={() => go(id)}>
                <Icon size={19} />
                {label}
              </button>
            ))}
        </nav>
        <div className="sidebar-bottom">
          <button className={modulo === 'configuracion' ? 'nav-item active' : 'nav-item'} onClick={() => go('configuracion')}>
            <Settings size={19} />
            Configuración
          </button>
          <div className="user">
            <div className="avatar">AV</div>
            <div>
              <b>Administrador</b>
              <span>Sesión activa</span>
            </div>
            <button className="signout" onClick={onSignOut} title="Cerrar sesión">
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}

      <main>
        <header>
          <button className="mobile-menu" onClick={() => setMenu(true)}>
            <Menu size={22} />
          </button>
          <div className="company-select">
            <Building2 size={18} />
            <select value={empresa} onChange={(e) => cambiarEmpresa(e.target.value as Empresa)}>
              {Object.entries(empresas).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <ChevronDown size={15} />
          </div>
          <div className="campaign">
            Campaña <b>2026/27</b>
          </div>
        </header>

        <div className="content">
          {notice && (
            <div className="notice">
              {notice}
              <button onClick={() => setNotice(null)}>
                <X size={16} />
              </button>
            </div>
          )}
          {modulo === 'inicio' && <Dashboard empresa={empresa} rows={visible} total={total} go={go} />}
          {modulo === 'existencias' && <Existencias empresa={empresa} rows={visible} total={total} onNew={() => setModal(true)} />}
          {modulo === 'socios' && <Socios />}
          {modulo === 'arrendamientos' && <Arrendamientos />}
          {modulo === 'configuracion' && <Configuracion />}
        </div>
      </main>

      {modal && (
        <MovimientoModal
          onClose={() => setModal(false)}
          onSave={(e) => {
            e.preventDefault()
            setModal(false)
            setNotice('Movimiento registrado correctamente. La persistencia de movimientos se implementará en la siguiente iteración.')
          }}
        />
      )}
    </div>
  )
}
