import { useState } from 'react'
import { FileDown, Plus, Scale, Users } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { mensajeError, supabase } from '../../lib/supabase'
import { navegar, useDatos } from '../../lib/hooks'
import type { Entidad, SaldoSocio, Socio } from '../../lib/db'
import { fecha, pesos, sumar } from '../../lib/format'
import { exportarCsv } from '../../lib/csv'
import { PageHeading } from '../../components/PageHeading'
import { Metric } from '../../components/Metric'
import { CatalogoCrud } from '../../components/CatalogoCrud'
import { Cargando, Card, ErrorCarga, Tabs, Vacio } from '../../components/ui'
import { CuentaSocio } from './CuentaSocio'
import { MovimientoSocioModal } from './MovimientoSocioModal'
import { textoSaldo } from './saldo'

type Seccion = 'saldos' | 'socios' | 'entidades'

export function Socios({ seccion, id }: { seccion?: string; id?: string }) {
  const { empresa } = useApp()
  if (seccion === 'cuenta' && id) return <CuentaSocio socioId={id} />

  const activa: Seccion = seccion === 'socios' || seccion === 'entidades' ? seccion : 'saldos'
  return (
    <>
      <PageHeading
        eyebrow={empresa ? empresa.nombre.toUpperCase() : 'VISTA CONSOLIDADA'}
        title="Cuentas corrientes"
        sub="Debe = facturado por el socio · Haber = cobrado por el socio · Saldo = lo que la empresa le debe al socio."
      />
      <Tabs
        items={[
          ['saldos', 'Saldos por socio'],
          ['socios', 'Socios'],
          ['entidades', 'Entidades'],
        ]}
        activo={activa}
        onCambiar={(s) => navegar(`socios/${s}`)}
      />
      {activa === 'saldos' && <Saldos />}
      {activa === 'socios' && (
        <CatalogoCrud<Socio>
          tabla="socios"
          titulo="Socios"
          detalle="Personas con cuenta corriente. Son las mismas para ambas empresas; cada empresa lleva su propia cuenta con cada socio."
          singular="Socio"
          orden="nombre"
          campos={[
            { nombre: 'nombre', etiqueta: 'Nombre y apellido', requerido: true },
            { nombre: 'cuit', etiqueta: 'CUIT' },
            { nombre: 'email', etiqueta: 'Correo' },
            { nombre: 'telefono', etiqueta: 'Teléfono' },
            { nombre: 'activo', etiqueta: 'Activo', tipo: 'checkbox' },
          ]}
          columnas={[
            { titulo: 'Socio', valor: (s) => <b>{s.nombre}</b>, csv: (s) => s.nombre },
            { titulo: 'CUIT', valor: (s) => s.cuit },
            { titulo: 'Correo', valor: (s) => s.email },
            { titulo: 'Teléfono', valor: (s) => s.telefono },
            { titulo: 'Estado', valor: (s) => (s.activo ? 'Activo' : 'Inactivo') },
          ]}
        />
      )}
      {activa === 'entidades' && (
        <CatalogoCrud<Entidad>
          tabla="entidades"
          titulo="Entidades"
          detalle={'La columna "Empresa" de la planilla: a quién factura o de quién cobra el socio (las empresas del grupo o terceros como Agroempresa).'}
          singular="Entidad"
          orden="nombre"
          campos={[
            { nombre: 'nombre', etiqueta: 'Nombre / razón social', requerido: true },
            {
              nombre: 'tipo',
              etiqueta: 'Tipo',
              tipo: 'select',
              requerido: true,
              opciones: [
                { valor: 'tercero', texto: 'Tercero' },
                { valor: 'empresa', texto: 'Empresa del grupo' },
              ],
            },
            { nombre: 'cuit', etiqueta: 'CUIT' },
            { nombre: 'activo', etiqueta: 'Activa', tipo: 'checkbox' },
          ]}
          columnas={[
            { titulo: 'Entidad', valor: (e) => <b>{e.nombre}</b>, csv: (e) => e.nombre },
            { titulo: 'Tipo', valor: (e) => (e.tipo === 'empresa' ? 'Empresa del grupo' : 'Tercero') },
            { titulo: 'CUIT', valor: (e) => e.cuit },
            { titulo: 'Estado', valor: (e) => (e.activo ? 'Activa' : 'Inactiva') },
          ]}
        />
      )}
    </>
  )
}

type FilaSocio = { socio_id: string; nombre: string; activo: boolean; debe: number; haber: number; saldo: number; ultimo: string | null; detalle: SaldoSocio[] }

function Saldos() {
  const { empresa, empresas } = useApp()
  const [nuevo, setNuevo] = useState(false)
  const { datos, error, cargando, recargar } = useDatos(async () => {
    let q = supabase.from('v_saldos_socios').select('*').order('nombre')
    if (empresa) q = q.eq('empresa_id', empresa.id)
    const { data, error } = await q
    if (error) throw new Error(mensajeError(error))
    return data as SaldoSocio[]
  }, [empresa?.id])

  if (error) return <ErrorCarga error={error} />
  if (cargando && !datos) return <Cargando />

  // Agrupa por socio; el detalle queda por empresa y entidad (la tabla dinámica de la planilla).
  const porSocio = new Map<string, FilaSocio>()
  for (const f of datos ?? []) {
    const fila = porSocio.get(f.socio_id) ?? { socio_id: f.socio_id, nombre: f.nombre, activo: f.activo, debe: 0, haber: 0, saldo: 0, ultimo: null, detalle: [] }
    fila.debe += Number(f.total_debe)
    fila.haber += Number(f.total_haber)
    fila.saldo += Number(f.saldo)
    if (f.ultimo_movimiento && (!fila.ultimo || f.ultimo_movimiento > fila.ultimo)) fila.ultimo = f.ultimo_movimiento
    if (f.entidad_id) fila.detalle.push(f)
    porSocio.set(f.socio_id, fila)
  }
  const filas = [...porSocio.values()]
  const saldoTotal = sumar(filas, (f) => f.saldo)
  const nombreEmpresa = (id: string) => empresas.find((e) => e.id === id)?.nombre ?? ''

  const exportar = () =>
    exportarCsv(
      'saldos-socios',
      [
        { titulo: 'Socio', valor: (f: SaldoSocio) => f.nombre },
        { titulo: 'Empresa', valor: (f) => nombreEmpresa(f.empresa_id) },
        { titulo: 'Entidad', valor: (f) => f.entidad },
        { titulo: 'Debe (facturado)', valor: (f) => Number(f.total_debe) },
        { titulo: 'Haber (cobrado)', valor: (f) => Number(f.total_haber) },
        { titulo: 'Saldo', valor: (f) => Number(f.saldo) },
        { titulo: 'Último movimiento', valor: (f) => fecha(f.ultimo_movimiento) },
      ],
      (datos ?? []).filter((f) => f.entidad_id),
    )

  return (
    <>
      <section className="metrics compact">
        <Metric icon={<Users />} label="Socios activos" value={String(filas.filter((f) => f.activo).length)} detail="" tone="blue" />
        <Metric icon={<Scale />} label="Saldo total" value={pesos(saldoTotal)} detail={textoSaldo(saldoTotal)} tone="green" />
      </section>
      <Card
        titulo="Estado de cuenta por socio"
        detalle={empresa ? `Cuentas con ${empresa.nombre}, abiertas por entidad.` : 'Ambas empresas, abiertas por empresa y entidad.'}
        className="table-card"
        acciones={
          <>
            <button className="outline" onClick={exportar} disabled={!filas.length}>
              <FileDown size={16} />
              Exportar
            </button>
            <button className="primary" onClick={() => setNuevo(true)} disabled={!filas.length}>
              <Plus size={17} />
              Nuevo movimiento
            </button>
          </>
        }
      >
        {filas.length === 0 ? (
          <Vacio titulo="Todavía no hay socios cargados">Cargalos en la pestaña "Socios".</Vacio>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Socio</th>
                  <th className="right">Debe (facturado)</th>
                  <th className="right">Haber (cobrado)</th>
                  <th className="right">Saldo</th>
                  <th>Último mov.</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.socio_id} className="clickable" onClick={() => navegar(`socios/cuenta/${f.socio_id}`)}>
                    <td>
                      <b>{f.nombre}</b>
                      {!f.activo && <small className="muted block">Inactivo</small>}
                      {f.detalle.map((d) => (
                        <small className="muted block" key={`${d.empresa_id}${d.entidad_id}`}>
                          {!empresa && `${nombreEmpresa(d.empresa_id)} · `}
                          {d.entidad}: {pesos(d.saldo)}
                        </small>
                      ))}
                    </td>
                    <td className="right num">{pesos(f.debe)}</td>
                    <td className="right num">{pesos(f.haber)}</td>
                    <td className={`right num ${f.saldo < 0 ? 'warning' : 'positive'}`}>
                      <b>{pesos(f.saldo)}</b>
                      <small className="muted block">{textoSaldo(f.saldo)}</small>
                    </td>
                    <td>{fecha(f.ultimo)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td className="right num">{pesos(sumar(filas, (f) => f.debe))}</td>
                  <td className="right num">{pesos(sumar(filas, (f) => f.haber))}</td>
                  <td className="right num">{pesos(saldoTotal)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
      {nuevo && <MovimientoSocioModal onCerrar={() => setNuevo(false)} onGuardado={recargar} />}
    </>
  )
}
