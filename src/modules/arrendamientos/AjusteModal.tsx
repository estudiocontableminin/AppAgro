import { useState } from 'react'
import { mensajeError, supabase } from '../../lib/supabase'
import type { Ajuste, MotivoAjuste, PeriodoContrato, Unidad } from '../../lib/db'
import { hoy } from '../../lib/format'
import { avisar, Modal } from '../../components/ui'

export const MOTIVOS_AJUSTE: Record<MotivoAjuste, string> = {
  mala_campania: 'Menos por mala campaña / bonificación',
  adicional: 'Adicional acordado (fuera de contrato)',
  otro: 'Otro ajuste',
}

type Props = {
  contratoId: string
  unidad: Unidad
  periodos: PeriodoContrato[]
  periodoDesde?: string
  existente?: Ajuste
  onCerrar: () => void
  onGuardado: () => void
}

// Ajusta lo que corresponde cobrar en un año de contrato: menos por mala campaña, o más por un
// arreglo por fuera del contrato. No toca lo pactado: queda registrado aparte, con motivo.
export function AjusteModal({ contratoId, unidad, periodos, periodoDesde, existente, onCerrar, onGuardado }: Props) {
  const factor = unidad === 'qq' ? 10 : 1
  const [f, setF] = useState({
    periodo_desde: existente?.periodo_desde ?? periodoDesde ?? periodos[0]?.desde ?? '',
    motivo: existente?.motivo ?? ('mala_campania' as MotivoAjuste),
    signo: existente ? (Number(existente.toneladas) < 0 ? '-1' : '1') : '-1',
    cantidad: existente ? String(Math.abs(Number(existente.toneladas)) * factor) : '',
    fecha: existente?.fecha ?? hoy(),
    concepto: existente?.concepto ?? '',
  })
  const set = (c: Partial<typeof f>) => setF((x) => ({ ...x, ...c }))
  const signo = f.motivo === 'mala_campania' ? -1 : f.motivo === 'adicional' ? 1 : Number(f.signo)

  const guardar = async () => {
    const q = Number(f.cantidad)
    if (!(q > 0)) {
      avisar('Ingresá una cantidad mayor a cero.', 'error')
      return false
    }
    const registro = {
      contrato_id: contratoId,
      periodo_desde: f.periodo_desde || null,
      motivo: f.motivo,
      fecha: f.fecha,
      toneladas: Math.round((signo * q * 1000) / factor) / 1000,
      concepto: f.concepto || MOTIVOS_AJUSTE[f.motivo],
    }
    const { error } = existente
      ? await supabase.from('ajustes_devengamiento').update(registro).eq('id', existente.id)
      : await supabase.from('ajustes_devengamiento').insert(registro)
    if (error) {
      avisar(mensajeError(error), 'error')
      return false
    }
    avisar(existente ? 'Ajuste actualizado' : 'Ajuste registrado')
    onGuardado()
  }

  return (
    <Modal titulo={existente ? 'Editar ajuste' : 'Ajustar año de contrato'} subtitulo="Lo pactado no cambia: el ajuste queda registrado aparte, con su motivo." onCerrar={onCerrar} onGuardar={guardar}>
      <div className="form-grid">
        <label>
          Año de contrato *
          <select required value={f.periodo_desde} onChange={(e) => set({ periodo_desde: e.target.value })}>
            {periodos.map((p) => (
              <option key={p.desde} value={p.desde}>
                {p.periodo}
              </option>
            ))}
          </select>
        </label>
        <label>
          Motivo *
          <select value={f.motivo} onChange={(e) => set({ motivo: e.target.value as MotivoAjuste })}>
            {Object.entries(MOTIVOS_AJUSTE).map(([id, t]) => (
              <option key={id} value={id}>
                {t}
              </option>
            ))}
          </select>
        </label>
        {f.motivo === 'otro' && (
          <label>
            Sentido *
            <select value={f.signo} onChange={(e) => set({ signo: e.target.value })}>
              <option value="-1">Resta a lo que corresponde cobrar</option>
              <option value="1">Suma a lo que corresponde cobrar</option>
            </select>
          </label>
        )}
        <label>
          {unidad === 'qq' ? 'Quintales' : 'Toneladas'} *
          <input type="number" min="0.001" step="0.001" required value={f.cantidad} onChange={(e) => set({ cantidad: e.target.value })} />
          <small className="field-help">{signo < 0 ? 'Se descuenta de lo pactado.' : 'Se suma a lo pactado.'}</small>
        </label>
        <label>
          Fecha del acuerdo *
          <input type="date" required value={f.fecha} onChange={(e) => set({ fecha: e.target.value })} />
        </label>
        <label>
          Detalle
          <input value={f.concepto} onChange={(e) => set({ concepto: e.target.value })} placeholder="Ej.: Se acordó 800 t por sequía" />
        </label>
      </div>
    </Modal>
  )
}
