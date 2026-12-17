import { useApp } from '../../context/AppContext'
import { useDatos } from '../../lib/hooks'
import { supabase } from '../../lib/supabase'
import type { Arrendatario, Campo, Contrato } from '../../lib/db'
import { enUnidad, fecha, numero } from '../../lib/format'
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
        detalle="Toneladas anuales = hectáreas × qq por ha ÷ 10 (ej.: 1.260 ha × 7 qq ÷ 10 = 882 t). Si cambian las condiciones (por ejemplo, de 7,5 a 7 qq), acortá la vigencia del contrato y cargá uno nuevo: así no cambian los años anteriores."
        singular="Contrato"
        filtro={{ empresa_id: empresaId }}
        orden="fecha_inicio"
        onCambio={recargar}
        // Los contratos suelen pactarse en qq de soja: se proponen por defecto.
        valoresIniciales={{ unidad: 'qq', servicio_riego: false, cultivo_id: cultivos.find((c) => /soja/i.test(c.nombre))?.id ?? '' }}
        calcular={(v) => {
          // Completa las toneladas a partir de hectáreas y qq/ha, si ambos están cargados.
          const ha = Number(v.superficie_ha)
          const qq = Number(v.qq_por_ha)
          return ha > 0 && qq > 0 ? { toneladas_anuales: String(Math.round(((ha * qq) / 10) * 1000) / 1000) } : {}
        }}
        campos={[
          { nombre: 'arrendatario_id', etiqueta: 'Arrendatario', tipo: 'select', requerido: true, opciones: datos.arrendatarios.filter((a) => a.activo).map((a) => ({ valor: a.id, texto: a.razon_social })) },
          { nombre: 'campo_id', etiqueta: 'Campo', tipo: 'select', requerido: true, opciones: datos.campos.filter((c) => c.activo).map((c) => ({ valor: c.id, texto: c.nombre })) },
          { nombre: 'lote', etiqueta: 'Lote / fracción' },
          { nombre: 'cultivo_id', etiqueta: 'Cultivo en que se paga', tipo: 'select', opciones: cultivos.map((c) => ({ valor: c.id, texto: c.nombre })) },
          { nombre: 'superficie_ha', etiqueta: 'Superficie (ha)', tipo: 'number', min: 0, paso: '0.01' },
          { nombre: 'qq_por_ha', etiqueta: 'Quintales por ha por año', tipo: 'number', min: 0, paso: '0.01' },
          { nombre: 'toneladas_anuales', etiqueta: 'Toneladas anuales pactadas', tipo: 'number', requerido: true, min: 0, paso: '0.001', ayuda: 'Se calcula sola con ha y qq/ha (1 t = 10 qq); podés corregirla.' },
          {
            nombre: 'unidad',
            etiqueta: 'Unidad en que se pactó',
            tipo: 'select',
            requerido: true,
            opciones: [
              { valor: 't', texto: 'Toneladas' },
              { valor: 'qq', texto: 'Quintales' },
            ],
            ayuda: 'Cobros y reportes del contrato se muestran en esta unidad.',
          },
          { nombre: 'servicio_riego', etiqueta: 'Incluye servicio de riego', tipo: 'checkbox' },
          { nombre: 'activo', etiqueta: 'Activo', tipo: 'checkbox' },
          { nombre: 'fecha_inicio', etiqueta: 'Vigencia desde', tipo: 'date', requerido: true, ayuda: 'Define el año contractual (ej.: 01/09 → septiembre a agosto).' },
          { nombre: 'fecha_fin', etiqueta: 'Vigencia hasta', tipo: 'date', requerido: true },
          { nombre: 'condiciones', etiqueta: 'Condiciones del contrato', tipo: 'textarea' },
        ]}
        columnas={[
          { titulo: 'Arrendatario', valor: (c) => <b>{nombreArr(c.arrendatario_id)}</b>, csv: (c) => nombreArr(c.arrendatario_id) },
          { titulo: 'Campo / lote', valor: (c) => [nombreCampo(c.campo_id), c.lote].filter(Boolean).join(' · ') },
          {
            titulo: 'Superficie',
            valor: (c) => (c.superficie_ha ? `${numero(c.superficie_ha)} ha${c.qq_por_ha ? ` × ${numero(c.qq_por_ha)} qq` : ''}` : ''),
            csv: (c) => c.superficie_ha,
          },
          { titulo: 'Anual pactado', valor: (c) => enUnidad(c.toneladas_anuales, c.unidad), csv: (c) => Number(c.toneladas_anuales), derecha: true },
          { titulo: 'Riego', valor: (c) => (c.servicio_riego ? 'Sí' : '') },
          { titulo: 'Vigencia', valor: (c) => `${fecha(c.fecha_inicio)} al ${fecha(c.fecha_fin)}` },
          { titulo: 'Estado', valor: (c) => (c.activo ? 'Activo' : 'Inactivo') },
        ]}
      />
    </>
  )
}
