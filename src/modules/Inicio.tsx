import { Building2, Layers, Scale, Warehouse } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { supabase } from '../lib/supabase'
import { navegar, useDatos } from '../lib/hooks'
import { liquidadoT, type MovimientoStock, type ResumenContrato, type SaldoSocio, type StockFila } from '../lib/db'
import { fecha, kg, pesos, sumar, tn, toneladas } from '../lib/format'
import { Metric } from '../components/Metric'
import { PageHeading } from '../components/PageHeading'
import { Cargando, Card, Vacio } from '../components/ui'
import { agrupar, TIPOS_OPERACION } from './existencias/stock'
import { textoSaldo } from './socios/saldo'

const anio = new Date().getFullYear()

export function Inicio() {
  const { perfil, empresa, empresas, vias, campanias, cultivos } = useApp()
  const conSocios = empresa ? (empresa.usa_socios ? [empresa] : []) : empresas.filter((e) => e.usa_socios)
  const empArriendo = empresa ? (empresa.usa_arrendamientos ? empresa : null) : empresas.find((e) => e.usa_arrendamientos)

  const { datos } = useDatos(async () => {
    let qs = supabase.from('v_stock').select('*')
    let qm = supabase.from('v_movimientos_stock').select('*').eq('estado', 'vigente').order('created_at', { ascending: false }).limit(6)
    if (empresa) {
      qs = qs.eq('empresa_id', empresa.id)
      qm = qm.eq('empresa_id', empresa.id)
    }
    const [stock, movs, socios, arriendos] = await Promise.all([
      qs,
      qm,
      conSocios.length ? supabase.from('v_saldos_socios').select('*').in('empresa_id', conSocios.map((e) => e.id)).order('nombre') : Promise.resolve({ data: [] }),
      empArriendo ? supabase.rpc('resumen_arrendamientos', { p_empresa: empArriendo.id, p_anio: anio }) : Promise.resolve({ data: [] }),
    ])
    return {
      stock: (stock.data as StockFila[]) ?? [],
      movs: (movs.data as MovimientoStock[]) ?? [],
      socios: (socios.data as SaldoSocio[]) ?? [],
      arriendos: (arriendos.data as ResumenContrato[]) ?? [],
    }
  }, [empresa?.id])

  const saludo = new Date().getHours() < 13 ? 'Buen día' : new Date().getHours() < 20 ? 'Buenas tardes' : 'Buenas noches'
  const nombre = perfil.nombre?.split(' ')[0] ?? ''

  if (!datos) return <Cargando />

  const total = sumar(datos.stock, (f) => f.kg)
  const porEmpresa = agrupar(datos.stock, (f) => f.empresa_id, (f) => f.empresa)
  const saldoSocios = sumar(datos.socios, (s) => s.saldo)
  const saldosPorSocio = [...datos.socios.reduce((m, s) => m.set(s.nombre, (m.get(s.nombre) ?? 0) + Number(s.saldo)), new Map<string, number>())]
  const pendiente = sumar(datos.arriendos, (a) => a.pendiente)
  // La guía de configuración inicial es solo para el estudio: al cliente no se le muestra.
  const sinConfigurar = perfil.rol === 'estudio' && (campanias.length === 0 || cultivos.length === 0)

  return (
    <>
      <PageHeading eyebrow={`RESUMEN · ${empresa ? empresa.nombre.toUpperCase() : 'VISTA CONSOLIDADA'}`} title={`${saludo}${nombre ? `, ${nombre}` : ''}`} sub="Así está la operación al día de hoy." />

      {sinConfigurar && (
        <Card titulo="Primeros pasos" detalle="La aplicación está vacía. Para empezar a cargar datos:" className="mb">
          <ol className="steps">
            <li className={campanias.length ? 'done' : ''}>
              Cargá las campañas en <button className="link" onClick={() => navegar('configuracion/campanias')}>Configuración → Campañas</button>.
            </li>
            <li className={cultivos.length ? 'done' : ''}>
              Cargá los cultivos en <button className="link" onClick={() => navegar('configuracion/cultivos')}>Configuración → Cultivos</button>.
            </li>
            <li>Opcional: renombrá las vías en <button className="link" onClick={() => navegar('configuracion/vias')}>Configuración → Vías</button>.</li>
            <li>Elegí una empresa arriba y cargá sus silos en Existencias → Silos y ubicaciones.</li>
            <li>Cargá campos y lotes (Existencias), socios y entidades (Cuentas corrientes) y, en la Sucesión, arrendatarios y contratos.</li>
          </ol>
        </Card>
      )}

      <section className="metrics">
        <Metric icon={<Warehouse />} label="Stock total (ambas vías)" value={toneladas(total)} detail={empresa ? empresa.nombre : 'Ambas empresas'} tone="green" />
        {vias.map((v, i) => (
          <Metric key={v.id} icon={<Layers />} label={v.nombre} value={toneladas(sumar(datos.stock.filter((f) => f.via_id === v.id), (f) => f.kg))} detail="Stock asignado" tone={i === 0 ? 'amber' : 'blue'} />
        ))}
        {conSocios.length > 0 && <Metric icon={<Scale />} label="Saldo cuentas de socios" value={pesos(saldoSocios)} detail={textoSaldo(saldoSocios)} tone="blue" />}
        {empArriendo && <Metric icon={<Building2 />} label={`Arrendamientos ${anio}`} value={tn(pendiente)} detail="Pendiente de liquidar" tone="purple" />}
      </section>

      <section className="two-col">
        <Card titulo="Stock por empresa y vía" acciones={<button className="text-button" onClick={() => navegar('existencias')}>Ver detalle</button>} className="table-card">
          {porEmpresa.length === 0 ? (
            <Vacio titulo="Sin silos cargados" />
          ) : (
            <div className="table-wrap">
              <table className="compact">
                <thead>
                  <tr>
                    <th>Empresa</th>
                    {vias.map((v) => (
                      <th key={v.id} className="right">
                        {v.nombre}
                      </th>
                    ))}
                    <th className="right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {porEmpresa.map((g) => (
                    <tr key={g.clave}>
                      <td>
                        <b>{g.etiqueta}</b>
                      </td>
                      {vias.map((v) => (
                        <td key={v.id} className="right num">
                          {toneladas(g.porVia[v.id] ?? 0)}
                        </td>
                      ))}
                      <td className="right num">
                        <b>{toneladas(g.total)}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card titulo="Últimos movimientos de stock" className="table-card">
          {datos.movs.length === 0 ? (
            <Vacio titulo="Sin movimientos" />
          ) : (
            datos.movs.map((m) => (
              <div className="activity" key={m.id}>
                <div>
                  <b>
                    {TIPOS_OPERACION[m.tipo]} · {m.silo}
                  </b>
                  <span>
                    {fecha(m.fecha)} · {m.via}
                    {!empresa && ` · ${m.empresa}`}
                  </span>
                </div>
                <strong className={Number(m.cantidad_kg) < 0 ? 'warning' : ''}>{kg(m.cantidad_kg)}</strong>
              </div>
            ))
          )}
        </Card>

        {conSocios.length > 0 && (
          <Card titulo="Saldos de socios" detalle={empresa ? empresa.nombre : 'Ambas empresas'} className="table-card">
            {saldosPorSocio.length === 0 ? (
              <Vacio titulo="Sin socios cargados" />
            ) : (
              saldosPorSocio.map(([nombre, saldo]) => (
                <div className="activity" key={nombre}>
                  <div>
                    <b>{nombre}</b>
                    <span>{textoSaldo(saldo)}</span>
                  </div>
                  <strong className={saldo < 0 ? 'warning' : ''}>{pesos(saldo)}</strong>
                </div>
              ))
            )}
          </Card>
        )}

        {empArriendo && (
          <Card titulo={`Arrendamientos · ejercicio ${anio}`} detalle={empArriendo.nombre} className="table-card">
            {datos.arriendos.length === 0 ? (
              <Vacio titulo="Sin contratos vigentes" />
            ) : (
              <>
                <div className="activity">
                  <div>
                    <b>Devengado a la fecha</b>
                  </div>
                  <strong>{tn(sumar(datos.arriendos, (a) => Number(a.devengado_a_la_fecha) + Number(a.ajustes)))}</strong>
                </div>
                <div className="activity">
                  <div>
                    <b>Liquidado</b>
                    <span>Facturado en el año</span>
                  </div>
                  <strong>{tn(sumar(datos.arriendos, liquidadoT))}</strong>
                </div>
                <div className="activity">
                  <div>
                    <b>Cobrado</b>
                    <span>Neto percibido {pesos(sumar(datos.arriendos, (a) => a.cobrado_neto))}</span>
                  </div>
                  <strong>{tn(sumar(datos.arriendos, (a) => a.cobrado_t))}</strong>
                </div>
                <div className="activity">
                  <div>
                    <b>Liquidado sin cobrar</b>
                    <span>{pesos(sumar(datos.arriendos, (a) => a.sin_cobrar_bruto))} facturados</span>
                  </div>
                  <strong className="warning">{tn(sumar(datos.arriendos, (a) => a.sin_cobrar_t))}</strong>
                </div>
                <div className="activity">
                  <div>
                    <b>Pendiente de liquidar</b>
                    <span>Incluye saldos de ejercicios anteriores</span>
                  </div>
                  <strong className="warning">{tn(pendiente)}</strong>
                </div>
              </>
            )}
          </Card>
        )}
      </section>
    </>
  )
}
