import { useState } from 'react'
import { mensajeError, supabase } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import type { MovimientoSocio, Socio, TipoMovimientoSocio } from '../../lib/db'
import { hoy } from '../../lib/format'
import { avisar, Modal } from '../../components/ui'

type Props = {
  empresaId: string
  socioId?: string
  existente?: MovimientoSocio
  onCerrar: () => void
  onGuardado: () => void
}

export function MovimientoSocioModal({ empresaId, socioId, existente, onCerrar, onGuardado }: Props) {
  const [f, setF] = useState({
    socio_id: existente?.socio_id ?? socioId ?? '',
    fecha: existente?.fecha ?? hoy(),
    tipo_id: existente?.tipo_id ?? '',
    lado: existente ? (Number(existente.debe) > 0 ? 'debe' : 'haber') : 'haber',
    importe: existente ? String(Number(existente.debe) || Number(existente.haber)) : '',
    concepto: existente?.concepto ?? '',
    comprobante: existente?.comprobante ?? '',
    observaciones: existente?.observaciones ?? '',
  })
  const set = (c: Partial<typeof f>) => setF((x) => ({ ...x, ...c }))

  const { datos } = useDatos(async () => {
    const [s, t] = await Promise.all([
      supabase.from('socios').select('*').eq('empresa_id', empresaId).order('nombre'),
      supabase.from('tipos_movimiento_socio').select('*').order('orden'),
    ])
    return { socios: (s.data as Socio[]) ?? [], tipos: (t.data as TipoMovimientoSocio[]) ?? [] }
  }, [empresaId])

  const tipo = datos?.tipos.find((t) => t.id === f.tipo_id)
  const lado = tipo && tipo.lado !== 'libre' ? tipo.lado : f.lado

  const guardar = async () => {
    const importe = Number(f.importe)
    if (!(importe > 0)) {
      avisar('El importe debe ser mayor a cero.', 'error')
      return false
    }
    const registro = {
      socio_id: f.socio_id,
      fecha: f.fecha,
      tipo_id: f.tipo_id,
      debe: lado === 'debe' ? importe : 0,
      haber: lado === 'haber' ? importe : 0,
      concepto: f.concepto || null,
      comprobante: f.comprobante || null,
      observaciones: f.observaciones || null,
    }
    const { error } = existente
      ? await supabase.from('movimientos_socio').update(registro).eq('id', existente.id)
      : await supabase.from('movimientos_socio').insert(registro)
    if (error) {
      avisar(mensajeError(error), 'error')
      return false
    }
    avisar(existente ? 'Movimiento actualizado' : 'Movimiento registrado')
    onGuardado()
  }

  return (
    <Modal titulo={existente ? 'Editar movimiento' : 'Nuevo movimiento de cuenta corriente'} onCerrar={onCerrar} onGuardar={guardar}>
      <div className="form-grid">
        <label>
          Socio *
          <select required value={f.socio_id} onChange={(e) => set({ socio_id: e.target.value })}>
            <option value="">Seleccionar…</option>
            {datos?.socios
              .filter((s) => s.activo || s.id === f.socio_id)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
          </select>
        </label>
        <label>
          Fecha *
          <input type="date" required value={f.fecha} onChange={(e) => set({ fecha: e.target.value })} />
        </label>
        <label>
          Tipo de movimiento *
          <select required value={f.tipo_id} onChange={(e) => set({ tipo_id: e.target.value })}>
            <option value="">Seleccionar…</option>
            {datos?.tipos
              .filter((t) => t.activo || t.id === f.tipo_id)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre}
                </option>
              ))}
          </select>
        </label>
        <label>
          Columna
          <select value={lado} disabled={Boolean(tipo && tipo.lado !== 'libre')} onChange={(e) => set({ lado: e.target.value })}>
            <option value="haber">Haber (la sociedad le debe al socio)</option>
            <option value="debe">Debe (el socio le debe a la sociedad)</option>
          </select>
        </label>
        <label>
          Importe ($) *
          <input type="number" min="0.01" step="0.01" required value={f.importe} onChange={(e) => set({ importe: e.target.value })} />
        </label>
        <label>
          Comprobante
          <input value={f.comprobante} onChange={(e) => set({ comprobante: e.target.value })} placeholder="Ej.: Factura C 0001-00000123" />
        </label>
      </div>
      <label className="full">
        Concepto
        <input value={f.concepto} onChange={(e) => set({ concepto: e.target.value })} />
      </label>
      <label className="full">
        Observaciones
        <textarea value={f.observaciones} onChange={(e) => set({ observaciones: e.target.value })} />
      </label>
    </Modal>
  )
}
