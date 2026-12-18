import { useState } from 'react'
import { mensajeError, supabase } from '../../lib/supabase'
import type { Cobro } from '../../lib/db'
import { fecha as fmtFecha, hoy, pesos } from '../../lib/format'
import { avisar, Modal } from '../../components/ui'

type Props = { cobro: Cobro; contrato: string; cantidad: string; onCerrar: () => void; onGuardado: () => void }

// Registra el cobro de algo ya liquidado. Solo toca los datos de la cobranza, por eso también
// funciona cuando el ejercicio de la factura está cerrado.
export function CobranzaModal({ cobro, contrato, cantidad, onCerrar, onGuardado }: Props) {
  const [f, setF] = useState({
    fecha_cobro: cobro.fecha_cobro ?? hoy(),
    alicuota_retencion: String(cobro.alicuota_retencion),
    retencion_ganancias: String(cobro.retencion_ganancias),
    importe_recibido: cobro.importe_recibido != null ? String(cobro.importe_recibido) : '',
    comprobante: cobro.comprobante ?? '',
    observaciones: cobro.observaciones ?? '',
  })
  const set = (c: Partial<typeof f>) => setF((x) => ({ ...x, ...c }))
  const neto = Math.round((Number(cobro.importe_bruto) - Number(f.retencion_ganancias || 0)) * 100) / 100
  const control = f.importe_recibido === '' ? null : Math.round((neto - Number(f.importe_recibido)) * 100) / 100

  const guardar = async () => {
    if (neto < 0) {
      avisar('La retención no puede superar el importe facturado.', 'error')
      return false
    }
    if (f.fecha_cobro < cobro.fecha && !window.confirm(`La fecha de cobro es anterior a la emisión (${fmtFecha(cobro.fecha)}). ¿Guardar igual?`)) return false
    const { error } = await supabase
      .from('cobros_arrendamiento')
      .update({
        fecha_cobro: f.fecha_cobro,
        alicuota_retencion: Number(f.alicuota_retencion || 0),
        retencion_ganancias: Number(f.retencion_ganancias || 0),
        importe_recibido: f.importe_recibido === '' ? null : Number(f.importe_recibido),
        comprobante: f.comprobante || null,
        observaciones: f.observaciones || null,
      })
      .eq('id', cobro.id)
    if (error) {
      avisar(mensajeError(error), 'error')
      return false
    }
    avisar('Cobranza registrada')
    onGuardado()
  }

  return (
    <Modal titulo="Registrar cobranza" subtitulo={`${contrato} · ${cantidad ? `${cantidad} · ` : ''}emitido el ${fmtFecha(cobro.fecha)} por ${pesos(cobro.importe_bruto)}`} onCerrar={onCerrar} onGuardar={guardar}>
      <div className="form-grid">
        <label>
          Fecha de cobro *
          <input type="date" required value={f.fecha_cobro} onChange={(e) => set({ fecha_cobro: e.target.value })} />
          <small className="field-help">Define en qué ejercicio figura como cobrado.</small>
        </label>
        <label>
          Transferencia recibida ($)
          <input type="number" min="0" step="0.01" value={f.importe_recibido} placeholder={String(neto)} onChange={(e) => set({ importe_recibido: e.target.value })} />
          {control !== null && <small className={`block ${control === 0 ? 'positive' : 'warning'}`}>{control === 0 ? 'Control OK: coincide con el neto' : `Diferencia de control: ${pesos(control)}`}</small>}
        </label>
        <label>
          Retención de Ganancias ($)
          <input type="number" min="0" step="0.01" value={f.retencion_ganancias} onChange={(e) => set({ retencion_ganancias: e.target.value })} />
          <small className="field-help">Según el certificado. Neto: {pesos(neto)}</small>
        </label>
        <label>
          Alícuota (%)
          <input type="number" min="0" max="100" step="0.001" value={f.alicuota_retencion} onChange={(e) => set({ alicuota_retencion: e.target.value })} />
        </label>
        <label>
          Comprobante
          <input value={f.comprobante} onChange={(e) => set({ comprobante: e.target.value })} />
        </label>
        <label>
          Observaciones
          <input value={f.observaciones} onChange={(e) => set({ observaciones: e.target.value })} />
        </label>
      </div>
    </Modal>
  )
}
