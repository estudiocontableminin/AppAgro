import { useState } from 'react'
import { FileDown, Pencil, Plus, Sprout, Trash2, Warehouse, Wheat } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { mensajeError, supabase } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import type { Campo, Lote, Produccion as FilaProduccion, Siembra } from '../../lib/db'
import { numero, sumar, toneladas } from '../../lib/format'
import { exportarCsv } from '../../lib/csv'
import { Metric } from '../../components/Metric'
import { avisar, Cargando, Card, ErrorCarga, Modal, Vacio } from '../../components/ui'

// Rinde (qq/ha) = kg cosechados / ha / 100, como en la planilla de producción.
const rinde = (kg: number, ha: number) => (ha > 0 ? kg / ha / 100 : 0)

export function Produccion() {
  const { empresa, campanias, cultivos, vias } = useApp()
  const [campania, setCampania] = useState(campanias[0]?.id ?? '')
  const [editando, setEditando] = useState<Siembra | 'nueva' | null>(null)

  const { datos, error, cargando, recargar } = useDatos(async () => {
    let q = supabase.from('v_produccion').select('*').eq('campania_id', campania)
    if (empresa) q = q.eq('empresa_id', empresa.id)
    const { data, error } = await q.order('empresa').order('campo').order('lote')
    if (error) throw new Error(mensajeError(error))
    return data as FilaProduccion[]
  }, [empresa?.id, campania])

  if (!campanias.length)
    return (
      <Card>
        <Vacio titulo="Primero cargá una campaña">En Configuración → Campañas.</Vacio>
      </Card>
    )
  if (error) return <ErrorCarga error={error} />
  if (cargando && !datos) return <Cargando />

  const filas = datos ?? []
  const ha = sumar(filas, (f) => f.superficie_ha)
  const kg = sumar(filas, (f) => f.kg)

  // Totales por cultivo (rinde ponderado por superficie).
  const porCultivo = [...new Set(filas.map((f) => f.cultivo))].map((c) => {
    const del = filas.filter((f) => f.cultivo === c)
    return { cultivo: c, ha: sumar(del, (f) => f.superficie_ha), kg: sumar(del, (f) => f.kg), v1: sumar(del, (f) => f.kg_via1), v2: sumar(del, (f) => f.kg_via2) }
  })

  const eliminar = async (id: string) => {
    if (!window.confirm('¿Eliminar esta siembra?')) return
    const { error } = await supabase.from('siembras').delete().eq('id', id)
    if (error) return avisar(mensajeError(error), 'error')
    avisar('Siembra eliminada')
    recargar()
  }

  const exportar = () =>
    exportarCsv(
      'produccion',
      [
        { titulo: 'Empresa', valor: (f: FilaProduccion) => f.empresa },
        { titulo: 'Campo', valor: (f) => f.campo },
        { titulo: 'Lote', valor: (f) => f.lote },
        { titulo: 'Cultivo', valor: (f) => f.cultivo },
        { titulo: 'Hectáreas', valor: (f) => Number(f.superficie_ha) },
        { titulo: 'Kilos cosechados', valor: (f) => Number(f.kg) },
        ...vias.map((v) => ({ titulo: `Kilos ${v.nombre}`, valor: (f: FilaProduccion) => Number(v.id === 1 ? f.kg_via1 : f.kg_via2) })),
        { titulo: 'Rinde (qq/ha)', valor: (f) => Math.round(rinde(Number(f.kg), Number(f.superficie_ha)) * 100) / 100 },
      ],
      filas,
    )

  return (
    <>
      <div className="filters">
        <select value={campania} onChange={(e) => setCampania(e.target.value)} aria-label="Campaña">
          {campanias.map((c) => (
            <option key={c.id} value={c.id}>
              Campaña {c.nombre}
            </option>
          ))}
        </select>
        <span className="hint">Los kilos salen de los ingresos por cosecha que indican el lote de origen.</span>
        <button className="outline" onClick={exportar} disabled={!filas.length}>
          <FileDown size={16} />
          Exportar
        </button>
      </div>

      <section className="metrics compact">
        <Metric icon={<Sprout />} label="Hectáreas sembradas" value={`${numero(ha)} ha`} detail={empresa ? empresa.nombre : 'Ambas empresas'} tone="green" />
        <Metric icon={<Warehouse />} label="Cosechado" value={toneladas(kg)} detail="Ingresos por cosecha de la campaña" tone="amber" />
        <Metric icon={<Wheat />} label="Rinde promedio" value={`${numero(rinde(kg, ha))} qq/ha`} detail="Ponderado por superficie" tone="blue" />
      </section>

      {porCultivo.length > 0 && (
        <Card titulo="Por cultivo" className="table-card mb">
          <div className="table-wrap">
            <table className="compact">
              <thead>
                <tr>
                  <th>Cultivo</th>
                  <th className="right">Hectáreas</th>
                  {vias.map((v) => (
                    <th key={v.id} className="right">
                      {v.nombre}
                    </th>
                  ))}
                  <th className="right">Total cosechado</th>
                  <th className="right">Rinde</th>
                </tr>
              </thead>
              <tbody>
                {porCultivo.map((c) => (
                  <tr key={c.cultivo}>
                    <td>
                      <b>{c.cultivo}</b>
                    </td>
                    <td className="right num">{numero(c.ha)} ha</td>
                    {vias.map((v) => (
                      <td key={v.id} className="right num">
                        {toneladas(v.id === 1 ? c.v1 : c.v2)}
                      </td>
                    ))}
                    <td className="right num">
                      <b>{toneladas(c.kg)}</b>
                    </td>
                    <td className="right num">{numero(rinde(c.kg, c.ha))} qq/ha</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card
        titulo="Siembra y rinde por lote"
        className="table-card"
        acciones={
          empresa && (
            <button className="primary" onClick={() => setEditando('nueva')}>
              <Plus size={17} />
              Nueva siembra
            </button>
          )
        }
      >
        {filas.length === 0 ? (
          <Vacio titulo="Sin siembras cargadas en esta campaña">{empresa ? 'Cargá los lotes en "Campos y lotes" y luego la siembra.' : 'Elegí una empresa para cargar siembras.'}</Vacio>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {!empresa && <th>Empresa</th>}
                  <th>Campo / lote</th>
                  <th>Cultivo</th>
                  <th className="right">Hectáreas</th>
                  <th className="right">Cosechado</th>
                  <th className="right">Rinde</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.siembra_id}>
                    {!empresa && <td>{f.empresa}</td>}
                    <td>
                      <b>{f.lote}</b>
                      <small className="muted block">{f.campo}</small>
                    </td>
                    <td>{f.cultivo}</td>
                    <td className="right num">{numero(f.superficie_ha)} ha</td>
                    <td className="right num">{toneladas(f.kg)}</td>
                    <td className="right num">
                      <b>{Number(f.kg) ? `${numero(rinde(Number(f.kg), Number(f.superficie_ha)))} qq/ha` : '—'}</b>
                    </td>
                    <td className="row-actions">
                      {empresa && (
                        <>
                          <button
                            className="icon-button"
                            title="Editar"
                            onClick={() =>
                              setEditando({ id: f.siembra_id, campania_id: f.campania_id, lote_id: f.lote_id, cultivo_id: f.cultivo_id, superficie_ha: f.superficie_ha, fecha_siembra: null, observaciones: null })
                            }
                          >
                            <Pencil size={16} />
                          </button>
                          <button className="icon-button" title="Eliminar" onClick={() => eliminar(f.siembra_id)}>
                            <Trash2 size={16} />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={empresa ? 2 : 3}>Total</td>
                  <td className="right num">{numero(ha)} ha</td>
                  <td className="right num">{toneladas(kg)}</td>
                  <td className="right num">{numero(rinde(kg, ha))} qq/ha</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      {editando && empresa && (
        <SiembraModal
          empresaId={empresa.id}
          campaniaId={campania}
          existente={editando === 'nueva' ? undefined : editando}
          cultivos={cultivos.filter((c) => c.activo)}
          onCerrar={() => setEditando(null)}
          onGuardado={recargar}
        />
      )}
    </>
  )
}

function SiembraModal({
  empresaId,
  campaniaId,
  existente,
  cultivos,
  onCerrar,
  onGuardado,
}: {
  empresaId: string
  campaniaId: string
  existente?: Siembra
  cultivos: { id: string; nombre: string }[]
  onCerrar: () => void
  onGuardado: () => void
}) {
  const [f, setF] = useState({ lote_id: existente?.lote_id ?? '', cultivo_id: existente?.cultivo_id ?? '', superficie_ha: existente ? String(existente.superficie_ha) : '' })
  const { datos } = useDatos(async () => {
    const { data: campos } = await supabase.from('campos').select('*').eq('empresa_id', empresaId)
    const ids = ((campos as Campo[]) ?? []).map((c) => c.id)
    const { data: lotes } = ids.length ? await supabase.from('lotes').select('*').in('campo_id', ids).order('nombre') : { data: [] }
    return { campos: (campos as Campo[]) ?? [], lotes: (lotes as Lote[]) ?? [] }
  }, [empresaId])

  const guardar = async () => {
    const registro = { campania_id: campaniaId, lote_id: f.lote_id, cultivo_id: f.cultivo_id, superficie_ha: Number(f.superficie_ha) }
    const { error } = existente ? await supabase.from('siembras').update(registro).eq('id', existente.id) : await supabase.from('siembras').insert(registro)
    if (error) {
      avisar(mensajeError(error), 'error')
      return false
    }
    avisar('Siembra guardada')
    onGuardado()
  }

  const lote = datos?.lotes.find((l) => l.id === f.lote_id)
  return (
    <Modal titulo={existente ? 'Editar siembra' : 'Nueva siembra'} onCerrar={onCerrar} onGuardar={guardar}>
      {datos && datos.lotes.length === 0 && <p className="error-box">No hay lotes cargados. Cargalos en la pestaña "Campos y lotes".</p>}
      <div className="form-grid">
        <label>
          Lote *
          <select
            required
            value={f.lote_id}
            onChange={(e) => {
              const l = datos?.lotes.find((x) => x.id === e.target.value)
              setF({ ...f, lote_id: e.target.value, superficie_ha: f.superficie_ha || (l?.superficie_ha ? String(l.superficie_ha) : '') })
            }}
          >
            <option value="">Seleccionar…</option>
            {datos?.lotes.map((l) => (
              <option key={l.id} value={l.id}>
                {datos.campos.find((c) => c.id === l.campo_id)?.nombre} · {l.nombre}
              </option>
            ))}
          </select>
        </label>
        <label>
          Cultivo *
          <select required value={f.cultivo_id} onChange={(e) => setF({ ...f, cultivo_id: e.target.value })}>
            <option value="">Seleccionar…</option>
            {cultivos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
        <label>
          Hectáreas sembradas *
          <input type="number" min="0.01" step="0.01" required value={f.superficie_ha} onChange={(e) => setF({ ...f, superficie_ha: e.target.value })} />
          <small className="field-help">{lote?.superficie_ha ? `El lote tiene ${numero(lote.superficie_ha)} ha` : ''}</small>
        </label>
      </div>
    </Modal>
  )
}
