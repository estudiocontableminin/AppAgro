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

export type Socio = { id: string; empresa_id: string; nombre: string; cuit: string | null; email: string | null; telefono: string | null; activo: boolean }
export type TipoMovimientoSocio = { id: string; nombre: string; lado: 'debe' | 'haber' | 'libre'; orden: number; activo: boolean }
export type SaldoSocio = {
  socio_id: string
  empresa_id: string
  nombre: string
  cuit: string | null
  activo: boolean
  total_debe: number
  total_haber: number
  saldo: number
  ultimo_movimiento: string | null
}
export type MovimientoSocio = {
  id: string
  socio_id: string
  socio: string
  fecha: string
  tipo_id: string
  tipo: string
  concepto: string | null
  comprobante: string | null
  debe: number
  haber: number
  observaciones: string | null
  estado: Estado
  motivo_anulacion: string | null
  saldo: number | null
  created_at: string
  creado_por: string | null
  anulado_por: string | null
}

export type Campo = { id: string; empresa_id: string; nombre: string; ubicacion: string | null; superficie_ha: number | null; activo: boolean }
export type Arrendatario = { id: string; empresa_id: string; razon_social: string; cuit: string | null; contacto: string | null; activo: boolean }
export type Contrato = {
  id: string
  empresa_id: string
  arrendatario_id: string
  campo_id: string
  lote: string | null
  superficie_ha: number | null
  cultivo_id: string | null
  quintales_anuales: number
  fecha_inicio: string
  fecha_fin: string
  condiciones: string | null
  activo: boolean
}
export type Cobro = {
  id: string
  contrato_id: string
  fecha: string
  quintales: number
  precio_qq: number
  importe_bruto: number
  alicuota_retencion: number
  retencion_ganancias: number
  importe_neto: number
  comprobante: string | null
  observaciones: string | null
  estado: Estado
  motivo_anulacion: string | null
}
export type Ajuste = { id: string; contrato_id: string; fecha: string; quintales: number; concepto: string; estado: Estado; motivo_anulacion: string | null }
export type ParametroRetencion = { id: string; vigencia_desde: string; alicuota: number; minimo_no_sujeto: number; observaciones: string | null }
export type Ejercicio = { id: string; empresa_id: string; anio: number; estado: 'abierto' | 'cerrado'; updated_at: string }

export type ResumenContrato = {
  contrato_id: string
  arrendatario: string
  campo: string
  lote: string | null
  cultivo: string | null
  quintales_anuales: number
  fecha_inicio: string
  fecha_fin: string
  activo: boolean
  saldo_anterior: number
  devengado_ejercicio: number
  devengado_a_la_fecha: number
  ajustes: number
  cobrado_qq: number
  cobrado_bruto: number
  retenciones: number
  cobrado_neto: number
  pendiente: number
}

export type ResumenAnual = {
  empresa_id: string
  anio: number
  devengado: number
  ajustes: number
  cobrado_qq: number
  cobrado_bruto: number
  retenciones: number
  cobrado_neto: number
}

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
