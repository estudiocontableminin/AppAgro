import { useState } from 'react'
import { Banknote, FileDown, Receipt, Scale, Wheat } from 'lucide-react'
import { mensajeError, supabase } from '../../lib/supabase'
import { useDatos } from '../../lib/hooks'
import type { ResumenContrato } from '../../lib/db'
import { fecha, pesos, quintales, sumar } from '../../lib/format'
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
        { titulo: 'QQ anuales pactados', valor: (f) => Number(f.quintales_anuales) },
        { titulo: 'Saldo ejercicios anteriores (qq)', valor: (f) => Number(f.saldo_anterior) },
        { titulo: `Devengado ${anio} (qq)`, valor: (f) => Number(f.devengado_ejercicio) },
        { titulo: 'Devengado a la fecha (qq)', valor: (f) => Number(f.devengado_a_la_fecha) },
        { titulo: 'Ajustes (qq)', valor: (f) => Number(f.ajustes) },
        { titulo: 'Cobrado (qq)', valor: (f) => Number(f.cobrado_qq) },
        { titulo: 'Pendiente (qq)', valor: (f) => Number(f.pendiente) },
        { titulo: 'Cobrado bruto ($)', valor: (f) => Number(f.cobrado_bruto) },
        { titulo: 'Retención Ganancias RG 830 ($)', valor: (f) => Number(f.retenciones) },
        { titulo: 'Neto percibido ($)', valor: (f) => Number(f.cobrado_neto) },
      ],
      filas,
    )

  return (
    <>
      <section className="metrics">
        <Metric icon={<Wheat />} label="Devengado a la fecha" value={quintales(t('devengado_a_la_fecha') + t('ajustes'))} detail={`Del ejercicio completo: ${quintales(t('devengado_ejercicio'))}`} tone="purple" />
        <Metric icon={<Receipt />} label="Cobrado" value={quintales(t('cobrado_qq'))} detail={`Bruto ${pesos(t('cobrado_bruto'))}`} tone="green" />
        <Metric icon={<Scale />} label="Pendiente de cobro" value={quintales(t('pendiente'))} detail={`Incluye ${quintales(t('saldo_anterior'))} de ejercicios anteriores`} tone="amber" />
        <Metric icon={<Banknote />} label="Neto percibido" value={pesos(t('cobrado_neto'))} detail={`Retenciones RG 830: ${pesos(t('retenciones'))}`} tone="blue" />
      </section>

      <Card
        titulo={`Contratos · ejercicio ${anio}`}
        detalle="Devengado mensual: quintales anuales ÷ 12, prorrateado por días. Hacé clic en un contrato para ver el detalle mes a mes."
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
                  <th className="right">QQ anuales</th>
                  <th className="right">Saldo anterior</th>
                  <th className="right">Devengado a la fecha</th>
                  <th className="right">Ajustes</th>
                  <th className="right">Cobrado</th>
                  <th className="right">Pendiente</th>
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
                    <td className="right num">{quintales(f.quintales_anuales)}</td>
                    <td className="right num">{quintales(f.saldo_anterior)}</td>
                    <td className="right num">{quintales(f.devengado_a_la_fecha)}</td>
                    <td className="right num">{Number(f.ajustes) ? quintales(f.ajustes) : ''}</td>
                    <td className="right num positive">{quintales(f.cobrado_qq)}</td>
                    <td className={`right num ${Number(f.pendiente) > 0 ? 'warning' : ''}`}>
                      <b>{quintales(f.pendiente)}</b>
                    </td>
                    <td className="right num">{pesos(f.cobrado_neto)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td className="right num">{quintales(t('quintales_anuales'))}</td>
                  <td className="right num">{quintales(t('saldo_anterior'))}</td>
                  <td className="right num">{quintales(t('devengado_a_la_fecha'))}</td>
                  <td className="right num">{quintales(t('ajustes'))}</td>
                  <td className="right num">{quintales(t('cobrado_qq'))}</td>
                  <td className="right num">{quintales(t('pendiente'))}</td>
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
