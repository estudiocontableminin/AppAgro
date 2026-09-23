import { useState } from 'react'
import { mensajeError, supabase } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import type { Cobro, ParametroRetencion } from '../../lib/db'
import { fecha as fmtFecha, hoy, pesos } from '../../lib/format'
import { avisar, Modal } from '../../components/ui'
import type { ContratoConNombre } from './Cobros'

type Props = { contratos: ContratoConNombre[]; existente?: Cobro; anio: number; onCerrar: () => void; onGuardado: () => void }

const redondear = (n: number) => Math.round(n * 100) / 100

// Retención sugerida RG 830: (bruto − mínimo no sujeto) × alícuota, nunca negativa.
// Es una sugerencia por pago; el importe final puede corregirse con el del certificado de retención.
export function calcularRetencion(bruto: number, param: ParametroRetencion | undefined) {
  if (!param) return 0
  return redondear(Math.max(0, bruto - Number(param.minimo_no_sujeto)) * (Number(param.alicuota) / 100))
}

export function CobroModal({ contratos, existente, anio, onCerrar, onGuardado }: Props) {
  const [f, setF] = useState({
    contrato_id: existente?.contrato_id ?? '',
    fecha: existente?.fecha ?? (hoy().startsWith(String(anio)) ? hoy() : `${anio}-12-31`),
    quintales: existente ? String(existente.quintales) : '',
    precio_qq: existente ? String(existente.precio_qq) : '',
    importe_bruto: existente ? String(existente.importe_bruto) : '',
    alicuota_retencion: existente ? String(existente.alicuota_retencion) : '',
    retencion_ganancias: existente ? String(existente.retencion_ganancias) : '',
    comprobante: existente?.comprobante ?? '',
    observaciones: existente?.observaciones ?? '',
  })
  // Si el usuario edita a mano el bruto o la retención, dejamos de recalcularlos.
  const [brutoManual, setBrutoManual] = useState(Boolean(existente))
  const [retencionManual, setRetencionManual] = useState(Boolean(existente))

  const { datos: parametros } = useDatos(async () => {
    const { data } = await supabase.from('parametros_retencion').select('*').order('vigencia_desde', { ascending: false })
    return (data as ParametroRetencion[]) ?? []
  }, [])

  const vigente = (fechaCobro: string) => parametros?.find((p) => p.vigencia_desde <= fechaCobro)

  const recalcular = (c: typeof f, bm = brutoManual, rm = retencionManual) => {
    const r = { ...c }
    if (!bm) r.importe_bruto = c.quintales && c.precio_qq ? String(redondear(Number(c.quintales) * Number(c.precio_qq))) : ''
    const param = vigente(r.fecha)
    if (!rm) {
      r.alicuota_retencion = param ? String(param.alicuota) : '0'
      r.retencion_ganancias = String(calcularRetencion(Number(r.importe_bruto || 0), param))
    }
    return r
  }
  const set = (cambios: Partial<typeof f>) => setF((x) => recalcular({ ...x, ...cambios }))

  const neto = Number(f.importe_bruto || 0) - Number(f.retencion_ganancias || 0)
  const param = vigente(f.fecha)

  const guardar = async () => {
    if (!(Number(f.quintales) > 0)) {
      avisar('Los quintales deben ser mayores a cero.', 'error')
      return false
    }
    if (neto < 0) {
      avisar('La retención no puede superar el importe bruto.', 'error')
      return false
    }
    const registro = {
      contrato_id: f.contrato_id,
      fecha: f.fecha,
      quintales: Number(f.quintales),
      precio_qq: Number(f.precio_qq || 0),
      importe_bruto: Number(f.importe_bruto || 0),
      alicuota_retencion: Number(f.alicuota_retencion || 0),
      retencion_ganancias: Number(f.retencion_ganancias || 0),
      comprobante: f.comprobante || null,
      observaciones: f.observaciones || null,
    }
    const { error } = existente
      ? await supabase.from('cobros_arrendamiento').update(registro).eq('id', existente.id)
      : await supabase.from('cobros_arrendamiento').insert(registro)
    if (error) {
      avisar(mensajeError(error), 'error')
      return false
    }
    avisar(existente ? 'Cobro actualizado' : 'Cobro registrado')
    onGuardado()
  }

  return (
    <Modal titulo={existente ? 'Editar cobro' : 'Registrar cobro de arrendamiento'} onCerrar={onCerrar} onGuardar={guardar} ancho="ancho">
      <div className="form-grid">
        <label className="span-2">
          Contrato *
          <select required value={f.contrato_id} onChange={(e) => set({ contrato_id: e.target.value })}>
            <option value="">Seleccionar…</option>
            {contratos
              .filter((c) => c.activo || c.id === f.contrato_id)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
          </select>
        </label>
        <label>
          Fecha de cobro *
          <input type="date" required value={f.fecha} onChange={(e) => set({ fecha: e.target.value })} />
        </label>
        <label>
          Quintales cobrados *
          <input type="number" min="0.01" step="0.01" required value={f.quintales} onChange={(e) => set({ quintales: e.target.value })} />
        </label>
        <label>
          Precio por quintal ($) *
          <input type="number" min="0" step="0.01" required value={f.precio_qq} onChange={(e) => set({ precio_qq: e.target.value })} />
        </label>
        <label>
          Importe bruto ($) *
          <input
            type="number"
            min="0"
            step="0.01"
            required
            value={f.importe_bruto}
            onChange={(e) => {
              setBrutoManual(true)
              setF((x) => recalcular({ ...x, importe_bruto: e.target.value }, true))
            }}
          />
          <small className="field-help">
            {brutoManual ? (
              <button type="button" className="link" onClick={() => (setBrutoManual(false), setF((x) => recalcular(x, false)))}>
                Recalcular qq × precio
              </button>
            ) : (
              'Calculado: quintales × precio'
            )}
          </small>
        </label>
      </div>

      <fieldset className="split">
        <legend>Retención de Ganancias · RG 830</legend>
        <div className="form-grid">
          <label>
            Alícuota (%)
            <input
              type="number"
              min="0"
              max="100"
              step="0.001"
              value={f.alicuota_retencion}
              onChange={(e) => {
                setRetencionManual(true)
                setF((x) => ({ ...x, alicuota_retencion: e.target.value }))
              }}
            />
          </label>
          <label>
            Importe retenido ($)
            <input
              type="number"
              min="0"
              step="0.01"
              value={f.retencion_ganancias}
              onChange={(e) => {
                setRetencionManual(true)
                setF((x) => ({ ...x, retencion_ganancias: e.target.value }))
              }}
            />
          </label>
        </div>
        <p className="hint">
          {param
            ? `Parámetros vigentes desde ${fmtFecha(param.vigencia_desde)}: alícuota ${param.alicuota} %, mínimo no sujeto ${pesos(param.minimo_no_sujeto)}.`
            : 'No hay parámetros de retención cargados (Configuración → Retenciones RG 830). Ingresá la retención manualmente.'}{' '}
          Si el certificado de retención indica otro importe, corregilo acá.
          {retencionManual && (
            <>
              {' '}
              <button type="button" className="link" onClick={() => (setRetencionManual(false), setF((x) => recalcular(x, brutoManual, false)))}>
                Recalcular retención
              </button>
            </>
          )}
        </p>
        <div className="neto">
          Neto percibido: <b>{pesos(neto)}</b>
        </div>
      </fieldset>

      <div className="form-grid mt">
        <label>
          Comprobante
          <input value={f.comprobante} onChange={(e) => setF((x) => ({ ...x, comprobante: e.target.value }))} placeholder="Recibo, liquidación, certificado…" />
        </label>
        <label>
          Observaciones
          <input value={f.observaciones} onChange={(e) => setF((x) => ({ ...x, observaciones: e.target.value }))} />
        </label>
      </div>
    </Modal>
  )
}
