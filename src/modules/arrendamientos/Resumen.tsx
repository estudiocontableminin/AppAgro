import { useState } from 'react'
import { Banknote, FileDown, Receipt, Scale, Wheat } from 'lucide-react'
import { mensajeError, supabase } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import { liquidadoT, type ResumenContrato } from '../../lib/db'
import { fecha, pesos, sumar, tn, tnYqq } from '../../lib/format'
import { exportarCsv } from '../../lib/csv'
import { Metric } from '../../components/Metric'
import { Cargando, Card, ErrorCarga, Vacio } from '../../components/ui'
import { DetalleContrato } from './DetalleContrato'

export function Resumen({ empresaId, anio, cerrado }: { empresaId: string; anio: number; cerrado: boolean }) {
  const [detalle, setDetalle] = useState<ResumenContrato | null>(null)
  const { datos, error, cargando, recargar } = useDatos(async () => {
    const { data, error } = await supabase.rpc('resumen_arrendamientos', { p_empresa: empresaId, p_anio: anio })
    if (error) throw new Error(mensajeError(error))
    return data as ResumenContrato[]
  }, [empresaId, anio])

  if (error) return <ErrorCarga error={error} />
  if (cargando && !datos) return <Cargando />
  const filas = datos ?? []
  const t = (campo: keyof ResumenContrato) => sumar(filas, (f) => f[campo])
  const liquidado = sumar(filas, liquidadoT)

  const exportar = () =>
    exportarCsv(
      `arrendamientos-${anio}`,
      [
        { titulo: 'Arrendatario', valor: (f: ResumenContrato) => f.arrendatario },
        { titulo: 'Campo', valor: (f) => f.campo },
        { titulo: 'Lote', valor: (f) => f.lote },
        { titulo: 'Cultivo', valor: (f) => f.cultivo },
        { titulo: 'Vigencia desde', valor: (f) => fecha(f.fecha_inicio) },
        { titulo: 'Vigencia hasta', valor: (f) => fecha(f.fecha_fin) },
        { titulo: 'Toneladas anuales pactadas', valor: (f) => Number(f.toneladas_anuales) },
        { titulo: 'Saldo ejercicios anteriores (t)', valor: (f) => Number(f.saldo_anterior) },
        { titulo: `Devengado ${anio} (t)`, valor: (f) => Number(f.devengado_ejercicio) },
        { titulo: 'Devengado a la fecha (t)', valor: (f) => Number(f.devengado_a_la_fecha) },
        { titulo: 'Ajustes (t)', valor: (f) => Number(f.ajustes) },
        { titulo: 'Liquidado (t)', valor: (f) => liquidadoT(f) },
        { titulo: 'Pendiente de liquidar (t)', valor: (f) => Number(f.pendiente) },
        { titulo: 'Cobrado (t)', valor: (f) => Number(f.cobrado_t) },
        { titulo: 'Liquidado sin cobrar (t)', valor: (f) => Number(f.sin_cobrar_t ?? 0) },
        { titulo: 'Liquidado sin cobrar ($)', valor: (f) => Number(f.sin_cobrar_bruto ?? 0) },
        { titulo: 'Cobrado bruto ($)', valor: (f) => Number(f.cobrado_bruto) },
        { titulo: 'Retención Ganancias RG 830 ($)', valor: (f) => Number(f.retenciones) },
        { titulo: 'Neto percibido ($)', valor: (f) => Number(f.cobrado_neto) },
      ],
      filas,
    )

  return (
    <>
      <section className="metrics">
        <Metric icon={<Wheat />} label="Devengado a la fecha" value={tn(t('devengado_a_la_fecha') + t('ajustes'))} detail={`Del ejercicio completo: ${tn(t('devengado_ejercicio'))}`} tone="purple" />
        <Metric icon={<Receipt />} label="Liquidado" value={tn(liquidado)} detail={`Sin cobrar: ${tn(t('sin_cobrar_t'))} · ${pesos(t('sin_cobrar_bruto'))}`} tone="green" />
        <Metric icon={<Scale />} label="Pendiente de liquidar" value={tnYqq(t('pendiente'))} detail={`Incluye ${tn(t('saldo_anterior'))} de ejercicios anteriores`} tone="amber" />
        <Metric icon={<Banknote />} label="Neto percibido" value={pesos(t('cobrado_neto'))} detail={`${tn(t('cobrado_t'))} cobradas · Retenciones ${pesos(t('retenciones'))}`} tone="blue" />
      </section>

      <Card
        titulo={`Contratos · ejercicio ${anio}`}
        detalle="Devengado mensual: toneladas anuales ÷ 12, prorrateado por días. Hacé clic en un contrato para ver el detalle mes a mes."
        className="table-card"
        acciones={
          <button className="outline" onClick={exportar} disabled={!filas.length}>
            <FileDown size={16} />
            Exportar
          </button>
        }
      >
        {filas.length === 0 ? (
          <Vacio titulo={`No hay contratos vigentes en ${anio}`}>Cargá arrendatarios, campos y contratos en sus pestañas.</Vacio>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Arrendatario / campo</th>
                  <th className="right">Anual pactado</th>
                  <th className="right">Saldo anterior</th>
                  <th className="right">Devengado a la fecha</th>
                  <th className="right">Ajustes</th>
                  <th className="right">Liquidado</th>
                  <th className="right">Pendiente de liquidar</th>
                  <th className="right">Cobrado</th>
                  <th className="right">Neto percibido</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.contrato_id} className="clickable" onClick={() => setDetalle(f)}>
                    <td>
                      <b>{f.arrendatario}</b>
                      <small className="muted block">
                        {f.campo}
                        {f.lote ? ` · ${f.lote}` : ''} · {f.cultivo ?? 'sin cultivo'} · {fecha(f.fecha_inicio)} al {fecha(f.fecha_fin)}
                      </small>
                    </td>
                    <td className="right num">{tn(f.toneladas_anuales)}</td>
                    <td className="right num">{tn(f.saldo_anterior)}</td>
                    <td className="right num">{tn(f.devengado_a_la_fecha)}</td>
                    <td className="right num">{Number(f.ajustes) ? tn(f.ajustes) : ''}</td>
                    <td className="right num">{tn(liquidadoT(f))}</td>
                    <td className={`right num ${Number(f.pendiente) > 0 ? 'warning' : ''}`}>
                      <b>{tn(f.pendiente)}</b>
                    </td>
                    <td className="right num positive">
                      {tn(f.cobrado_t)}
                      {Number(f.sin_cobrar_t) > 0 && <small className="warning block">Sin cobrar {tn(f.sin_cobrar_t)}</small>}
                    </td>
                    <td className="right num">{pesos(f.cobrado_neto)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td className="right num">{tn(t('toneladas_anuales'))}</td>
                  <td className="right num">{tn(t('saldo_anterior'))}</td>
                  <td className="right num">{tn(t('devengado_a_la_fecha'))}</td>
                  <td className="right num">{tn(t('ajustes'))}</td>
                  <td className="right num">{tn(liquidado)}</td>
                  <td className="right num">{tn(t('pendiente'))}</td>
                  <td className="right num">{tn(t('cobrado_t'))}</td>
                  <td className="right num">{pesos(t('cobrado_neto'))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      {detalle && (
        <DetalleContrato
          resumen={detalle}
          anio={anio}
          cerrado={cerrado}
          onCerrar={() => setDetalle(null)}
          onCambio={recargar}
        />
      )}
    </>
  )
}
