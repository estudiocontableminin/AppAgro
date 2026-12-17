import { useState } from 'react'
import { Ban, CircleDollarSign, FileDown, Pencil, Plus } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { mensajeError, supabase } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import type { Arrendatario, Campo, Cobro, Contrato } from '../../lib/db'
import { enUnidad, fecha, pesos, porcentaje, sumar, tn } from '../../lib/format'
import { exportarCsv } from '../../lib/csv'
import { AnularModal, avisar, Cargando, Card, ErrorCarga, EstadoPill, Vacio } from '../../components/ui'
import { CobranzaModal } from './CobranzaModal'
import { CobroModal, CONCEPTOS } from './CobroModal'

export type ContratoConNombre = Contrato & { nombre: string }

// Carga los contratos de la empresa con un nombre legible "Arrendatario · Campo · Lote".
export async function cargarContratos(empresaId: string): Promise<ContratoConNombre[]> {
  const [c, a, ca] = await Promise.all([
    supabase.from('contratos_arrendamiento').select('*').eq('empresa_id', empresaId).order('fecha_inicio', { ascending: false }),
    supabase.from('arrendatarios').select('*').eq('empresa_id', empresaId),
    supabase.from('campos').select('*').eq('empresa_id', empresaId),
  ])
  const arr = (a.data as Arrendatario[]) ?? []
  const campos = (ca.data as Campo[]) ?? []
  return ((c.data as Contrato[]) ?? []).map((k) => ({
    ...k,
    nombre: [arr.find((x) => x.id === k.arrendatario_id)?.razon_social, campos.find((x) => x.id === k.campo_id)?.nombre, k.lote].filter(Boolean).join(' · '),
  }))
}

const periodoTexto = (desde: string) => `${desde.slice(0, 4)}/${Number(desde.slice(0, 4)) + 1}`
const control = (c: Cobro) => (c.importe_recibido === null ? null : Math.round((Number(c.importe_neto) - Number(c.importe_recibido)) * 100) / 100)

export function Cobros({ empresaId, anio, cerrado }: { empresaId: string; anio: number; cerrado: boolean }) {
  const { vias, nombreVia } = useApp()
  const [contrato, setContrato] = useState('')
  const [via, setVia] = useState('')
  const [soloPendientes, setSoloPendientes] = useState(false)
  const [anulados, setAnulados] = useState(false)
  const [editando, setEditando] = useState<Cobro | 'nuevo' | null>(null)
  const [cobrando, setCobrando] = useState<Cobro | null>(null)
  const [anulando, setAnulando] = useState<Cobro | null>(null)

  const { datos, error, cargando, recargar } = useDatos(async () => {
    const contratos = await cargarContratos(empresaId)
    const ids = contratos.map((c) => c.id)
    const { data, error } = ids.length
      ? await supabase.from('cobros_arrendamiento').select('*').in('contrato_id', ids).gte('fecha', `${anio}-01-01`).lte('fecha', `${anio}-12-31`).order('fecha')
      : { data: [], error: null }
    if (error) throw new Error(mensajeError(error))
    return { contratos, cobros: data as Cobro[] }
  }, [empresaId, anio])

  if (error) return <ErrorCarga error={error} />
  if (cargando && !datos) return <Cargando />
  if (!datos) return null

  const nombre = (id: string) => datos.contratos.find((c) => c.id === id)?.nombre ?? ''
  const unidadDe = (id: string) => datos.contratos.find((c) => c.id === id)?.unidad ?? 't'
  const filas = datos.cobros.filter(
    (c) => (anulados || c.estado === 'vigente') && (!contrato || c.contrato_id === contrato) && (!via || c.via_id === Number(via)) && (!soloPendientes || !c.fecha_cobro),
  )
  const vigentes = filas.filter((c) => c.estado === 'vigente')

  const anular = async (motivo: string) => {
    const { error } = await supabase.from('cobros_arrendamiento').update({ estado: 'anulado', motivo_anulacion: motivo }).eq('id', anulando!.id)
    if (error) {
      avisar(mensajeError(error), 'error')
      return false
    }
    avisar('Cobro anulado')
    recargar()
    return true
  }

  const exportar = () =>
    exportarCsv(
      `cobros-arrendamiento-${anio}`,
      [
        { titulo: 'Fecha de emisión', valor: (c: Cobro) => fecha(c.fecha) },
        { titulo: 'Fecha de cobro', valor: (c) => fecha(c.fecha_cobro) },
        { titulo: 'Contrato', valor: (c) => nombre(c.contrato_id) },
        { titulo: 'Concepto', valor: (c) => CONCEPTOS[c.concepto] },
        { titulo: 'Año de contrato', valor: (c) => periodoTexto(c.periodo_desde) },
        { titulo: 'Vía', valor: (c) => nombreVia(c.via_id) },
        { titulo: 'Toneladas', valor: (c) => Number(c.toneladas) },
        { titulo: 'Precio por t', valor: (c) => Number(c.precio_tn) },
        { titulo: 'A facturar', valor: (c) => Number(c.importe_bruto) },
        { titulo: 'Alícuota RG 830 (%)', valor: (c) => Number(c.alicuota_retencion) },
        { titulo: 'Retención', valor: (c) => Number(c.retencion_ganancias) },
        { titulo: 'Neto', valor: (c) => Number(c.importe_neto) },
        { titulo: 'Transferencia recibida', valor: (c) => (c.importe_recibido === null ? null : Number(c.importe_recibido)) },
        { titulo: 'Control', valor: (c) => control(c) },
        { titulo: 'Comprobante', valor: (c) => c.comprobante },
        { titulo: 'Observaciones', valor: (c) => c.observaciones },
        { titulo: 'Estado', valor: (c) => c.estado },
        { titulo: 'Motivo anulación', valor: (c) => c.motivo_anulacion },
      ],
      filas,
    )

  return (
    <>
      <div className="filters">
        <select value={contrato} onChange={(e) => setContrato(e.target.value)} aria-label="Contrato">
          <option value="">Todos los contratos</option>
          {datos.contratos.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
        <select value={via} onChange={(e) => setVia(e.target.value)} aria-label="Vía">
          <option value="">Todas las vías</option>
          {vias.map((v) => (
            <option key={v.id} value={v.id}>
              {v.nombre}
            </option>
          ))}
        </select>
        <label className="check inline">
          <input type="checkbox" checked={soloPendientes} onChange={(e) => setSoloPendientes(e.target.checked)} />
          Solo sin fecha de cobro
        </label>
        <label className="check inline">
          <input type="checkbox" checked={anulados} onChange={(e) => setAnulados(e.target.checked)} />
          Ver anulados
        </label>
        <button className="outline" onClick={exportar} disabled={!filas.length}>
          <FileDown size={16} />
          Exportar
        </button>
      </div>

      <Card
        titulo={`Liquidaciones y cobros emitidos en ${anio}`}
        detalle="Toneladas × precio = a facturar; menos retención = neto; se controla contra la transferencia recibida."
        className="table-card"
        acciones={
          !cerrado && (
            <button className="primary" onClick={() => setEditando('nuevo')} disabled={!datos.contratos.length}>
              <Plus size={17} />
              Registrar cobro
            </button>
          )
        }
      >
        {cerrado && <p className="hint pad">El ejercicio {anio} está cerrado: no se pueden cargar ni modificar liquidaciones. Sí podés registrar el cobro de las que quedaron pendientes.</p>}
        {filas.length === 0 ? (
          <Vacio titulo={`Sin cobros registrados en ${anio}`}>{datos.contratos.length ? '' : 'Primero cargá un contrato.'}</Vacio>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Emisión / cobro</th>
                  <th>Contrato</th>
                  <th className="right">Cantidad</th>
                  <th className="right">Precio</th>
                  <th className="right">A facturar</th>
                  <th className="right">Retención</th>
                  <th className="right">Neto</th>
                  <th className="right">Recibido / control</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filas.map((c) => {
                  const ctrl = control(c)
                  return (
                    <tr key={c.id} className={c.estado === 'anulado' ? 'anulada' : ''}>
                      <td className="nowrap">
                        {fecha(c.fecha)}
                        <small className="muted block">{c.fecha_cobro ? `Cobro ${fecha(c.fecha_cobro)}` : 'Sin cobrar'}</small>
                      </td>
                      <td>
                        <b>{nombre(c.contrato_id)}</b> <EstadoPill estado={c.estado} />
                        <small className="muted block">
                          {c.concepto !== 'arrendamiento' && <b>{CONCEPTOS[c.concepto]} · </b>}
                          Año {periodoTexto(c.periodo_desde)} · <span className={`pill via${c.via_id}`}>{nombreVia(c.via_id)}</span>
                        </small>
                        {c.comprobante && <small className="muted block">Comp.: {c.comprobante}</small>}
                        {c.motivo_anulacion && <small className="muted block">Anulado: {c.motivo_anulacion}</small>}
                      </td>
                      <td className="right num">{Number(c.toneladas) ? enUnidad(c.toneladas, unidadDe(c.contrato_id)) : '—'}</td>
                      <td className="right num">{Number(c.precio_tn) ? `${pesos(unidadDe(c.contrato_id) === 'qq' ? Number(c.precio_tn) / 10 : c.precio_tn)} / ${unidadDe(c.contrato_id)}` : '—'}</td>
                      <td className="right num">{pesos(c.importe_bruto)}</td>
                      <td className="right num warning">
                        {pesos(c.retencion_ganancias)}
                        <small className="muted block">{porcentaje(c.alicuota_retencion)}</small>
                      </td>
                      <td className="right num positive">
                        <b>{pesos(c.importe_neto)}</b>
                      </td>
                      <td className="right num">
                        {c.importe_recibido === null ? '' : pesos(c.importe_recibido)}
                        {ctrl !== null && <small className={`block ${ctrl === 0 ? 'muted' : 'warning'}`}>{ctrl === 0 ? 'OK' : `Dif. ${pesos(ctrl)}`}</small>}
                      </td>
                      <td className="row-actions">
                        {c.estado === 'vigente' && (!c.fecha_cobro || (cerrado && Number(c.fecha_cobro.slice(0, 4)) > anio)) && (
                          <button className="icon-button" title={c.fecha_cobro ? 'Corregir cobranza' : 'Registrar cobranza'} onClick={() => setCobrando(c)}>
                            <CircleDollarSign size={16} />
                          </button>
                        )}
                        {c.estado === 'vigente' && !cerrado && (
                          <>
                            <button className="icon-button" title="Editar" onClick={() => setEditando(c)}>
                              <Pencil size={16} />
                            </button>
                            <button className="icon-button" title="Anular" onClick={() => setAnulando(c)}>
                              <Ban size={16} />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>Total</td>
                  <td className="right num">{tn(sumar(vigentes, (c) => c.toneladas))}</td>
                  <td className="right num">{sumar(vigentes, (c) => c.toneladas) ? `${pesos(sumar(vigentes.filter((c) => c.concepto === 'arrendamiento'), (c) => c.importe_bruto) / sumar(vigentes, (c) => c.toneladas))} / t` : ''}</td>
                  <td className="right num">{pesos(sumar(vigentes, (c) => c.importe_bruto))}</td>
                  <td className="right num">{pesos(sumar(vigentes, (c) => c.retencion_ganancias))}</td>
                  <td className="right num">{pesos(sumar(vigentes, (c) => c.importe_neto))}</td>
                  <td className="right num">{pesos(sumar(vigentes, (c) => c.importe_recibido))}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      {editando && (
        <CobroModal contratos={datos.contratos} existente={editando === 'nuevo' ? undefined : editando} anio={anio} onCerrar={() => setEditando(null)} onGuardado={recargar} />
      )}
      {cobrando && (
        <CobranzaModal
          cobro={cobrando}
          contrato={nombre(cobrando.contrato_id)}
          cantidad={Number(cobrando.toneladas) ? enUnidad(cobrando.toneladas, unidadDe(cobrando.contrato_id)) : ''}
          onCerrar={() => setCobrando(null)}
          onGuardado={recargar}
        />
      )}
      {anulando && (
        <AnularModal descripcion={`Cobro del ${fecha(anulando.fecha)} · ${tn(anulando.toneladas)} · ${nombre(anulando.contrato_id)}`} onCerrar={() => setAnulando(null)} onAnular={anular} />
      )}
    </>
  )
}
