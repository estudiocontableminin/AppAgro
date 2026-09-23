import { useState } from 'react'
import { FileDown, Plus, Scale, Users } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { mensajeError, supabase } from '../../lib/supabase'
import { navegar, useDatos } from '../../lib/hooks'
import type { SaldoSocio, Socio } from '../../lib/db'
import { fecha, pesos, sumar } from '../../lib/format'
import { exportarCsv } from '../../lib/csv'
import { PageHeading } from '../../components/PageHeading'
import { Metric } from '../../components/Metric'
import { CatalogoCrud } from '../../components/CatalogoCrud'
import { Cargando, Card, ErrorCarga, Tabs, Vacio } from '../../components/ui'
import { CuentaSocio } from './CuentaSocio'
import { MovimientoSocioModal } from './MovimientoSocioModal'

// Saldo = Haber - Debe. Positivo: la sociedad le debe al socio (saldo acreedor del socio).
export const textoSaldo = (saldo: number) => (saldo > 0 ? 'A favor del socio' : saldo < 0 ? 'Deudor (debe a la sociedad)' : 'Saldado')

export function Socios({ seccion, id }: { seccion?: string; id?: string }) {
  const { empresa } = useApp()
  if (!empresa) return null
  if (seccion === 'cuenta' && id) return <CuentaSocio socioId={id} />

  const activa = seccion === 'socios' ? 'socios' : 'saldos'
  return (
    <>
      <PageHeading eyebrow={empresa.nombre.toUpperCase()} title="Cuentas corrientes" sub="Debe, Haber y saldo de cada socio con la sociedad." />
      <Tabs
        items={[
          ['saldos', 'Saldos por socio'],
          ['socios', 'Socios'],
        ]}
        activo={activa}
        onCambiar={(s) => navegar(`socios/${s}`)}
      />
      {activa === 'saldos' ? (
        <Saldos empresaId={empresa.id} />
      ) : (
        <CatalogoCrud<Socio>
          tabla="socios"
          titulo="Socios"
          singular="Socio"
          filtro={{ empresa_id: empresa.id }}
          orden="nombre"
          campos={[
            { nombre: 'nombre', etiqueta: 'Nombre y apellido', requerido: true },
            { nombre: 'cuit', etiqueta: 'CUIT' },
            { nombre: 'email', etiqueta: 'Correo', tipo: 'text' },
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
    </>
  )
}

function Saldos({ empresaId }: { empresaId: string }) {
  const [nuevo, setNuevo] = useState(false)
  const { datos, error, cargando, recargar } = useDatos(async () => {
    const { data, error } = await supabase.from('v_saldos_socios').select('*').eq('empresa_id', empresaId).order('nombre')
    if (error) throw new Error(mensajeError(error))
    return data as SaldoSocio[]
  }, [empresaId])

  if (error) return <ErrorCarga error={error} />
  if (cargando && !datos) return <Cargando />
  const filas = datos ?? []
  const saldoTotal = sumar(filas, (f) => f.saldo)

  const exportar = () =>
    exportarCsv(
      'saldos-socios',
      [
        { titulo: 'Socio', valor: (f: SaldoSocio) => f.nombre },
        { titulo: 'CUIT', valor: (f) => f.cuit },
        { titulo: 'Debe', valor: (f) => Number(f.total_debe) },
        { titulo: 'Haber', valor: (f) => Number(f.total_haber) },
        { titulo: 'Saldo', valor: (f) => Number(f.saldo) },
        { titulo: 'Situación', valor: (f) => textoSaldo(Number(f.saldo)) },
        { titulo: 'Último movimiento', valor: (f) => fecha(f.ultimo_movimiento) },
      ],
      filas,
    )

  return (
    <>
      <section className="metrics compact">
        <Metric icon={<Users />} label="Socios activos" value={String(filas.filter((f) => f.activo).length)} detail="" tone="blue" />
        <Metric icon={<Scale />} label="Saldo total" value={pesos(saldoTotal)} detail={textoSaldo(saldoTotal)} tone="green" />
      </section>
      <Card
        titulo="Estado de cuenta por socio"
        detalle="Saldo = Haber − Debe. Positivo: la sociedad le debe al socio."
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
                  <th className="right">Debe</th>
                  <th className="right">Haber</th>
                  <th className="right">Saldo</th>
                  <th>Último movimiento</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.socio_id} className="clickable" onClick={() => navegar(`socios/cuenta/${f.socio_id}`)}>
                    <td>
                      <b>{f.nombre}</b>
                      {!f.activo && <small className="muted block">Inactivo</small>}
                    </td>
                    <td className="right num">{pesos(f.total_debe)}</td>
                    <td className="right num">{pesos(f.total_haber)}</td>
                    <td className={`right num ${Number(f.saldo) < 0 ? 'warning' : 'positive'}`}>
                      <b>{pesos(f.saldo)}</b>
                      <small className="muted block">{textoSaldo(Number(f.saldo))}</small>
                    </td>
                    <td>{fecha(f.ultimo_movimiento)}</td>
                    <td>
                      <button className="text-button">Ver cuenta</button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td className="right num">{pesos(sumar(filas, (f) => f.total_debe))}</td>
                  <td className="right num">{pesos(sumar(filas, (f) => f.total_haber))}</td>
                  <td className="right num">{pesos(saldoTotal)}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
      {nuevo && <MovimientoSocioModal empresaId={empresaId} onCerrar={() => setNuevo(false)} onGuardado={recargar} />}
    </>
  )
}
