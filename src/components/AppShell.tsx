import { useState } from 'react'
import { ArrowLeftRight, Building2, ChevronDown, LayoutDashboard, LogOut, Menu, Settings, Users, Warehouse, X } from 'lucide-react'
import { Logo, NOMBRE_APP } from './Logo'
import { supabase } from '../lib/supabase'
import { navegar, useRuta } from '../lib/hooks'
import { useApp } from '../context/AppContext'
import { Inicio } from '../modules/Inicio'
import { Existencias } from '../modules/existencias/Existencias'
import { Socios } from '../modules/socios/Socios'
import { Arrendamientos } from '../modules/arrendamientos/Arrendamientos'
import { Configuracion } from '../modules/config/Configuracion'
import { EntreEmpresas } from '../modules/empresas/EntreEmpresas'

type Modulo = 'inicio' | 'existencias' | 'socios' | 'empresas' | 'arrendamientos' | 'configuracion'

export function AppShell() {
  const { perfil, empresas, empresa, seleccion, setSeleccion } = useApp()
  const ruta = useRuta()
  const [menu, setMenu] = useState(false)

  // Cuentas corrientes: empresas con socios (y consolidado); Arrendamientos solo para la que arrienda.
  const disponible = (m: Modulo) => {
    if (m === 'socios') return !empresa || empresa.usa_socios
    if (m === 'arrendamientos') return Boolean(empresa?.usa_arrendamientos)
    return true
  }
  const pedido = (ruta[0] ?? 'inicio') as Modulo
  const modulo: Modulo = disponible(pedido) ? pedido : 'inicio'

  const nav: { id: Modulo; icon: typeof LayoutDashboard; texto: string }[] = [
    { id: 'inicio', icon: LayoutDashboard, texto: 'Inicio' },
    { id: 'existencias', icon: Warehouse, texto: 'Existencias' },
    { id: 'socios', icon: Users, texto: 'Cuentas corrientes' },
    { id: 'empresas', icon: ArrowLeftRight, texto: 'Entre empresas' },
    { id: 'arrendamientos', icon: Building2, texto: 'Arrendamientos' },
  ]

  const ir = (m: Modulo) => {
    navegar(m)
    setMenu(false)
  }

  const iniciales = (perfil.nombre || perfil.email)
    .split(/[\s@.]+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')

  return (
    <div className="app-shell">
      <aside className={menu ? 'sidebar open' : 'sidebar'}>
        <div className="brand">
          <div className="brand-mark">
            <Logo size={25} />
          </div>
          <span>{NOMBRE_APP}</span>
          <button className="close" onClick={() => setMenu(false)} aria-label="Cerrar menú">
            <X size={20} />
          </button>
        </div>
        <p className="section-label">GESTIÓN</p>
        <nav>
          {nav
            .filter((n) => disponible(n.id))
            .map(({ id, icon: Icon, texto }) => (
              <button key={id} className={modulo === id ? 'nav-item active' : 'nav-item'} onClick={() => ir(id)}>
                <Icon size={19} />
                {texto}
              </button>
            ))}
        </nav>
        <div className="sidebar-bottom">
          <button className={modulo === 'configuracion' ? 'nav-item active' : 'nav-item'} onClick={() => ir('configuracion')}>
            <Settings size={19} />
            Configuración
          </button>
          <div className="user">
            <div className="avatar">{iniciales}</div>
            <div>
              <b>{perfil.nombre || perfil.email}</b>
              <span>{perfil.rol === 'estudio' ? 'Estudio contable' : 'Cliente'}</span>
            </div>
            <button className="signout" onClick={() => supabase.auth.signOut()} title="Cerrar sesión">
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}

      <main>
        <header>
          <button className="mobile-menu" onClick={() => setMenu(true)} aria-label="Abrir menú">
            <Menu size={22} />
          </button>
          <div className="company-select">
            <Building2 size={18} />
            <select value={seleccion} onChange={(e) => setSeleccion(e.target.value)} aria-label="Empresa">
              <option value="consolidado">Vista consolidada</option>
              {empresas.map((e) => (
                <option key={e.id} value={e.codigo}>
                  {e.nombre}
                </option>
              ))}
            </select>
            <ChevronDown size={15} />
          </div>
          <div className="campaign">{perfil.rol === 'estudio' ? 'Acceso estudio contable' : 'Acceso cliente'}</div>
        </header>

        <div className="content">
          {modulo === 'inicio' && <Inicio />}
          {modulo === 'existencias' && <Existencias seccion={ruta[1]} />}
          {modulo === 'socios' && <Socios seccion={ruta[1]} id={ruta[2]} />}
          {modulo === 'empresas' && <EntreEmpresas />}
          {modulo === 'arrendamientos' && <Arrendamientos seccion={ruta[1]} />}
          {modulo === 'configuracion' && <Configuracion seccion={ruta[1]} />}
        </div>
      </main>
    </div>
  )
}
