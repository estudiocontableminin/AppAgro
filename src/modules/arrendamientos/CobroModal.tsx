import { useState } from 'react'
import { useApp } from '../../context/AppContext'
import { mensajeError, supabase } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import type { Cobro, ParametroRetencion, PeriodoContrato } from '../../lib/db'
import { fecha as fmtFecha, hoy, pesos, tn } from '../../lib/format'
import { avisar, Modal } from '../../components/ui'
import type { ContratoConNombre } from './Cobros'

type Props = { contratos: ContratoConNombre[]; existente?: Cobro; anio: number; onCerrar: () => void; onGuardado: () => void }

const redondear = (n: number) => Math.round(n * 100) / 100

// Retención sugerida RG 830: (bruto − mínimo no sujeto) × alícuota, nunca negativa.
// Es una sugerencia por pago; el importe final se corrige con el del certificado de retención.
export function calcularRetencion(bruto: number, param: ParametroRetencion | undefined) {
  if (!param) return 0
  return redondear(Math.max(0, bruto - Number(param.minimo_no_sujeto)) * (Number(param.alicuota) / 100))
}

export function CobroModal({ contratos, existente, anio, onCerrar, onGuardado }: Props) {
  const { vias } = useApp()
  const [f, setF] = useState({
    contrato_id: existente?.contrato_id ?? '',
    periodo_desde: existente?.periodo_desde ?? '',
    fecha: existente?.fecha ?? (hoy().startsWith(String(anio)) ? hoy() : `${anio}-12-31`),
    fecha_cobro: existente?.fecha_cobro ?? '',
    via_id: String(existente?.via_id ?? 1),
    toneladas: existente ? String(existente.toneladas) : '',
    precio_tn: existente ? String(existente.precio_tn) : '',
    importe_bruto: existente ? String(existente.importe_bruto) : '',
    alicuota_retencion: existente ? String(existente.alicuota_retencion) : '',
    retencion_ganancias: existente ? String(existente.retencion_ganancias) : '',
    importe_recibido: existente?.importe_recibido != null ? String(existente.importe_recibido) : '',
    comprobante: existente?.comprobante ?? '',
    observaciones: existente?.observaciones ?? '',
  })
  // Si el usuario edita a mano el bruto o la retención, dejamos de recalcularlos.
  const [brutoManual, setBrutoManual] = useState(Boolean(existente))
  const [retencionManual, setRetencionManual] = useState(Boolean(existente))

  const { datos } = useDatos(async () => {
    const [p, per] = await Promise.all([
      supabase.from('parametros_retencion').select('*').order('vigencia_desde', { ascending: false }),
      f.contrato_id ? supabase.from('v_arrendamiento_periodos').select('*').eq('contrato_id', f.contrato_id).order('desde') : Promise.resolve({ data: [] }),
    ])
    return { parametros: (p.data as ParametroRetencion[]) ?? [], periodos: (per.data as PeriodoContrato[]) ?? [] }
  }, [f.contrato_id])

  const vigente = (fechaCobro: string) => datos?.parametros.find((p) => p.vigencia_desde <= fechaCobro)

  const recalcular = (c: typeof f, bm = brutoManual, rm = retencionManual) => {
    const r = { ...c }
    if (!bm) r.importe_bruto = c.toneladas && c.precio_tn ? String(redondear(Number(c.toneladas) * Number(c.precio_tn))) : ''
    const param = vigente(r.fecha)
    if (!rm) {
      r.alicuota_retencion = param ? String(param.alicuota) : '0'
      r.retencion_ganancias = String(calcularRetencion(Number(r.importe_bruto || 0), param))
    }
    return r
  }
  const set = (cambios: Partial<typeof f>) => setF((x) => recalcular({ ...x, ...cambios }))

  // Año de contrato sugerido: el más antiguo ya iniciado que todavía tiene pendiente.
  const periodos = datos?.periodos ?? []
  const sugerido = periodos.find((p) => p.desde <= hoy() && Number(p.pactado_t) - Number(p.cobrado_t) > 0)?.desde ?? periodos[0]?.desde ?? ''
  const periodo = f.periodo_desde || sugerido

  const neto = Number(f.importe_bruto || 0) - Number(f.retencion_ganancias || 0)
  const control = f.importe_recibido === '' ? null : redondear(neto - Number(f.importe_recibido))
  const param = vigente(f.fecha)

  const guardar = async () => {
    if (!(Number(f.toneladas) > 0)) {
      avisar('Las toneladas deben ser mayores a cero.', 'error')
      return false
    }
    if (!periodo) {
      avisar('Elegí el año de contrato al que se imputa el cobro.', 'error')
      return false
    }
    if (neto < 0) {
      avisar('La retención no puede superar el importe facturado.', 'error')
      return false
    }
    const registro = {
      contrato_id: f.contrato_id,
      periodo_desde: periodo,
      fecha: f.fecha,
      fecha_cobro: f.fecha_cobro || null,
      via_id: Number(f.via_id),
      toneladas: Number(f.toneladas),
      precio_tn: Number(f.precio_tn || 0),
      importe_bruto: Number(f.importe_bruto || 0),
      alicuota_retencion: Number(f.alicuota_retencion || 0),
      retencion_ganancias: Number(f.retencion_ganancias || 0),
      importe_recibido: f.importe_recibido === '' ? null : Number(f.importe_recibido),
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
          <select required value={f.contrato_id} onChange={(e) => set({ contrato_id: e.target.value, periodo_desde: '' })}>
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
          Año de contrato que cancela *
          <select required value={periodo} onChange={(e) => set({ periodo_desde: e.target.value })} disabled={!f.contrato_id}>
            {periodos.map((p) => (
              <option key={p.desde} value={p.desde}>
                {p.periodo} · pendiente {tn(Number(p.pactado_t) - Number(p.cobrado_t))}
              </option>
            ))}
          </select>
        </label>
        <label>
          Vía *
          <select value={f.via_id} onChange={(e) => set({ via_id: e.target.value })}>
            {vias.map((v) => (
              <option key={v.id} value={v.id}>
                {v.nombre}
              </option>
            ))}
          </select>
        </label>
        <label>
          Fecha de emisión *
          <input type="date" required value={f.fecha} onChange={(e) => set({ fecha: e.target.value })} />
          <small className="field-help">Define el ejercicio del cobro.</small>
        </label>
        <label>
          Fecha de cobro
          <input type="date" value={f.fecha_cobro} onChange={(e) => set({ fecha_cobro: e.target.value })} />
          <small className="field-help">Vacía = facturado pendiente de cobro.</small>
        </label>
        <label>
          Toneladas *
          <input type="number" min="0.001" step="0.001" required value={f.toneladas} onChange={(e) => set({ toneladas: e.target.value })} />
        </label>
        <label>
          Precio por tonelada ($) *
          <input type="number" min="0" step="0.01" required value={f.precio_tn} onChange={(e) => set({ precio_tn: e.target.value })} />
        </label>
        <label>
          A facturar ($) *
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
                Recalcular t × precio
              </button>
            ) : (
              'Calculado: toneladas × precio'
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
          Si el certificado indica otro importe, corregilo acá.
          {retencionManual && (
            <>
              {' '}
              <button type="button" className="link" onClick={() => (setRetencionManual(false), setF((x) => recalcular(x, brutoManual, false)))}>
                Recalcular retención
              </button>
            </>
          )}
        </p>
        <div className="form-grid">
          <label>
            Transferencia recibida ($)
            <input type="number" min="0" step="0.01" value={f.importe_recibido} placeholder={String(neto || '')} onChange={(e) => setF((x) => ({ ...x, importe_recibido: e.target.value }))} />
            <small className="field-help">Lo que efectivamente entró. Se compara con el neto (columna "Control" de la planilla).</small>
          </label>
          <div className="neto">
            Neto a percibir: <b>{pesos(neto)}</b>
            {control !== null && (
              <small className={`block ${control === 0 ? 'positive' : 'warning'}`}>{control === 0 ? 'Control OK: coincide con lo recibido' : `Diferencia de control: ${pesos(control)}`}</small>
            )}
          </div>
        </div>
      </fieldset>

      <div className="form-grid mt">
        <label>
          Comprobante
          <input value={f.comprobante} onChange={(e) => setF((x) => ({ ...x, comprobante: e.target.value }))} placeholder="Factura, liquidación, certificado…" />
        </label>
        <label>
          Observaciones
          <input value={f.observaciones} onChange={(e) => setF((x) => ({ ...x, observaciones: e.target.value }))} />
        </label>
      </div>
    </Modal>
  )
}
