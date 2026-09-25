import { useState } from 'react'
import { useApp } from '../../context/AppContext'
import { mensajeError, supabase } from '../../lib/supabase'
import { navegar, useDatos } from '../../lib/hooks'
import type { Auditoria, Campania, Cultivo, ParametroRetencion, Perfil, TipoMovimientoSocio } from '../../lib/db'
import { fecha, fechaHora, pesos, porcentaje } from '../../lib/format'
import { PageHeading } from '../../components/PageHeading'
import { CatalogoCrud } from '../../components/CatalogoCrud'
import { avisar, Cargando, Card, ErrorCarga, Tabs, Vacio } from '../../components/ui'

type Seccion = 'vias' | 'campanias' | 'cultivos' | 'tipos' | 'retenciones' | 'usuarios' | 'auditoria'

export function Configuracion({ seccion }: { seccion?: string }) {
  const { esEstudio, recargarCatalogos } = useApp()
  const items: [Seccion, string][] = [
    ['vias', 'Vías'],
    ['campanias', 'Campañas'],
    ['cultivos', 'Cultivos'],
    ['tipos', 'Conceptos de socios'],
    ['retenciones', 'Retenciones RG 830'],
    ...(esEstudio ? ([['usuarios', 'Usuarios']] as [Seccion, string][]) : []),
    ['auditoria', 'Auditoría'],
  ]
  const activa: Seccion = items.some(([s]) => s === seccion) ? (seccion as Seccion) : 'vias'

  return (
    <>
      <PageHeading eyebrow="ADMINISTRACIÓN" title="Configuración" sub="Catálogos compartidos por ambas empresas, parámetros y usuarios." />
      <Tabs items={items} activo={activa} onCambiar={(s) => navegar(`configuracion/${s}`)} />

      {activa === 'vias' && <Vias />}
      {activa === 'campanias' && (
        <CatalogoCrud<Campania>
          tabla="campanias"
          titulo="Campañas"
          singular="Campaña"
          orden="fecha_desde"
          onCambio={recargarCatalogos}
          campos={[
            { nombre: 'nombre', etiqueta: 'Nombre', requerido: true, ayuda: 'Ej.: 2026/27' },
            { nombre: 'fecha_desde', etiqueta: 'Desde', tipo: 'date', requerido: true },
            { nombre: 'fecha_hasta', etiqueta: 'Hasta', tipo: 'date', requerido: true },
            { nombre: 'activa', etiqueta: 'Activa', tipo: 'checkbox' },
          ]}
          columnas={[
            { titulo: 'Campaña', valor: (c) => <b>{c.nombre}</b>, csv: (c) => c.nombre },
            { titulo: 'Período', valor: (c) => `${fecha(c.fecha_desde)} al ${fecha(c.fecha_hasta)}` },
            { titulo: 'Estado', valor: (c) => (c.activa ? 'Activa' : 'Inactiva') },
          ]}
        />
      )}
      {activa === 'cultivos' && (
        <CatalogoCrud<Cultivo>
          tabla="cultivos"
          titulo="Cultivos"
          singular="Cultivo"
          orden="nombre"
          onCambio={recargarCatalogos}
          campos={[
            { nombre: 'nombre', etiqueta: 'Nombre', requerido: true },
            { nombre: 'activo', etiqueta: 'Activo', tipo: 'checkbox' },
          ]}
          columnas={[
            { titulo: 'Cultivo', valor: (c) => <b>{c.nombre}</b>, csv: (c) => c.nombre },
            { titulo: 'Estado', valor: (c) => (c.activo ? 'Activo' : 'Inactivo') },
          ]}
        />
      )}
      {activa === 'tipos' && (
        <CatalogoCrud<TipoMovimientoSocio>
          tabla="tipos_movimiento_socio"
          titulo="Conceptos de cuenta corriente"
          detalle="Definen en qué columna va cada movimiento. Debe: lo facturado por el socio (aumenta lo que la empresa le debe). Haber: lo cobrado por el socio."
          singular="Concepto"
          orden="orden"
          campos={[
            { nombre: 'nombre', etiqueta: 'Nombre', requerido: true },
            {
              nombre: 'lado',
              etiqueta: 'Columna',
              tipo: 'select',
              requerido: true,
              opciones: [
                { valor: 'debe', texto: 'Debe (facturado)' },
                { valor: 'haber', texto: 'Haber (cobrado)' },
                { valor: 'libre', texto: 'Libre (se elige al cargar)' },
              ],
            },
            {
              nombre: 'signo',
              etiqueta: 'Signo',
              tipo: 'select',
              requerido: true,
              opciones: [
                { valor: '1', texto: 'Suma' },
                { valor: '-1', texto: 'Resta (ej.: nota de crédito)' },
              ],
            },
            { nombre: 'orden', etiqueta: 'Orden', tipo: 'number', min: 0, paso: '1' },
            { nombre: 'activo', etiqueta: 'Activo', tipo: 'checkbox' },
          ]}
          columnas={[
            { titulo: 'Concepto', valor: (t) => <b>{t.nombre}</b>, csv: (t) => t.nombre },
            { titulo: 'Columna', valor: (t) => ({ debe: 'Debe (facturado)', haber: 'Haber (cobrado)', libre: 'Libre' })[t.lado] + (t.signo === -1 ? ' · resta' : '') + (t.es_endoso ? ' · endoso' : '') },
            { titulo: 'Estado', valor: (t) => (t.activo ? 'Activo' : 'Inactivo') },
          ]}
        />
      )}
      {activa === 'retenciones' && (
        <CatalogoCrud<ParametroRetencion>
          tabla="parametros_retencion"
          titulo="Retención de Ganancias RG 830 · arrendamientos rurales"
          detalle={
            esEstudio
              ? 'Cargá la alícuota y el mínimo no sujeto vigentes. Al registrar un cobro se usa el parámetro vigente a su fecha.'
              : 'Solo el estudio contable puede modificar estos parámetros.'
          }
          singular="Parámetro"
          orden="vigencia_desde"
          soloLectura={!esEstudio}
          campos={[
            { nombre: 'vigencia_desde', etiqueta: 'Vigente desde', tipo: 'date', requerido: true },
            { nombre: 'alicuota', etiqueta: 'Alícuota (%)', tipo: 'number', requerido: true, min: 0, paso: '0.001' },
            { nombre: 'minimo_no_sujeto', etiqueta: 'Mínimo no sujeto mensual ($)', tipo: 'number', requerido: true, min: 0, paso: '0.01', ayuda: 'Se computa una vez por mes y por arrendatario; la alícuota se aplica sobre el excedente.' },
            { nombre: 'observaciones', etiqueta: 'Observaciones', tipo: 'textarea' },
          ]}
          columnas={[
            { titulo: 'Vigente desde', valor: (p) => fecha(p.vigencia_desde) },
            { titulo: 'Alícuota', valor: (p) => porcentaje(p.alicuota), csv: (p) => Number(p.alicuota), derecha: true },
            { titulo: 'Mínimo no sujeto', valor: (p) => pesos(p.minimo_no_sujeto), csv: (p) => Number(p.minimo_no_sujeto), derecha: true },
            { titulo: 'Observaciones', valor: (p) => p.observaciones },
          ]}
        />
      )}
      {activa === 'usuarios' && esEstudio && <Usuarios />}
      {activa === 'auditoria' && <AuditoriaLista />}
    </>
  )
}

function Vias() {
  const { vias, recargarCatalogos } = useApp()
  const [nombres, setNombres] = useState<Record<number, string>>(Object.fromEntries(vias.map((v) => [v.id, v.nombre])))

  const guardar = async () => {
    for (const v of vias) {
      const nombre = nombres[v.id]?.trim()
      if (!nombre) return avisar('El nombre de la vía no puede quedar vacío.', 'error')
      if (nombre === v.nombre) continue
      const { error } = await supabase.from('vias').update({ nombre }).eq('id', v.id)
      if (error) return avisar(mensajeError(error), 'error')
    }
    avisar('Nombres de vías actualizados')
    recargarCatalogos()
  }

  return (
    <Card titulo="Vías de comercialización" detalle="Dos canales en los que se discrimina el stock de cada silo, compartidos por ambas empresas. Los reportes muestran cada vía y el consolidado de ambas.">
      <div className="form-grid narrow">
        {vias.map((v) => (
          <label key={v.id} className="stacked">
            Vía {v.id}
            <input value={nombres[v.id] ?? ''} onChange={(e) => setNombres({ ...nombres, [v.id]: e.target.value })} />
          </label>
        ))}
      </div>
      <div className="modal-actions">
        <button className="primary" onClick={guardar}>
          Guardar nombres
        </button>
      </div>
    </Card>
  )
}

function Usuarios() {
  const { perfil } = useApp()
  const { datos, error, cargando, recargar } = useDatos(async () => {
    const { data, error } = await supabase.from('perfiles').select('*').order('created_at')
    if (error) throw new Error(mensajeError(error))
    return data as Perfil[]
  }, [])

  const actualizar = async (u: Perfil, cambios: Partial<Perfil>) => {
    const { error } = await supabase.from('perfiles').update(cambios).eq('id', u.id)
    if (error) return avisar(mensajeError(error), 'error')
    avisar('Usuario actualizado')
    recargar()
  }

  if (error) return <ErrorCarga error={error} />
  if (cargando && !datos) return <Cargando />

  return (
    <Card
      titulo="Usuarios"
      detalle={'Las personas se registran desde "Solicitar acceso" en la pantalla de ingreso. Acá las habilitás y les asignás el rol.'}
      className="table-card"
    >
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Usuario</th>
              <th>Rol</th>
              <th>Acceso</th>
              <th>Registrado</th>
            </tr>
          </thead>
          <tbody>
            {datos?.map((u) => {
              const yo = u.id === perfil.id
              return (
                <tr key={u.id}>
                  <td>
                    <b>{u.nombre || '—'}</b>
                    <small className="muted block">{u.email}</small>
                  </td>
                  <td>
                    <select value={u.rol} disabled={yo} onChange={(e) => actualizar(u, { rol: e.target.value as Perfil['rol'] })} aria-label="Rol">
                      <option value="cliente">Cliente</option>
                      <option value="estudio">Estudio contable</option>
                    </select>
                  </td>
                  <td>
                    {yo ? (
                      <span className="pill commercial">Habilitado (vos)</span>
                    ) : (
                      <button className={u.activo ? 'outline' : 'primary'} onClick={() => actualizar(u, { activo: !u.activo })}>
                        {u.activo ? 'Deshabilitar' : 'Habilitar'}
                      </button>
                    )}
                  </td>
                  <td>{fechaHora(u.created_at)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

const TABLAS: Record<string, string> = {
  operaciones_stock: 'Movimientos de stock',
  movimientos_stock: 'Líneas de stock',
  silos: 'Silos',
  movimientos_socio: 'Cuenta corriente socios',
  socios: 'Socios',
  cobros_arrendamiento: 'Cobros de arrendamiento',
  ajustes_devengamiento: 'Ajustes de devengado',
  contratos_arrendamiento: 'Contratos',
  arrendatarios: 'Arrendatarios',
  campos: 'Campos',
  campanias: 'Campañas',
  cultivos: 'Cultivos',
  vias: 'Vías',
  tipos_movimiento_socio: 'Conceptos de socios',
  parametros_retencion: 'Retenciones RG 830',
  ejercicios: 'Ejercicios',
  perfiles: 'Usuarios',
  empresas: 'Empresas',
}
const ACCIONES: Record<string, string> = { INSERT: 'Alta', UPDATE: 'Modificación', DELETE: 'Baja' }

function AuditoriaLista() {
  const [tabla, setTabla] = useState('')
  const { datos, error, cargando } = useDatos(async () => {
    let q = supabase.from('auditoria').select('*').order('created_at', { ascending: false }).limit(300)
    if (tabla) q = q.eq('tabla', tabla)
    const [a, p] = await Promise.all([q, supabase.from('perfiles').select('id, email, nombre')])
    if (a.error) throw new Error(mensajeError(a.error))
    return { registros: a.data as Auditoria[], perfiles: (p.data as Pick<Perfil, 'id' | 'email' | 'nombre'>[]) ?? [] }
  }, [tabla])

  const usuario = (id: string | null) => {
    const p = datos?.perfiles.find((x) => x.id === id)
    return p ? p.nombre || p.email : 'Sistema'
  }
  const cambios = (a: Auditoria) => {
    if (a.accion === 'UPDATE' && a.antes && a.despues) {
      const campos = Object.keys(a.despues).filter((k) => JSON.stringify(a.antes![k]) !== JSON.stringify(a.despues![k]))
      if (a.despues.estado === 'anulado' && a.antes.estado !== 'anulado') return `Anulación: ${String(a.despues.motivo_anulacion ?? '')}`
      return campos.map((k) => `${k}: ${String(a.antes![k] ?? '—')} → ${String(a.despues![k] ?? '—')}`).join(' · ')
    }
    return ''
  }

  return (
    <>
      <div className="filters">
        <select value={tabla} onChange={(e) => setTabla(e.target.value)} aria-label="Sección">
          <option value="">Todas las secciones</option>
          {Object.entries(TABLAS).map(([id, t]) => (
            <option key={id} value={id}>
              {t}
            </option>
          ))}
        </select>
      </div>
      <Card titulo="Registro de auditoría" detalle="Últimos 300 cambios: quién hizo qué y cuándo." className="table-card">
        {error && <ErrorCarga error={error} />}
        {cargando && !datos && <Cargando />}
        {datos && datos.registros.length === 0 && <Vacio titulo="Sin registros" />}
        {datos && datos.registros.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha y hora</th>
                  <th>Usuario</th>
                  <th>Sección</th>
                  <th>Acción</th>
                  <th>Cambios</th>
                </tr>
              </thead>
              <tbody>
                {datos.registros.map((a) => (
                  <tr key={a.id}>
                    <td className="nowrap">{fechaHora(a.created_at)}</td>
                    <td>{usuario(a.usuario_id)}</td>
                    <td>{TABLAS[a.tabla] ?? a.tabla}</td>
                    <td>{ACCIONES[a.accion] ?? a.accion}</td>
                    <td className="audit-detail">{cambios(a)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}
