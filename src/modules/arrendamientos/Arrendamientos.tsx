import { useState } from 'react'
import { Lock, LockOpen } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { mensajeError, supabase } from '../../lib/supabase'
import { navegar, useDatos } from '../../lib/hooks'
import type { Arrendatario, Campo, Ejercicio } from '../../lib/db'
import { fechaHora, numero } from '../../lib/format'
import { PageHeading } from '../../components/PageHeading'
import { CatalogoCrud } from '../../components/CatalogoCrud'
import { avisar, Tabs } from '../../components/ui'
import { Resumen } from './Resumen'
import { Cobros } from './Cobros'
import { Contratos } from './Contratos'
import { Comparativo } from './Comparativo'
import { PorPeriodo } from './PorPeriodo'

type Seccion = 'resumen' | 'periodos' | 'cobros' | 'contratos' | 'arrendatarios' | 'campos' | 'comparativo'
const SECCIONES: [Seccion, string][] = [
  ['resumen', 'Ejercicio (al 31/12)'],
  ['periodos', 'Por año de contrato'],
  ['cobros', 'Cobros'],
  ['contratos', 'Contratos'],
  ['arrendatarios', 'Arrendatarios'],
  ['campos', 'Campos'],
  ['comparativo', 'Comparativo anual'],
]

const anioActual = new Date().getFullYear()

export function Arrendamientos({ seccion }: { seccion?: string }) {
  const { empresa, esEstudio } = useApp()
  const [anio, setAnio] = useState(anioActual)
  const activa: Seccion = SECCIONES.some(([s]) => s === seccion) ? (seccion as Seccion) : 'resumen'

  const { datos: ejercicio, recargar } = useDatos(async () => {
    if (!empresa) return null
    const { data } = await supabase.from('ejercicios').select('*').eq('empresa_id', empresa.id).eq('anio', anio).maybeSingle()
    return data as Ejercicio | null
  }, [empresa?.id, anio])

  if (!empresa) return null
  const cerrado = ejercicio?.estado === 'cerrado'

  const cambiarEstado = async () => {
    const accion = cerrado ? 'reabrir' : 'cerrar'
    if (!window.confirm(`¿Seguro que querés ${accion} el ejercicio ${anio}?${cerrado ? '' : ' No se podrán cargar ni modificar cobros ni ajustes de ese año.'}`)) return
    const { error } = await supabase
      .from('ejercicios')
      .upsert({ empresa_id: empresa.id, anio, estado: cerrado ? 'abierto' : 'cerrado', updated_at: new Date().toISOString() }, { onConflict: 'empresa_id,anio' })
    if (error) return avisar(mensajeError(error), 'error')
    avisar(`Ejercicio ${anio} ${cerrado ? 'reabierto' : 'cerrado'}`)
    recargar()
  }

  const usaAnio = activa === 'resumen' || activa === 'cobros'
  const anios = Array.from({ length: anioActual - 2019 + 2 }, (_, i) => anioActual + 1 - i)

  return (
    <>
      <PageHeading eyebrow={`${empresa.nombre.toUpperCase()} · EJERCICIO AL 31/12`} title="Arrendamientos" sub="Contratos en toneladas, devengado mensual, cobros por año de contrato, retenciones y neto percibido.">
        {usaAnio && (
          <div className="year-picker">
            <select value={anio} onChange={(e) => setAnio(Number(e.target.value))} aria-label="Ejercicio">
              {anios.map((a) => (
                <option key={a} value={a}>
                  Ejercicio {a}
                </option>
              ))}
            </select>
            <span className={`pill ${cerrado ? 'anulado' : 'commercial'}`} title={ejercicio ? `Actualizado ${fechaHora(ejercicio.updated_at)}` : ''}>
              {cerrado ? 'Cerrado' : 'Abierto'}
            </span>
            {esEstudio && (
              <button className="outline" onClick={cambiarEstado}>
                {cerrado ? <LockOpen size={16} /> : <Lock size={16} />}
                {cerrado ? 'Reabrir' : 'Cerrar ejercicio'}
              </button>
            )}
          </div>
        )}
      </PageHeading>

      <Tabs items={SECCIONES} activo={activa} onCambiar={(s) => navegar(`arrendamientos/${s}`)} />

      {activa === 'resumen' && <Resumen empresaId={empresa.id} anio={anio} cerrado={cerrado} />}
      {activa === 'periodos' && <PorPeriodo empresaId={empresa.id} />}
      {activa === 'cobros' && <Cobros empresaId={empresa.id} anio={anio} cerrado={cerrado} />}
      {activa === 'contratos' && <Contratos empresaId={empresa.id} />}
      {activa === 'comparativo' && <Comparativo empresaId={empresa.id} />}
      {activa === 'arrendatarios' && (
        <CatalogoCrud<Arrendatario>
          tabla="arrendatarios"
          titulo="Arrendatarios"
          singular="Arrendatario"
          filtro={{ empresa_id: empresa.id }}
          orden="razon_social"
          campos={[
            { nombre: 'razon_social', etiqueta: 'Razón social / nombre', requerido: true },
            { nombre: 'cuit', etiqueta: 'CUIT' },
            { nombre: 'contacto', etiqueta: 'Contacto' },
            { nombre: 'activo', etiqueta: 'Activo', tipo: 'checkbox' },
          ]}
          columnas={[
            { titulo: 'Arrendatario', valor: (a) => <b>{a.razon_social}</b>, csv: (a) => a.razon_social },
            { titulo: 'CUIT', valor: (a) => a.cuit },
            { titulo: 'Contacto', valor: (a) => a.contacto },
            { titulo: 'Estado', valor: (a) => (a.activo ? 'Activo' : 'Inactivo') },
          ]}
        />
      )}
      {activa === 'campos' && (
        <CatalogoCrud<Campo>
          tabla="campos"
          titulo="Campos"
          singular="Campo"
          filtro={{ empresa_id: empresa.id }}
          orden="nombre"
          campos={[
            { nombre: 'nombre', etiqueta: 'Nombre', requerido: true },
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
      )}
    </>
  )
}
