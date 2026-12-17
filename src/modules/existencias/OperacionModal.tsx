import { useMemo, useState } from 'react'
import { useApp } from '../../context/AppContext'
import { mensajeError, supabase } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import type { Campo, Empresa, Lote, MovimientoStock, Silo, StockFila, TipoOperacion } from '../../lib/db'
import { aNumero, hoy, kg, toneladas } from '../../lib/format'
import { avisar, Modal } from '../../components/ui'
import { etiquetaSilo, MOTIVOS, TIPOS_OPERACION } from './stock'

const MOTIVOS_POR_TIPO: Record<TipoOperacion, string[]> = {
  ingreso: ['cosecha', 'compra', 'otro'],
  salida: ['venta', 'consumo', 'otro'],
  reclasificacion: ['reclasificacion'],
  transferencia: ['transferencia'],
  ajuste: ['ajuste'],
}

type Linea = { silo_id: string; via_id: number; cantidad_kg: number }

type Props = {
  empresa: Empresa
  // Líneas de una operación existente para editarla.
  existente?: MovimientoStock[]
  onCerrar: () => void
  onGuardado: () => void
}

// Reconstruye el formulario a partir de las líneas guardadas.
function desdeLineas(lineas: MovimientoStock[]) {
  const cab = lineas[0]
  const neg = lineas.find((l) => Number(l.cantidad_kg) < 0)
  const pos = lineas.find((l) => Number(l.cantidad_kg) > 0)
  const porVia: Record<number, string> = {}
  for (const l of lineas) porVia[l.via_id] = String(Math.abs(Number(l.cantidad_kg)))
  const principal = neg ?? pos ?? cab
  return {
    tipo: cab.tipo,
    fecha: cab.fecha,
    motivo: cab.motivo,
    concepto: cab.concepto ?? '',
    comprobante: cab.comprobante ?? '',
    observaciones: cab.observaciones ?? '',
    silo: principal.silo_id,
    siloDestino: pos && cab.tipo === 'transferencia' ? pos.silo_id : '',
    via: principal.via_id,
    cantidades: porVia,
    cantidad: String(Math.abs(Number(principal.cantidad_kg))),
    signo: Number(principal.cantidad_kg) < 0 ? -1 : 1,
    lote: cab.lote_id ?? '',
    contraparte: cab.contraparte ?? '',
    transportista: cab.transportista ?? '',
    localidad: cab.localidad ?? '',
  }
}

export function OperacionModal({ empresa, existente, onCerrar, onGuardado }: Props) {
  const { vias, nombreVia, cultivos, campanias } = useApp()
  const inicial = existente?.length
    ? desdeLineas(existente)
    : { tipo: 'ingreso' as TipoOperacion, fecha: hoy(), motivo: 'cosecha', concepto: '', comprobante: '', observaciones: '', silo: '', siloDestino: '', via: 1, cantidades: {} as Record<number, string>, cantidad: '', signo: 1, lote: '', contraparte: '', transportista: '', localidad: '' }
  const [f, setF] = useState(inicial)
  const set = (cambios: Partial<typeof f>) => setF((x) => ({ ...x, ...cambios }))

  const { datos } = useDatos(async () => {
    const [s, st, c] = await Promise.all([
      supabase.from('silos').select('*').eq('empresa_id', empresa.id).order('nombre'),
      supabase.from('v_stock').select('*').eq('empresa_id', empresa.id),
      supabase.from('campos').select('*').eq('empresa_id', empresa.id).order('nombre'),
    ])
    const campos = (c.data as Campo[]) ?? []
    const { data: lotes } = campos.length ? await supabase.from('lotes').select('*').in('campo_id', campos.map((x) => x.id)).order('nombre') : { data: [] }
    return { silos: (s.data as Silo[]) ?? [], stock: (st.data as StockFila[]) ?? [], campos, lotes: (lotes as Lote[]) ?? [] }
  }, [empresa.id])

  const silos = (datos?.silos ?? []).filter((s) => s.activo || s.id === f.silo || s.id === f.siloDestino)
  // Al editar, el disponible suma lo que la propia operación ya había movido.
  const disponible = useMemo(() => {
    const d = (siloId: string, viaId: number) => {
      const actual = aNumero(datos?.stock.find((x) => x.silo_id === siloId && x.via_id === viaId)?.kg)
      const propio = existente?.filter((l) => l.silo_id === siloId && l.via_id === viaId).reduce((t, l) => t + Number(l.cantidad_kg), 0) ?? 0
      return actual - propio
    }
    return d
  }, [datos, existente])

  const otraVia = vias.find((v) => v.id !== Number(f.via))?.id ?? 2

  const armarLineas = (): Linea[] | string => {
    const q = Number(f.cantidad)
    if (!f.silo) return 'Elegí el silo.'
    switch (f.tipo) {
      case 'ingreso':
      case 'salida': {
        const signo = f.tipo === 'ingreso' ? 1 : -1
        const lineas = vias.map((v) => ({ silo_id: f.silo, via_id: v.id, cantidad_kg: signo * Number(f.cantidades[v.id] || 0) })).filter((l) => l.cantidad_kg !== 0)
        if (!lineas.length) return 'Ingresá la cantidad en al menos una vía.'
        if (lineas.some((l) => Number.isNaN(l.cantidad_kg) || Math.abs(l.cantidad_kg) < 0)) return 'Las cantidades deben ser positivas.'
        return lineas
      }
      case 'reclasificacion':
        if (!(q > 0)) return 'Ingresá una cantidad mayor a cero.'
        return [
          { silo_id: f.silo, via_id: Number(f.via), cantidad_kg: -q },
          { silo_id: f.silo, via_id: otraVia, cantidad_kg: q },
        ]
      case 'transferencia':
        if (!f.siloDestino || f.siloDestino === f.silo) return 'Elegí un silo de destino distinto al de origen.'
        if (!(q > 0)) return 'Ingresá una cantidad mayor a cero.'
        return [
          { silo_id: f.silo, via_id: Number(f.via), cantidad_kg: -q },
          { silo_id: f.siloDestino, via_id: Number(f.via), cantidad_kg: q },
        ]
      case 'ajuste':
        if (!(q > 0)) return 'Ingresá una cantidad mayor a cero.'
        return [{ silo_id: f.silo, via_id: Number(f.via), cantidad_kg: f.signo * q }]
    }
  }

  const guardar = async () => {
    const lineas = armarLineas()
    if (typeof lineas === 'string') {
      avisar(lineas, 'error')
      return false
    }
    const { error } = await supabase.rpc('guardar_operacion_stock', {
      p_id: existente?.[0]?.operacion_id ?? null,
      p_empresa_id: empresa.id,
      p_fecha: f.fecha,
      p_tipo: f.tipo,
      p_motivo: f.motivo,
      p_concepto: f.concepto || null,
      p_comprobante: f.comprobante || null,
      p_observaciones: f.observaciones || null,
      p_lineas: lineas,
      p_lote_id: f.tipo === 'ingreso' && f.motivo === 'cosecha' && f.lote ? f.lote : null,
      p_contraparte: f.contraparte || null,
      p_transportista: f.transportista || null,
      p_localidad: f.localidad || null,
    })
    if (error) {
      avisar(mensajeError(error), 'error')
      return false
    }
    avisar(existente ? 'Movimiento actualizado' : 'Movimiento registrado')
    onGuardado()
  }

  const cambiarTipo = (tipo: TipoOperacion) => set({ tipo, motivo: MOTIVOS_POR_TIPO[tipo][0] })
  const ayudaDisponible = (siloId: string, viaId: number) => (siloId ? `Disponible: ${toneladas(disponible(siloId, viaId))}` : '')
  // Solo se transfiere entre silos del mismo cultivo y campaña.
  const origen = silos.find((s) => s.id === f.silo)
  const destinos = silos.filter((s) => s.id !== f.silo && s.cultivo_id === origen?.cultivo_id && s.campania_id === origen?.campania_id)
  const selectorSilo = (valor: string, onCambio: (v: string) => void, etiqueta: string, opciones: Silo[], ayuda = '') => (
    <label>
      {etiqueta} *
      <select required value={valor} onChange={(e) => onCambio(e.target.value)}>
        <option value="">Seleccionar…</option>
        {opciones.map((s) => (
          <option key={s.id} value={s.id}>
            {etiquetaSilo(s, cultivos, campanias)}
          </option>
        ))}
      </select>
      {ayuda && <small className="field-help">{ayuda}</small>}
    </label>
  )

  return (
    <Modal titulo={existente ? 'Editar movimiento' : 'Nuevo movimiento de stock'} subtitulo={empresa.nombre} onCerrar={onCerrar} onGuardar={guardar} ancho="ancho">
      {datos && datos.silos.length === 0 && <p className="error-box">Esta empresa no tiene silos. Cargalos primero en "Silos y ubicaciones".</p>}
      <div className="form-grid">
        <label>
          Tipo de movimiento *
          <select value={f.tipo} onChange={(e) => cambiarTipo(e.target.value as TipoOperacion)} disabled={Boolean(existente)}>
            {Object.entries(TIPOS_OPERACION).map(([id, t]) => (
              <option key={id} value={id}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label>
          Fecha *
          <input type="date" required value={f.fecha} onChange={(e) => set({ fecha: e.target.value })} />
        </label>
        {MOTIVOS_POR_TIPO[f.tipo].length > 1 && (
          <label>
            Motivo *
            <select value={f.motivo} onChange={(e) => set({ motivo: e.target.value })}>
              {MOTIVOS_POR_TIPO[f.tipo].map((m) => (
                <option key={m} value={m}>
                  {MOTIVOS[m]}
                </option>
              ))}
            </select>
          </label>
        )}
        {selectorSilo(f.silo, (v) => set({ silo: v, siloDestino: '' }), f.tipo === 'transferencia' ? 'Silo de origen' : 'Silo', silos)}
        {f.tipo === 'transferencia' && selectorSilo(f.siloDestino, (v) => set({ siloDestino: v }), 'Silo de destino', destinos, 'Del mismo cultivo y campaña que el de origen.')}
      </div>

      {(f.tipo === 'ingreso' || f.tipo === 'salida') && (
        <fieldset className="split">
          <legend>{f.tipo === 'ingreso' ? 'Cantidad que ingresa, dividida por vía (kg)' : 'Cantidad que sale de cada vía (kg)'}</legend>
          <div className="form-grid">
            {vias.map((v) => (
              <label key={v.id}>
                {v.nombre}
                <input type="number" min="0" step="1" value={f.cantidades[v.id] ?? ''} onChange={(e) => set({ cantidades: { ...f.cantidades, [v.id]: e.target.value } })} placeholder="0" />
                <small className="field-help">{f.tipo === 'salida' ? ayudaDisponible(f.silo, v.id) : ''}</small>
              </label>
            ))}
          </div>
          <p className="hint">Total de la operación: {kg(vias.reduce((t, v) => t + Number(f.cantidades[v.id] || 0), 0))}</p>
        </fieldset>
      )}

      {(f.tipo === 'reclasificacion' || f.tipo === 'transferencia' || f.tipo === 'ajuste') && (
        <div className="form-grid mt">
          <label>
            {f.tipo === 'reclasificacion' ? 'Pasar desde' : 'Vía'} *
            <select value={f.via} onChange={(e) => set({ via: Number(e.target.value) })}>
              {vias.map((v) => (
                <option key={v.id} value={v.id}>
                  {f.tipo === 'reclasificacion' ? `${v.nombre} → ${nombreVia(vias.find((o) => o.id !== v.id)?.id ?? 0)}` : v.nombre}
                </option>
              ))}
            </select>
            <small className="field-help">{ayudaDisponible(f.silo, Number(f.via))}</small>
          </label>
          {f.tipo === 'ajuste' && (
            <label>
              Sentido del ajuste *
              <select value={f.signo} onChange={(e) => set({ signo: Number(e.target.value) })}>
                <option value={1}>Aumenta el stock</option>
                <option value={-1}>Disminuye el stock</option>
              </select>
            </label>
          )}
          <label>
            Cantidad (kg) *
            <input type="number" min="1" step="1" required value={f.cantidad} onChange={(e) => set({ cantidad: e.target.value })} />
            <small className="field-help">{f.cantidad ? toneladas(Number(f.cantidad)) : ''}</small>
          </label>
        </div>
      )}

      <div className="form-grid mt">
        {f.tipo === 'ingreso' && f.motivo === 'cosecha' && (
          <label>
            Lote de origen
            <select value={f.lote} onChange={(e) => set({ lote: e.target.value })}>
              <option value="">Sin especificar</option>
              {datos?.lotes.map((l) => (
                <option key={l.id} value={l.id}>
                  {datos.campos.find((c) => c.id === l.campo_id)?.nombre} · {l.nombre}
                </option>
              ))}
            </select>
            <small className="field-help">Permite calcular el rinde por lote en "Producción".</small>
          </label>
        )}
        {(f.tipo === 'salida' || f.tipo === 'ingreso') && (
          <label>
            {f.tipo === 'salida' ? 'Destino (acopio / comprador)' : 'Proveedor / procedencia'}
            <input value={f.contraparte} onChange={(e) => set({ contraparte: e.target.value })} placeholder={f.tipo === 'salida' ? 'Ej.: ROAGRO, Dimaflo, ACA' : ''} />
          </label>
        )}
        <label>
          Transportista (flete)
          <input value={f.transportista} onChange={(e) => set({ transportista: e.target.value })} />
        </label>
        <label>
          Localidad
          <input value={f.localidad} onChange={(e) => set({ localidad: e.target.value })} placeholder="Ej.: Burzaco, Toledo, Rosario" />
        </label>
        <label>
          Concepto
          <input value={f.concepto} onChange={(e) => set({ concepto: e.target.value })} placeholder="Ej.: Cosecha lote Norte" />
        </label>
        <label>
          Comprobante
          <input value={f.comprobante} onChange={(e) => set({ comprobante: e.target.value })} placeholder="Carta de porte, ticket de balanza…" />
        </label>
      </div>
      <label className="full">
        Observaciones
        <textarea value={f.observaciones} onChange={(e) => set({ observaciones: e.target.value })} />
      </label>
    </Modal>
  )
}
