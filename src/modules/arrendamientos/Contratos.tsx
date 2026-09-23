import { useApp } from '../../context/AppContext'
import { useDatos } from '../../lib/hooks'
import { supabase } from '../../lib/supabase'
import type { Arrendatario, Campo, Contrato } from '../../lib/db'
import { fecha, numero, quintales } from '../../lib/format'
import { CatalogoCrud } from '../../components/CatalogoCrud'
import { Cargando } from '../../components/ui'

export function Contratos({ empresaId }: { empresaId: string }) {
  const { cultivos } = useApp()
  const { datos, recargar } = useDatos(async () => {
    const [a, c] = await Promise.all([
      supabase.from('arrendatarios').select('*').eq('empresa_id', empresaId).order('razon_social'),
      supabase.from('campos').select('*').eq('empresa_id', empresaId).order('nombre'),
    ])
    return { arrendatarios: (a.data as Arrendatario[]) ?? [], campos: (c.data as Campo[]) ?? [] }
  }, [empresaId])

  if (!datos) return <Cargando />
  const nombreArr = (id: string) => datos.arrendatarios.find((a) => a.id === id)?.razon_social ?? ''
  const nombreCampo = (id: string) => datos.campos.find((c) => c.id === id)?.nombre ?? ''

  return (
    <>
      {(datos.arrendatarios.length === 0 || datos.campos.length === 0) && (
        <p className="error-box">Antes de cargar un contrato, cargá al menos un arrendatario y un campo en sus pestañas.</p>
      )}
      <CatalogoCrud<Contrato>
        tabla="contratos_arrendamiento"
        titulo="Contratos de arrendamiento"
        detalle="El devengado se calcula automáticamente cada mes: quintales anuales ÷ 12, prorrateado en meses incompletos."
        singular="Contrato"
        filtro={{ empresa_id: empresaId }}
        orden="fecha_inicio"
        onCambio={recargar}
        campos={[
          { nombre: 'arrendatario_id', etiqueta: 'Arrendatario', tipo: 'select', requerido: true, opciones: datos.arrendatarios.filter((a) => a.activo).map((a) => ({ valor: a.id, texto: a.razon_social })) },
          { nombre: 'campo_id', etiqueta: 'Campo', tipo: 'select', requerido: true, opciones: datos.campos.filter((c) => c.activo).map((c) => ({ valor: c.id, texto: c.nombre })) },
          { nombre: 'lote', etiqueta: 'Lote / fracción' },
          { nombre: 'superficie_ha', etiqueta: 'Superficie (ha)', tipo: 'number', min: 0, paso: '0.01' },
          { nombre: 'cultivo_id', etiqueta: 'Cultivo en que se paga', tipo: 'select', opciones: cultivos.map((c) => ({ valor: c.id, texto: c.nombre })) },
          { nombre: 'quintales_anuales', etiqueta: 'Quintales pactados por año', tipo: 'number', requerido: true, min: 0, paso: '0.01' },
          { nombre: 'fecha_inicio', etiqueta: 'Vigencia desde', tipo: 'date', requerido: true },
          { nombre: 'fecha_fin', etiqueta: 'Vigencia hasta', tipo: 'date', requerido: true },
          { nombre: 'activo', etiqueta: 'Activo', tipo: 'checkbox' },
          { nombre: 'condiciones', etiqueta: 'Condiciones del contrato', tipo: 'textarea' },
        ]}
        columnas={[
          { titulo: 'Arrendatario', valor: (c) => <b>{nombreArr(c.arrendatario_id)}</b>, csv: (c) => nombreArr(c.arrendatario_id) },
          { titulo: 'Campo / lote', valor: (c) => [nombreCampo(c.campo_id), c.lote].filter(Boolean).join(' · ') },
          { titulo: 'Superficie', valor: (c) => (c.superficie_ha ? `${numero(c.superficie_ha)} ha` : ''), csv: (c) => c.superficie_ha, derecha: true },
          { titulo: 'QQ anuales', valor: (c) => quintales(c.quintales_anuales), csv: (c) => Number(c.quintales_anuales), derecha: true },
          { titulo: 'Vigencia', valor: (c) => `${fecha(c.fecha_inicio)} al ${fecha(c.fecha_fin)}` },
          { titulo: 'Estado', valor: (c) => (c.activo ? 'Activo' : 'Inactivo') },
        ]}
      />
    </>
  )
}
