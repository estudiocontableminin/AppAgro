import { useApp } from '../../context/AppContext'
import { supabase } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import type { Campo, Lote } from '../../lib/db'
import { numero } from '../../lib/format'
import { CatalogoCrud } from '../../components/CatalogoCrud'
import { Card, Vacio } from '../../components/ui'

export function CamposLotes() {
  const { empresa } = useApp()
  const { datos: campos, recargar } = useDatos(async () => {
    if (!empresa) return []
    const { data } = await supabase.from('campos').select('*').eq('empresa_id', empresa.id).order('nombre')
    return (data as Campo[]) ?? []
  }, [empresa?.id])

  if (!empresa)
    return (
      <Card>
        <Vacio titulo="Elegí una empresa">Los campos y lotes se cargan por empresa.</Vacio>
      </Card>
    )

  const nombreCampo = (id: string) => campos?.find((c) => c.id === id)?.nombre ?? ''

  return (
    <>
      <CatalogoCrud<Campo>
        tabla="campos"
        titulo="Campos"
        detalle={`Campos de ${empresa.nombre} (propios o arrendados a terceros).`}
        singular="Campo"
        filtro={{ empresa_id: empresa.id }}
        orden="nombre"
        onCambio={recargar}
        campos={[
          { nombre: 'nombre', etiqueta: 'Nombre', requerido: true, ayuda: 'Ej.: Matorrales, Costa Sacate' },
          { nombre: 'ubicacion', etiqueta: 'Ubicación' },
          { nombre: 'superficie_ha', etiqueta: 'Superficie total (ha)', tipo: 'number', min: 0, paso: '0.01' },
          { nombre: 'activo', etiqueta: 'Activo', tipo: 'checkbox' },
        ]}
        columnas={[
          { titulo: 'Campo', valor: (c) => <b>{c.nombre}</b>, csv: (c) => c.nombre },
          { titulo: 'Ubicación', valor: (c) => c.ubicacion },
          { titulo: 'Superficie', valor: (c) => (c.superficie_ha ? `${numero(c.superficie_ha)} ha` : ''), csv: (c) => c.superficie_ha, derecha: true },
          { titulo: 'Estado', valor: (c) => (c.activo ? 'Activo' : 'Inactivo') },
        ]}
      />
      <div className="mt" />
      <CatalogoCrud<Lote>
        tabla="lotes"
        titulo="Lotes"
        detalle="La siembra y el rinde se registran por lote."
        singular="Lote"
        filtroEn={{ columna: 'campo_id', valores: (campos ?? []).map((c) => c.id) }}
        orden="nombre"
        campos={[
          { nombre: 'campo_id', etiqueta: 'Campo', tipo: 'select', requerido: true, opciones: (campos ?? []).filter((c) => c.activo).map((c) => ({ valor: c.id, texto: c.nombre })) },
          { nombre: 'nombre', etiqueta: 'Lote', requerido: true, ayuda: 'Ej.: Lote 4' },
          { nombre: 'superficie_ha', etiqueta: 'Superficie (ha)', tipo: 'number', min: 0, paso: '0.01' },
          { nombre: 'activo', etiqueta: 'Activo', tipo: 'checkbox' },
        ]}
        columnas={[
          { titulo: 'Campo', valor: (l) => nombreCampo(l.campo_id) },
          { titulo: 'Lote', valor: (l) => <b>{l.nombre}</b>, csv: (l) => l.nombre },
          { titulo: 'Superficie', valor: (l) => (l.superficie_ha ? `${numero(l.superficie_ha)} ha` : ''), csv: (l) => l.superficie_ha, derecha: true },
          { titulo: 'Estado', valor: (l) => (l.activo ? 'Activo' : 'Inactivo') },
        ]}
      />
    </>
  )
}
