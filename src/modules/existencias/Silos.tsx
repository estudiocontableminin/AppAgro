import { useApp } from '../../context/AppContext'
import type { Silo } from '../../lib/db'
import { CatalogoCrud } from '../../components/CatalogoCrud'
import { TIPOS_SILO } from './stock'

export function Silos() {
  const { empresa, empresas, cultivos, campanias } = useApp()
  const nombre = <T extends { id: string; nombre: string }>(lista: T[], id: string) => lista.find((x) => x.id === id)?.nombre ?? ''

  return (
    <CatalogoCrud<Silo>
      tabla="silos"
      titulo="Silos y ubicaciones"
      detalle={empresa ? `Lugares de almacenaje de ${empresa.nombre}. Un silo por cultivo y campaña: el nombre se puede repetir (ej.: Silo bolsa 1 de trigo y de soja).` : 'Vista consolidada (solo lectura): elegí una empresa para cargar silos'}
      singular="Silo"
      soloLectura={!empresa}
      filtro={empresa ? { empresa_id: empresa.id } : undefined}
      orden="nombre"
      campos={[
        { nombre: 'nombre', etiqueta: 'Nombre / identificación', requerido: true },
        { nombre: 'tipo', etiqueta: 'Tipo', tipo: 'select', requerido: true, opciones: Object.entries(TIPOS_SILO).map(([valor, texto]) => ({ valor, texto })) },
        { nombre: 'cultivo_id', etiqueta: 'Cultivo', tipo: 'select', requerido: true, opciones: cultivos.filter((c) => c.activo).map((c) => ({ valor: c.id, texto: c.nombre })) },
        { nombre: 'campania_id', etiqueta: 'Campaña', tipo: 'select', requerido: true, opciones: campanias.map((c) => ({ valor: c.id, texto: c.nombre })) },
        { nombre: 'ubicacion', etiqueta: 'Ubicación', ayuda: 'Campo, planta o acopio donde está' },
        { nombre: 'activo', etiqueta: 'Activo', tipo: 'checkbox' },
        { nombre: 'observaciones', etiqueta: 'Observaciones', tipo: 'textarea' },
      ]}
      columnas={[
        ...(empresa ? [] : [{ titulo: 'Empresa', valor: (s: Silo) => nombre(empresas, s.empresa_id) }]),
        { titulo: 'Silo', valor: (s) => <b>{s.nombre}</b>, csv: (s) => s.nombre },
        { titulo: 'Tipo', valor: (s) => TIPOS_SILO[s.tipo] },
        { titulo: 'Cultivo', valor: (s) => nombre(cultivos, s.cultivo_id) },
        { titulo: 'Campaña', valor: (s) => nombre(campanias, s.campania_id) },
        { titulo: 'Ubicación', valor: (s) => s.ubicacion },
        { titulo: 'Estado', valor: (s) => (s.activo ? 'Activo' : 'Inactivo') },
      ]}
    />
  )
}
