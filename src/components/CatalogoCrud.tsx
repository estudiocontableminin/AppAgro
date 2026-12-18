import { useState, type ReactNode } from 'react'
import { FileDown, Pencil, Plus, Trash2 } from 'lucide-react'
import { mensajeError, supabase } from '../lib/supabase'
import { exportarCsv } from '../lib/csv'
import { useDatos } from '../lib/hooks'
import { avisar, Cargando, Card, ErrorCarga, Modal, Vacio } from './ui'

// Editor genérico de catálogos (alta, edición, baja) para tablas simples.

export type CampoForm = {
  nombre: string
  etiqueta: string
  tipo?: 'text' | 'number' | 'date' | 'select' | 'checkbox' | 'textarea'
  requerido?: boolean
  opciones?: { valor: string; texto: string }[]
  min?: number
  paso?: string
  ayuda?: string
}

export type ColumnaTabla<T> = { titulo: string; valor: (fila: T) => ReactNode; csv?: (fila: T) => string | number | null; derecha?: boolean }

type Props<T extends { id: string }> = {
  tabla: string
  titulo: string
  detalle?: string
  singular: string
  campos: CampoForm[]
  columnas: ColumnaTabla<T>[]
  filtro?: Record<string, string>
  // Filtro por lista de valores (ej.: lotes de los campos de una empresa).
  filtroEn?: { columna: string; valores: string[] }
  orden: string
  valoresIniciales?: Record<string, unknown>
  soloLectura?: boolean
  onCambio?: () => void
  accionesFila?: (fila: T) => ReactNode
  // Devuelve valores derivados (ej.: toneladas = ha × qq/ha) al cambiar otros campos.
  calcular?: (valores: Valores) => Partial<Valores>
}

type Valores = Record<string, string | boolean>

function aValores(campos: CampoForm[], origen: Record<string, unknown>): Valores {
  const v: Valores = {}
  for (const c of campos) {
    const dato = origen[c.nombre]
    v[c.nombre] = c.tipo === 'checkbox' ? dato !== false : dato === null || dato === undefined ? '' : String(dato)
  }
  return v
}

export function CatalogoCrud<T extends { id: string }>(props: Props<T>) {
  const { tabla, titulo, detalle, singular, campos, columnas, filtro, filtroEn, orden, valoresIniciales = {}, soloLectura, onCambio, accionesFila, calcular } = props
  const [editando, setEditando] = useState<T | 'nuevo' | null>(null)
  const [valores, setValores] = useState<Valores>({})

  const { datos, error, cargando, recargar } = useDatos(async () => {
    let q = supabase.from(tabla).select('*')
    for (const [k, v] of Object.entries(filtro ?? {})) q = q.eq(k, v)
    if (filtroEn) q = q.in(filtroEn.columna, filtroEn.valores.length ? filtroEn.valores : ['00000000-0000-0000-0000-000000000000'])
    const { data, error } = await q.order(orden)
    if (error) throw new Error(mensajeError(error))
    return data as T[]
  }, [tabla, JSON.stringify(filtro), JSON.stringify(filtroEn)])

  const abrir = (fila: T | 'nuevo') => {
    setValores(aValores(campos, fila === 'nuevo' ? { activo: true, activa: true, ...valoresIniciales } : (fila as Record<string, unknown>)))
    setEditando(fila)
  }

  const guardar = async () => {
    const registro: Record<string, unknown> = { ...filtro }
    for (const c of campos) {
      const v = valores[c.nombre]
      if (c.tipo === 'checkbox') registro[c.nombre] = Boolean(v)
      else if (c.tipo === 'number') registro[c.nombre] = v === '' ? null : Number(v)
      else registro[c.nombre] = v === '' ? null : v
    }
    const { error } =
      editando === 'nuevo' ? await supabase.from(tabla).insert(registro) : await supabase.from(tabla).update(registro).eq('id', (editando as T).id)
    if (error) {
      avisar(mensajeError(error), 'error')
      return false
    }
    avisar(`${singular} guardado`)
    recargar()
    onCambio?.()
  }

  const eliminar = async (fila: T) => {
    if (!window.confirm(`¿Eliminar este ${singular.toLowerCase()}? Si está en uso no se podrá eliminar.`)) return
    const { error } = await supabase.from(tabla).delete().eq('id', fila.id)
    if (error) return avisar(mensajeError(error), 'error')
    avisar(`${singular} eliminado`)
    recargar()
    onCambio?.()
  }

  const exportar = () =>
    exportarCsv(
      titulo.toLowerCase().replace(/\s+/g, '-'),
      columnas.map((c) => ({ titulo: c.titulo, valor: (f: T) => (c.csv ? c.csv(f) : String(c.valor(f) ?? '')) })),
      datos ?? [],
    )

  return (
    <Card
      titulo={titulo}
      detalle={detalle}
      className="table-card"
      acciones={
        <>
          <button className="outline" onClick={exportar} disabled={!datos?.length}>
            <FileDown size={16} />
            Exportar
          </button>
          {!soloLectura && (
            <button className="primary" onClick={() => abrir('nuevo')}>
              <Plus size={17} />
              Nuevo
            </button>
          )}
        </>
      }
    >
      {error && <ErrorCarga error={error} />}
      {cargando && !datos && <Cargando />}
      {datos && datos.length === 0 && <Vacio titulo={`Todavía no hay registros de ${titulo.toLowerCase()}`}>{!soloLectura && 'Usá el botón "Nuevo" para cargar el primero.'}</Vacio>}
      {datos && datos.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {columnas.map((c) => (
                  <th key={c.titulo} className={c.derecha ? 'right' : ''}>
                    {c.titulo}
                  </th>
                ))}
                {!soloLectura && <th />}
              </tr>
            </thead>
            <tbody>
              {datos.map((fila) => (
                <tr key={fila.id}>
                  {columnas.map((c) => (
                    <td key={c.titulo} className={c.derecha ? 'right' : ''}>
                      {c.valor(fila)}
                    </td>
                  ))}
                  {!soloLectura && (
                    <td className="row-actions">
                      {accionesFila?.(fila)}
                      <button className="icon-button" onClick={() => abrir(fila)} title="Editar">
                        <Pencil size={16} />
                      </button>
                      <button className="icon-button" onClick={() => eliminar(fila)} title="Eliminar">
                        <Trash2 size={16} />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editando && (
        <Modal titulo={editando === 'nuevo' ? `Nuevo ${singular.toLowerCase()}` : `Editar ${singular.toLowerCase()}`} onCerrar={() => setEditando(null)} onGuardar={guardar}>
          <div className="form-grid">
            {campos.map((c) => (
              <CampoInput key={c.nombre} campo={c} valor={valores[c.nombre]} onCambiar={(v) =>
                  setValores((x) => {
                    const nuevos = { ...x, [c.nombre]: v }
                    const derivados = calcular?.(nuevos) ?? {}
                    // No pisar el campo que el usuario está editando.
                    delete derivados[c.nombre]
                    return { ...nuevos, ...derivados } as Valores
                  })
                } />
            ))}
          </div>
        </Modal>
      )}
    </Card>
  )
}

function CampoInput({ campo, valor, onCambiar }: { campo: CampoForm; valor: string | boolean | undefined; onCambiar: (v: string | boolean) => void }) {
  const { etiqueta, tipo = 'text', requerido, opciones, min, paso, ayuda } = campo
  if (tipo === 'checkbox')
    return (
      <label className="check">
        <input type="checkbox" checked={Boolean(valor)} onChange={(e) => onCambiar(e.target.checked)} />
        {etiqueta}
      </label>
    )
  const valorTexto = typeof valor === 'string' ? valor : ''
  return (
    <label className={tipo === 'textarea' ? 'span-2' : ''}>
      {etiqueta}
      {requerido && ' *'}
      {tipo === 'select' ? (
        <select required={requerido} value={valorTexto} onChange={(e) => onCambiar(e.target.value)}>
          <option value="">Seleccionar…</option>
          {opciones?.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.texto}
            </option>
          ))}
        </select>
      ) : tipo === 'textarea' ? (
        <textarea value={valorTexto} onChange={(e) => onCambiar(e.target.value)} />
      ) : (
        <input type={tipo} required={requerido} min={min} step={paso} value={valorTexto} onChange={(e) => onCambiar(e.target.value)} />
      )}
      {ayuda && <small className="field-help">{ayuda}</small>}
    </label>
  )
}
