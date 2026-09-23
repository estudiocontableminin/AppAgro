import { useState } from 'react'
import { Ban, FileDown, Pencil, Plus } from 'lucide-react'
import { mensajeError, supabase } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import type { Arrendatario, Campo, Cobro, Contrato } from '../../lib/db'
import { fecha, numero, pesos, porcentaje, quintales, sumar } from '../../lib/format'
import { exportarCsv } from '../../lib/csv'
import { AnularModal, avisar, Cargando, Card, ErrorCarga, EstadoPill, Vacio } from '../../components/ui'
import { CobroModal } from './CobroModal'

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

export function Cobros({ empresaId, anio, cerrado }: { empresaId: string; anio: number; cerrado: boolean }) {
  const [contrato, setContrato] = useState('')
  const [anulados, setAnulados] = useState(false)
  const [editando, setEditando] = useState<Cobro | 'nuevo' | null>(null)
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
  const filas = datos.cobros.filter((c) => (anulados || c.estado === 'vigente') && (!contrato || c.contrato_id === contrato))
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
        { titulo: 'Fecha', valor: (c: Cobro) => fecha(c.fecha) },
        { titulo: 'Contrato', valor: (c) => nombre(c.contrato_id) },
        { titulo: 'Quintales', valor: (c) => Number(c.quintales) },
        { titulo: 'Precio por qq', valor: (c) => Number(c.precio_qq) },
        { titulo: 'Importe bruto', valor: (c) => Number(c.importe_bruto) },
        { titulo: 'Alícuota RG 830 (%)', valor: (c) => Number(c.alicuota_retencion) },
        { titulo: 'Retención Ganancias', valor: (c) => Number(c.retencion_ganancias) },
        { titulo: 'Neto percibido', valor: (c) => Number(c.importe_neto) },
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
        titulo={`Cobros del ejercicio ${anio}`}
        detalle="Quintales cobrados, precio, importe bruto, retención de Ganancias (RG 830) y neto percibido."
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
        {cerrado && <p className="hint pad">El ejercicio {anio} está cerrado: los cobros no se pueden modificar.</p>}
        {filas.length === 0 ? (
          <Vacio titulo={`Sin cobros registrados en ${anio}`}>{datos.contratos.length ? '' : 'Primero cargá un contrato.'}</Vacio>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Contrato</th>
                  <th className="right">Quintales</th>
                  <th className="right">Precio / qq</th>
                  <th className="right">Bruto</th>
                  <th className="right">Retención</th>
                  <th className="right">Neto percibido</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filas.map((c) => (
                  <tr key={c.id} className={c.estado === 'anulado' ? 'anulada' : ''}>
                    <td className="nowrap">{fecha(c.fecha)}</td>
                    <td>
                      <b>{nombre(c.contrato_id)}</b> <EstadoPill estado={c.estado} />
                      {c.comprobante && <small className="muted block">Comp.: {c.comprobante}</small>}
                      {c.motivo_anulacion && <small className="muted block">Anulado: {c.motivo_anulacion}</small>}
                    </td>
                    <td className="right num">{quintales(c.quintales)}</td>
                    <td className="right num">{pesos(c.precio_qq)}</td>
                    <td className="right num">{pesos(c.importe_bruto)}</td>
                    <td className="right num warning">
                      {pesos(c.retencion_ganancias)}
                      <small className="muted block">{porcentaje(c.alicuota_retencion)}</small>
                    </td>
                    <td className="right num positive">
                      <b>{pesos(c.importe_neto)}</b>
                    </td>
                    <td className="row-actions">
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
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>Total</td>
                  <td className="right num">{quintales(sumar(vigentes, (c) => c.quintales))}</td>
                  <td className="right num">{sumar(vigentes, (c) => c.quintales) ? pesos(sumar(vigentes, (c) => c.importe_bruto) / sumar(vigentes, (c) => c.quintales)) : ''}</td>
                  <td className="right num">{pesos(sumar(vigentes, (c) => c.importe_bruto))}</td>
                  <td className="right num">{pesos(sumar(vigentes, (c) => c.retencion_ganancias))}</td>
                  <td className="right num">{pesos(sumar(vigentes, (c) => c.importe_neto))}</td>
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
      {anulando && (
        <AnularModal descripcion={`Cobro del ${fecha(anulando.fecha)} · ${numero(anulando.quintales)} qq · ${nombre(anulando.contrato_id)}`} onCerrar={() => setAnulando(null)} onAnular={anular} />
      )}
    </>
  )
}
