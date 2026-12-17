import { useEffect, useState } from 'react'
import { useApp } from '../../context/AppContext'
import { mensajeError, supabase } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import { liquidadoT, type Cobro, type ConceptoCobro, type ParametroRetencion, type PeriodoContrato } from '../../lib/db'
import { enUnidad, fecha as fmtFecha, hoy, pesos } from '../../lib/format'
import { avisar, Modal } from '../../components/ui'
import type { ContratoConNombre } from './Cobros'

type Props = { contratos: ContratoConNombre[]; existente?: Cobro; anio: number; onCerrar: () => void; onGuardado: () => void }

const redondear = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d

export const CONCEPTOS: Record<ConceptoCobro, string> = { arrendamiento: 'Arrendamiento', riego: 'Servicio de riego', otro: 'Otro concepto' }

// Pagos anteriores del mismo arrendatario en el mes, sujetos a retención.
export type AcumuladoMes = { bruto: number; retenido: number; pagos: number }
const SIN_ACUMULADO: AcumuladoMes = { bruto: 0, retenido: 0, pagos: 0 }

// Retención sugerida RG 830 (Anexo VIII, código 32). Se suman los pagos del mismo arrendatario en el
// mes (art. 26) y la alícuota se aplica sobre el excedente, descontando lo ya retenido. Si se pagan
// varios meses de arrendamiento juntos, se resta un mínimo por cada mes (arts. 16 y 25, último párrafo).
// Es una sugerencia; el importe final se corrige con el del certificado de retención.
export function calcularRetencion(bruto: number, alicuota: number, param: ParametroRetencion | undefined, acumulado: AcumuladoMes = SIN_ACUMULADO, meses = 1) {
  if (!param || !(alicuota > 0)) return 0
  const excedente = Math.max(0, acumulado.bruto + bruto - Number(param.minimo_no_sujeto) * Math.max(1, meses))
  return redondear(Math.max(0, excedente * (alicuota / 100) - acumulado.retenido))
}

const finDeMes = (d: string) => {
  const [a, m] = d.split('-').map(Number)
  return `${d.slice(0, 7)}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}`
}

export function CobroModal({ contratos, existente, anio, onCerrar, onGuardado }: Props) {
  const { vias } = useApp()
  const contratoInicial = contratos.find((c) => c.id === existente?.contrato_id)
  // Cantidad y precio se cargan en la unidad del contrato (qq o t); se guardan en toneladas.
  const factor = (unidad: string | undefined) => (unidad === 'qq' ? 10 : 1)
  const fi = factor(contratoInicial?.unidad)
  const [f, setF] = useState({
    contrato_id: existente?.contrato_id ?? '',
    concepto: existente?.concepto ?? ('arrendamiento' as ConceptoCobro),
    periodo_desde: existente?.periodo_desde ?? '',
    fecha: existente?.fecha ?? (hoy().startsWith(String(anio)) ? hoy() : `${anio}-12-31`),
    fecha_cobro: existente?.fecha_cobro ?? '',
    via_id: String(existente?.via_id ?? 1),
    cantidad: existente && Number(existente.toneladas) ? String(redondear(Number(existente.toneladas) * fi, 3)) : '',
    precio: existente && Number(existente.precio_tn) ? String(redondear(Number(existente.precio_tn) / fi)) : '',
    importe_bruto: existente ? String(existente.importe_bruto) : '',
    alicuota_retencion: existente ? String(existente.alicuota_retencion) : '',
    retencion_ganancias: existente ? String(existente.retencion_ganancias) : '',
    importe_recibido: existente?.importe_recibido != null ? String(existente.importe_recibido) : '',
    comprobante: existente?.comprobante ?? '',
    observaciones: existente?.observaciones ?? '',
    // Solo para el cálculo sugerido: no se guarda.
    meses: '1',
  })
  // Si el usuario edita a mano el bruto o la retención, dejamos de recalcularlos.
  const [brutoManual, setBrutoManual] = useState(Boolean(existente))
  const [retencionManual, setRetencionManual] = useState(Boolean(existente))
  const [alicuotaManual, setAlicuotaManual] = useState(Boolean(existente))

  const contrato = contratos.find((c) => c.id === f.contrato_id)
  const unidad = contrato?.unidad ?? 't'
  const nombreUnidad = unidad === 'qq' ? 'quintales' : 'toneladas'
  const esGrano = f.concepto === 'arrendamiento'

  const { datos } = useDatos(async () => {
    const [p, per] = await Promise.all([
      supabase.from('parametros_retencion').select('*').order('vigencia_desde', { ascending: false }),
      f.contrato_id ? supabase.from('v_arrendamiento_periodos').select('*').eq('contrato_id', f.contrato_id).order('desde') : Promise.resolve({ data: [] }),
    ])
    return { parametros: (p.data as ParametroRetencion[]) ?? [], periodos: (per.data as PeriodoContrato[]) ?? [] }
  }, [f.contrato_id])

  const vigente = (fechaCobro: string) => datos?.parametros.find((p) => p.vigencia_desde <= fechaCobro)

  // La retención se practica al pagar: el mes lo define la fecha de cobro (o la de emisión si falta).
  const fechaPago = f.fecha_cobro || f.fecha
  const mes = fechaPago.slice(0, 7)
  const { datos: previos } = useDatos(async () => {
    if (!contrato || !mes) return []
    const ids = contratos.filter((c) => c.arrendatario_id === contrato.arrendatario_id).map((c) => c.id)
    const ini = `${mes}-01`
    const fin = finDeMes(ini)
    const { data } = await supabase
      .from('cobros_arrendamiento')
      .select('id, concepto, fecha, fecha_cobro, importe_bruto, alicuota_retencion, retencion_ganancias')
      .in('contrato_id', ids)
      .eq('estado', 'vigente')
      .or(`and(fecha_cobro.gte.${ini},fecha_cobro.lte.${fin}),and(fecha_cobro.is.null,fecha.gte.${ini},fecha.lte.${fin})`)
    return (data as Cobro[]) ?? []
  }, [contrato?.arrendatario_id, mes])

  // Pagos del mismo arrendatario y concepto en el mes, anteriores o del mismo día, sujetos a retención.
  const acumuladoPara = (c: typeof f): AcumuladoMes => {
    const hasta = c.fecha_cobro || c.fecha
    const lista = (previos ?? []).filter(
      (p) => p.id !== existente?.id && p.concepto === c.concepto && Number(p.alicuota_retencion) > 0 && (p.fecha_cobro || p.fecha) <= hasta && (p.fecha_cobro || p.fecha).slice(0, 7) === hasta.slice(0, 7),
    )
    return { bruto: lista.reduce((t, p) => t + Number(p.importe_bruto), 0), retenido: lista.reduce((t, p) => t + Number(p.retencion_ganancias), 0), pagos: lista.length }
  }

  const recalcular = (c: typeof f, bm = brutoManual, rm = retencionManual, am = alicuotaManual) => {
    const r = { ...c }
    if (!bm && r.concepto === 'arrendamiento') r.importe_bruto = c.cantidad && c.precio ? String(redondear(Number(c.cantidad) * Number(c.precio))) : ''
    const param = vigente(r.fecha_cobro || r.fecha)
    if (!am) r.alicuota_retencion = param ? String(param.alicuota) : '0'
    if (!rm) r.retencion_ganancias = String(calcularRetencion(Number(r.importe_bruto || 0), Number(r.alicuota_retencion || 0), param, acumuladoPara(r), r.concepto === 'arrendamiento' ? Number(r.meses) : 1))
    return r
  }
  const set = (cambios: Partial<typeof f>) => setF((x) => recalcular({ ...x, ...cambios }))

  // Cuando terminan de llegar los parámetros o los pagos del mes, se actualiza la retención sugerida.
  useEffect(() => {
    if (!existente) setF((x) => recalcular(x))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datos, previos])

  // Año de contrato sugerido: el más antiguo ya iniciado que todavía tiene pendiente.
  const periodos = datos?.periodos ?? []
  const sugerido = periodos.find((p) => p.desde <= hoy() && Number(p.a_cobrar_t) - liquidadoT(p) > 0)?.desde ?? periodos[0]?.desde ?? ''
  const periodo = f.periodo_desde || sugerido

  const neto = Number(f.importe_bruto || 0) - Number(f.retencion_ganancias || 0)
  const control = f.importe_recibido === '' ? null : redondear(neto - Number(f.importe_recibido))
  const param = vigente(fechaPago)
  const acumulado = acumuladoPara(f)

  const guardar = async () => {
    if (esGrano && !(Number(f.cantidad) > 0)) {
      avisar(`Ingresá las cantidades en ${nombreUnidad}.`, 'error')
      return false
    }
    if (!periodo) {
      avisar('Elegí el año de contrato al que se imputa.', 'error')
      return false
    }
    if (f.importe_recibido !== '' && !f.fecha_cobro) {
      avisar('Cargaste una transferencia recibida: completá también la fecha de cobro.', 'error')
      return false
    }
    if (neto < 0) {
      avisar('La retención no puede superar el importe facturado.', 'error')
      return false
    }
    const fu = factor(unidad)
    const registro = {
      contrato_id: f.contrato_id,
      concepto: f.concepto,
      periodo_desde: periodo,
      fecha: f.fecha,
      fecha_cobro: f.fecha_cobro || null,
      via_id: Number(f.via_id),
      toneladas: esGrano ? redondear(Number(f.cantidad) / fu, 3) : 0,
      precio_tn: esGrano ? redondear(Number(f.precio || 0) * fu) : 0,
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
    <Modal titulo={existente ? 'Editar cobro' : 'Registrar liquidación o cobro de arrendamiento'} onCerrar={onCerrar} onGuardar={guardar} ancho="ancho">
      <div className="form-grid">
        <label className="span-2">
          Contrato *
          <select required value={f.contrato_id} disabled={Boolean(existente)} onChange={(e) => set({ contrato_id: e.target.value, periodo_desde: '' })}>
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
          Concepto *
          <select value={f.concepto} onChange={(e) => set({ concepto: e.target.value as ConceptoCobro })}>
            {Object.entries(CONCEPTOS)
              .filter(([id]) => id !== 'riego' || contrato?.servicio_riego || f.concepto === 'riego')
              .map(([id, t]) => (
                <option key={id} value={id}>
                  {t}
                </option>
              ))}
          </select>
        </label>
        <label>
          Año de contrato *
          <select required value={periodo} onChange={(e) => set({ periodo_desde: e.target.value })} disabled={!f.contrato_id}>
            {periodos.map((p) => (
              <option key={p.desde} value={p.desde}>
                {p.periodo} · pendiente {enUnidad(Number(p.a_cobrar_t) - liquidadoT(p), unidad)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Fecha de emisión *
          <input type="date" required value={f.fecha} onChange={(e) => set({ fecha: e.target.value })} />
          <small className="field-help">Define el ejercicio en que figura como liquidado.</small>
        </label>
        <label>
          Fecha de cobro
          <input type="date" value={f.fecha_cobro} onChange={(e) => set({ fecha_cobro: e.target.value })} />
          <small className="field-help">Vacía = liquidado, todavía sin cobrar.</small>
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
        {esGrano && (
          <>
            <label>
              {unidad === 'qq' ? 'Quintales' : 'Toneladas'} *
              <input type="number" min="0.001" step="0.001" required value={f.cantidad} onChange={(e) => set({ cantidad: e.target.value })} />
            </label>
            <label>
              Precio por {unidad === 'qq' ? 'quintal' : 'tonelada'} ($) *
              <input type="number" min="0" step="0.01" required value={f.precio} onChange={(e) => set({ precio: e.target.value })} />
            </label>
          </>
        )}
        <label>
          {esGrano ? 'A facturar ($) *' : 'Importe ($) *'}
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
          {esGrano && (
            <small className="field-help">
              {brutoManual ? (
                <button type="button" className="link" onClick={() => (setBrutoManual(false), setF((x) => recalcular(x, false)))}>
                  Recalcular cantidad × precio
                </button>
              ) : (
                'Calculado: cantidad × precio'
              )}
            </small>
          )}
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
                setAlicuotaManual(true)
                setF((x) => recalcular({ ...x, alicuota_retencion: e.target.value }, brutoManual, retencionManual, true))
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
          {esGrano && (
            <label>
              Meses de arrendamiento que se pagan
              <input type="number" min="1" max="60" step="1" value={f.meses} onChange={(e) => set({ meses: e.target.value })} />
              <small className="field-help">Se resta un mínimo no sujeto por cada mes. Si se paga el año entero: 12.</small>
            </label>
          )}
        </div>
        <p className="hint">
          {param
            ? `Vigente desde ${fmtFecha(param.vigencia_desde)}: alícuota ${param.alicuota} % sobre el excedente del mínimo no sujeto mensual de ${pesos(param.minimo_no_sujeto)}.`
            : 'No hay parámetros de retención cargados (Configuración → Retenciones RG 830). Ingresá la retención manualmente.'}{' '}
          {param && acumulado.pagos > 0 && (
            <>
              Ya hay {acumulado.pagos} {acumulado.pagos === 1 ? 'pago' : 'pagos'} de este arrendatario en el mes por {pesos(acumulado.bruto)} (retenido {pesos(acumulado.retenido)}): no se
              vuelve a restar el mínimo de los mismos meses.{' '}
            </>
          )}
          Si no hubo retención (por ejemplo, un cobro sin factura), poné la alícuota en cero.
          {(retencionManual || alicuotaManual) && (
            <>
              {' '}
              <button type="button" className="link" onClick={() => (setRetencionManual(false), setAlicuotaManual(false), setF((x) => recalcular(x, brutoManual, false, false)))}>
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
