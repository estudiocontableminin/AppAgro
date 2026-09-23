import { useState } from 'react'
import { useApp } from '../../context/AppContext'
import { mensajeError, supabase } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import type { Entidad, MovimientoSocio, Socio, TipoMovimientoSocio } from '../../lib/db'
import { hoy } from '../../lib/format'
import { avisar, Modal } from '../../components/ui'
import { FORMAS_PAGO } from './saldo'

type Props = {
  empresaId?: string
  socioId?: string
  existente?: MovimientoSocio
  onCerrar: () => void
  onGuardado: () => void
}

export function MovimientoSocioModal({ empresaId, socioId, existente, onCerrar, onGuardado }: Props) {
  const { empresa, empresas } = useApp()
  const [f, setF] = useState({
    empresa_id: existente?.empresa_id ?? empresaId ?? empresa?.id ?? '',
    socio_id: existente?.socio_id ?? socioId ?? '',
    fecha: existente?.fecha ?? hoy(),
    tipo_id: existente?.tipo_id ?? '',
    entidad_id: existente?.entidad_id ?? '',
    entidad_destino: '',
    lado: existente ? (Number(existente.debe) !== 0 ? 'debe' : 'haber') : 'debe',
    importe: existente ? String(Math.abs(Number(existente.debe) || Number(existente.haber))) : '',
    forma_pago: existente?.forma_pago ?? '',
    pagado_por: existente?.pagado_por_empresa_id ?? '',
    concepto: existente?.concepto ?? '',
    comprobante: existente?.comprobante ?? '',
    observaciones: existente?.observaciones ?? '',
  })
  const set = (c: Partial<typeof f>) => setF((x) => ({ ...x, ...c }))

  const { datos } = useDatos(async () => {
    const [s, t, e] = await Promise.all([
      supabase.from('socios').select('*').order('nombre'),
      supabase.from('tipos_movimiento_socio').select('*').order('orden'),
      supabase.from('entidades').select('*').order('tipo').order('nombre'),
    ])
    return { socios: (s.data as Socio[]) ?? [], tipos: (t.data as TipoMovimientoSocio[]) ?? [], entidades: (e.data as Entidad[]) ?? [] }
  }, [])

  const tipo = datos?.tipos.find((t) => t.id === f.tipo_id)
  const lado = tipo && tipo.lado !== 'libre' ? tipo.lado : f.lado
  const esEndoso = Boolean(tipo?.es_endoso)
  // Por defecto la entidad es la propia empresa de la cuenta.
  const entidadEmpresa = datos?.entidades.find((e) => e.empresa_id === f.empresa_id)?.id ?? ''
  const entidadId = f.entidad_id || (esEndoso ? '' : entidadEmpresa)
  const destinoId = f.entidad_destino || entidadEmpresa

  const guardar = async () => {
    const importe = Number(f.importe)
    if (!(importe > 0)) {
      avisar('El importe debe ser mayor a cero.', 'error')
      return false
    }
    if (!f.empresa_id) {
      avisar('Elegí la empresa de la cuenta.', 'error')
      return false
    }
    const base = {
      empresa_id: f.empresa_id,
      socio_id: f.socio_id,
      fecha: f.fecha,
      tipo_id: f.tipo_id,
      concepto: f.concepto || null,
      comprobante: f.comprobante || null,
      observaciones: f.observaciones || null,
    }

    let error
    if (esEndoso) {
      if (!entidadId || entidadId === destinoId) {
        avisar('Elegí de quién es el valor endosado y a quién se endosó (deben ser distintos).', 'error')
        return false
      }
      // Endoso: cobro del tercero (+) y entrega a la entidad destino (−), vinculados para anularse juntos.
      const grupo_id = crypto.randomUUID()
      ;({ error } = await supabase.from('movimientos_socio').insert([
        { ...base, entidad_id: entidadId, haber: importe, forma_pago: 'endoso', grupo_id },
        { ...base, entidad_id: destinoId, haber: -importe, forma_pago: 'endoso', grupo_id },
      ]))
    } else {
      const monto = importe * (tipo?.signo ?? 1)
      const registro = {
        ...base,
        entidad_id: entidadId,
        forma_pago: f.forma_pago || null,
        // Si pagó otra empresa del grupo, se genera sola la deuda en "Entre empresas".
        pagado_por_empresa_id: lado === 'haber' && f.pagado_por && f.pagado_por !== f.empresa_id ? f.pagado_por : null,
        debe: lado === 'debe' ? monto : 0,
        haber: lado === 'haber' ? monto : 0,
      }
      ;({ error } = existente
        ? await supabase.from('movimientos_socio').update(registro).eq('id', existente.id)
        : await supabase.from('movimientos_socio').insert(registro))
    }
    if (error) {
      avisar(mensajeError(error), 'error')
      return false
    }
    avisar(existente ? 'Movimiento actualizado' : 'Movimiento registrado')
    onGuardado()
  }

  const opcionesEntidad = datos?.entidades.filter((e) => e.activo || e.id === f.entidad_id) ?? []

  return (
    <Modal titulo={existente ? 'Editar movimiento' : 'Nuevo movimiento de cuenta corriente'} onCerrar={onCerrar} onGuardar={guardar} ancho="ancho">
      <div className="form-grid">
        <label>
          Cuenta de la empresa *
          <select required value={f.empresa_id} disabled={Boolean(existente)} onChange={(e) => set({ empresa_id: e.target.value })}>
            <option value="">Seleccionar…</option>
            {empresas.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
              </option>
            ))}
          </select>
        </label>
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
          <select required value={f.tipo_id} disabled={Boolean(existente)} onChange={(e) => set({ tipo_id: e.target.value, entidad_id: '' })}>
            <option value="">Seleccionar…</option>
            {datos?.tipos
              .filter((t) => (t.activo || t.id === f.tipo_id) && !(existente && t.es_endoso))
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre}
                </option>
              ))}
          </select>
        </label>

        {esEndoso ? (
          <>
            <label>
              Valor recibido de (quien pagó) *
              <select required value={f.entidad_id} onChange={(e) => set({ entidad_id: e.target.value })}>
                <option value="">Seleccionar…</option>
                {opcionesEntidad.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Endosado a *
              <select required value={destinoId} onChange={(e) => set({ entidad_destino: e.target.value })}>
                {opcionesEntidad.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nombre}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <>
            <label>
              Entidad (a quién factura / de quién cobra) *
              <select required value={entidadId} onChange={(e) => set({ entidad_id: e.target.value })}>
                <option value="">Seleccionar…</option>
                {opcionesEntidad.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Columna
              <select value={lado} disabled={Boolean(tipo && tipo.lado !== 'libre')} onChange={(e) => set({ lado: e.target.value })}>
                <option value="debe">Debe (facturado por el socio)</option>
                <option value="haber">Haber (cobrado por el socio)</option>
              </select>
            </label>
          </>
        )}

        <label>
          Importe ($) *
          <input type="number" min="0.01" step="0.01" required value={f.importe} onChange={(e) => set({ importe: e.target.value })} />
          <small className="field-help">{tipo?.signo === -1 ? 'Se registra en negativo (resta lo facturado).' : ''}</small>
        </label>
        {!esEndoso && lado === 'haber' && (
          <label>
            Forma de pago
            <select value={f.forma_pago} onChange={(e) => set({ forma_pago: e.target.value })}>
              <option value="">—</option>
              {Object.entries(FORMAS_PAGO)
                .filter(([id]) => id !== 'endoso')
                .map(([id, t]) => (
                  <option key={id} value={id}>
                    {t}
                  </option>
                ))}
            </select>
          </label>
        )}
        {!esEndoso && lado === 'haber' && (
          <label>
            Pagado por
            <select value={f.pagado_por || f.empresa_id} onChange={(e) => set({ pagado_por: e.target.value })}>
              {empresas.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.id === f.empresa_id ? `${e.nombre} (la misma empresa)` : e.nombre}
                </option>
              ))}
            </select>
            <small className="field-help">
              {f.pagado_por && f.pagado_por !== f.empresa_id ? 'Se registra automáticamente la deuda entre empresas.' : 'Si pagó la otra empresa del grupo, elegila acá.'}
            </small>
          </label>
        )}
        <label>
          Comprobante
          <input value={f.comprobante} onChange={(e) => set({ comprobante: e.target.value })} placeholder="Ej.: Factura C 0001-00000123" />
        </label>
        <label>
          Concepto
          <input value={f.concepto} onChange={(e) => set({ concepto: e.target.value })} placeholder="Ej.: Honorarios marzo, cuota 2/3 arrendamiento" />
        </label>
      </div>
      {esEndoso && (
        <p className="hint mt">
          Se registran dos líneas en el Haber: el cobro a quien pagó (+) y la entrega a quien se endosó (−). Se anulan juntas.
        </p>
      )}
      <label className="full">
        Observaciones
        <textarea value={f.observaciones} onChange={(e) => set({ observaciones: e.target.value })} />
      </label>
    </Modal>
  )
}
