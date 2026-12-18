// Tipos de las tablas y vistas de Supabase que usa la interfaz.
// Referencia completa: supabase/migrations/.

export type Estado = 'vigente' | 'anulado'

export type Perfil = { id: string; email: string; nombre: string | null; rol: 'estudio' | 'cliente'; activo: boolean; created_at: string }
export type Empresa = { id: string; codigo: string; nombre: string; usa_socios: boolean; usa_arrendamientos: boolean }
export type Via = { id: number; nombre: string }
export type Campania = { id: string; nombre: string; fecha_desde: string; fecha_hasta: string; activa: boolean }
export type Cultivo = { id: string; nombre: string; activo: boolean }

export type TipoSilo = 'silo_bolsa' | 'silo_planta' | 'planta_terceros' | 'otro'
export type Silo = {
  id: string
  empresa_id: string
  nombre: string
  tipo: TipoSilo
  cultivo_id: string
  campania_id: string
  ubicacion: string | null
  observaciones: string | null
  activo: boolean
}

export type StockFila = {
  silo_id: string
  empresa_id: string
  empresa: string
  silo: string
  tipo: TipoSilo
  ubicacion: string | null
  activo: boolean
  cultivo_id: string
  cultivo: string
  campania_id: string
  campania: string
  via_id: number
  via: string
  kg: number
}

export type TipoOperacion = 'ingreso' | 'salida' | 'reclasificacion' | 'transferencia' | 'ajuste'
export type MotivoOperacion = 'cosecha' | 'compra' | 'venta' | 'consumo' | 'reclasificacion' | 'transferencia' | 'ajuste' | 'otro'

export type MovimientoStock = {
  id: string
  operacion_id: string
  empresa_id: string
  empresa: string
  fecha: string
  tipo: TipoOperacion
  motivo: MotivoOperacion
  concepto: string | null
  comprobante: string | null
  observaciones: string | null
  estado: Estado
  motivo_anulacion: string | null
  lote_id: string | null
  lote: string | null
  contraparte: string | null
  transportista: string | null
  localidad: string | null
  silo_id: string
  silo: string
  cultivo: string
  campania: string
  via_id: number
  via: string
  cantidad_kg: number
  created_at: string
  creado_por: string | null
  anulado_at: string | null
  anulado_por: string | null
}

// Cuentas corrientes (formato de la planilla del cliente):
// Debe = facturado por el socio · Haber = cobrado por el socio · Saldo = Debe − Haber (la empresa le debe al socio).
export type Socio = { id: string; nombre: string; cuit: string | null; email: string | null; telefono: string | null; activo: boolean }
export type Entidad = { id: string; nombre: string; tipo: 'empresa' | 'tercero'; empresa_id: string | null; cuit: string | null; activo: boolean }
export type TipoMovimientoSocio = { id: string; nombre: string; lado: 'debe' | 'haber' | 'libre'; signo: 1 | -1; es_endoso: boolean; orden: number; activo: boolean }
export type FormaPago = 'transferencia' | 'cheque' | 'efectivo' | 'endoso' | 'otro'
export type SaldoSocio = {
  empresa_id: string
  socio_id: string
  nombre: string
  activo: boolean
  entidad_id: string | null
  entidad: string | null
  total_debe: number
  total_haber: number
  saldo: number
  ultimo_movimiento: string | null
}
export type MovimientoSocio = {
  id: string
  empresa_id: string
  socio_id: string
  socio: string
  entidad_id: string
  entidad: string
  fecha: string
  tipo_id: string
  tipo: string
  concepto: string | null
  comprobante: string | null
  forma_pago: FormaPago | null
  debe: number
  haber: number
  grupo_id: string | null
  pagado_por_empresa_id: string | null
  pagado_por: string | null
  observaciones: string | null
  estado: Estado
  motivo_anulacion: string | null
  saldo: number | null
  created_at: string
  creado_por: string | null
  anulado_por: string | null
}

export type Campo = { id: string; empresa_id: string; nombre: string; ubicacion: string | null; superficie_ha: number | null; activo: boolean }
export type Lote = { id: string; campo_id: string; nombre: string; superficie_ha: number | null; activo: boolean }
export type Siembra = { id: string; campania_id: string; lote_id: string; cultivo_id: string; superficie_ha: number; fecha_siembra: string | null; observaciones: string | null }
export type Produccion = {
  siembra_id: string
  campania_id: string
  campania: string
  empresa_id: string
  empresa: string
  campo_id: string
  campo: string
  lote_id: string
  lote: string
  cultivo_id: string
  cultivo: string
  superficie_ha: number
  kg: number
  kg_via1: number
  kg_via2: number
  rinde_qq_ha: number | null
}

// Arrendamientos en toneladas (como la planilla de Gatto). 1 t = 10 qq.
export type Arrendatario = { id: string; empresa_id: string; razon_social: string; cuit: string | null; contacto: string | null; activo: boolean }
export type Contrato = {
  id: string
  empresa_id: string
  arrendatario_id: string
  campo_id: string
  lote: string | null
  superficie_ha: number | null
  qq_por_ha: number | null
  toneladas_anuales: number
  unidad: Unidad
  servicio_riego: boolean
  cultivo_id: string | null
  fecha_inicio: string
  fecha_fin: string
  condiciones: string | null
  activo: boolean
}
// Unidad en que se pactó el contrato; internamente todo se guarda en toneladas.
export type Unidad = 't' | 'qq'
export type ConceptoCobro = 'arrendamiento' | 'riego' | 'otro'
export type Cobro = {
  id: string
  contrato_id: string
  periodo_desde: string
  concepto: ConceptoCobro
  fecha: string
  fecha_cobro: string | null
  via_id: number
  toneladas: number
  precio_tn: number
  importe_bruto: number
  alicuota_retencion: number
  retencion_ganancias: number
  importe_neto: number
  importe_recibido: number | null
  comprobante: string | null
  observaciones: string | null
  estado: Estado
  motivo_anulacion: string | null
}
export type MotivoAjuste = 'mala_campania' | 'adicional' | 'otro'
export type Ajuste = {
  id: string
  contrato_id: string
  fecha: string
  toneladas: number
  concepto: string
  periodo_desde: string | null
  motivo: MotivoAjuste
  estado: Estado
  motivo_anulacion: string | null
}
export type PeriodoContrato = {
  contrato_id: string
  empresa_id: string
  desde: string
  hasta: string
  periodo: string
  pactado_t: number
  ajustes_t: number
  a_cobrar_t: number
  liquidado_via1_t: number
  liquidado_via2_t: number
  liquidado_t: number
  cobrado_via1_t: number
  cobrado_via2_t: number
  cobrado_t: number
  sin_cobrar_t: number
  facturado: number
  retenciones: number
  neto: number
  neto_cobrado: number
  recibido: number
  facturado_sin_cobrar: number
  riego_facturado: number
  riego_neto: number
}

export type TipoMovimientoEmpresa = 'pago_por_cuenta' | 'prestamo' | 'venta_grano' | 'servicio' | 'devolucion' | 'otro'
export type MovimientoEmpresa = {
  id: string
  fecha: string
  acreedora_id: string
  deudora_id: string
  acreedora: string
  deudora: string
  importe: number
  tipo: TipoMovimientoEmpresa
  concepto: string | null
  comprobante: string | null
  observaciones: string | null
  movimiento_socio_id: string | null
  estado: Estado
  motivo_anulacion: string | null
  created_at: string
  creado_por_email: string | null
}
export type ParametroRetencion = { id: string; vigencia_desde: string; alicuota: number; minimo_no_sujeto: number; observaciones: string | null }
export type Ejercicio = { id: string; empresa_id: string; anio: number; estado: 'abierto' | 'cerrado'; updated_at: string }

// Liquidado = facturado, por fecha de emisión: descuenta del pendiente. Cobrado = solo con fecha de cobro.
export type ResumenContrato = {
  contrato_id: string
  arrendatario: string
  campo: string
  lote: string | null
  cultivo: string | null
  toneladas_anuales: number
  fecha_inicio: string
  fecha_fin: string
  activo: boolean
  saldo_anterior: number
  devengado_ejercicio: number
  devengado_a_la_fecha: number
  ajustes: number
  liquidado_t: number
  liquidado_bruto: number
  cobrado_t: number
  cobrado_bruto: number
  retenciones: number
  cobrado_neto: number
  sin_cobrar_t: number
  sin_cobrar_bruto: number
  pendiente: number
}

export type ResumenAnual = {
  empresa_id: string
  anio: number
  devengado: number
  ajustes: number
  liquidado_t: number
  liquidado_bruto: number
  cobrado_t: number
  cobrado_bruto: number
  retenciones: number
  cobrado_neto: number
}

// Mientras la base no tenga la migración 20261217000000 no existe liquidado_t, y cobrado_t es lo liquidado.
export const liquidadoT = (f: { liquidado_t?: number; cobrado_t: number }) => Number(f.liquidado_t ?? f.cobrado_t)

export type Auditoria = {
  id: number
  usuario_id: string | null
  tabla: string
  registro_id: string
  accion: string
  antes: Record<string, unknown> | null
  despues: Record<string, unknown> | null
  created_at: string
}
