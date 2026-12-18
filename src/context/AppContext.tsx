import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import type { Campania, Cultivo, Empresa, Perfil, Via } from '../lib/db'

// 'consolidado' o el código de la empresa (sucesion / solnegro).
export type Seleccion = string

type Contexto = {
  perfil: Perfil
  esEstudio: boolean
  empresas: Empresa[]
  vias: Via[]
  campanias: Campania[]
  cultivos: Cultivo[]
  seleccion: Seleccion
  empresa: Empresa | null
  setSeleccion: (s: Seleccion) => void
  recargarCatalogos: () => void
  nombreVia: (id: number) => string
}

const AppContext = createContext<Contexto | null>(null)

const CLAVE_SELECCION = 'torrespasquini.empresa'

function leerSeleccion() {
  try {
    return localStorage.getItem(CLAVE_SELECCION) ?? 'consolidado'
  } catch {
    return 'consolidado'
  }
}

export function AppProvider({ perfil, children }: { perfil: Perfil; children: ReactNode }) {
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [vias, setVias] = useState<Via[]>([])
  const [campanias, setCampanias] = useState<Campania[]>([])
  const [cultivos, setCultivos] = useState<Cultivo[]>([])
  const [seleccion, setSeleccionState] = useState<Seleccion>(leerSeleccion)
  const [listo, setListo] = useState(false)

  const recargarCatalogos = useCallback(async () => {
    const [e, v, c, cu] = await Promise.all([
      supabase.from('empresas').select('*').order('nombre'),
      supabase.from('vias').select('*').order('id'),
      supabase.from('campanias').select('*').order('fecha_desde', { ascending: false }),
      supabase.from('cultivos').select('*').order('nombre'),
    ])
    setEmpresas((e.data as Empresa[]) ?? [])
    setVias((v.data as Via[]) ?? [])
    setCampanias((c.data as Campania[]) ?? [])
    setCultivos((cu.data as Cultivo[]) ?? [])
    setListo(true)
  }, [])

  useEffect(() => {
    void recargarCatalogos()
  }, [recargarCatalogos])

  const setSeleccion = (s: Seleccion) => {
    setSeleccionState(s)
    try {
      localStorage.setItem(CLAVE_SELECCION, s)
    } catch {
      // Sin almacenamiento local: la selección vale solo para esta sesión.
    }
  }

  const empresa = empresas.find((e) => e.codigo === seleccion) ?? null
  const nombreVia = (id: number) => vias.find((v) => v.id === id)?.nombre ?? `Vía ${id}`

  if (!listo) return <div className="loading-screen">Cargando datos…</div>

  return (
    <AppContext.Provider
      value={{
        perfil,
        esEstudio: perfil.rol === 'estudio',
        empresas,
        vias,
        campanias,
        cultivos,
        seleccion: empresa ? seleccion : 'consolidado',
        empresa,
        setSeleccion,
        recargarCatalogos: () => void recargarCatalogos(),
        nombreVia,
      }}
    >
      {children}
    </AppContext.Provider>
  )
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp debe usarse dentro de AppProvider')
  return ctx
}
