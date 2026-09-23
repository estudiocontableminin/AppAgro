import type { Stock } from '../types'

// Datos de demostración hasta conectar cada módulo con Supabase.
export const stockDemo: Stock[] = [
  { empresa: 'Sucesión Indivisa', cultivo: 'Soja', ubicacion: 'Silo bolsa 01', via: 'Comercial', toneladas: 184.5 },
  { empresa: 'Sucesión Indivisa', cultivo: 'Soja', ubicacion: 'Silo bolsa 01', via: 'Canje', toneladas: 62 },
  { empresa: 'Sucesión Indivisa', cultivo: 'Maíz', ubicacion: 'Planta El Ombú', via: 'Comercial', toneladas: 320.8 },
  { empresa: 'Sol Negro', cultivo: 'Soja', ubicacion: 'Acopio La Unión', via: 'Comercial', toneladas: 241.2 },
  { empresa: 'Sol Negro', cultivo: 'Trigo', ubicacion: 'Silo planta 02', via: 'Canje', toneladas: 98.4 },
]

export const sociosDemo = [
  { nombre: 'Ana Villar', saldo: '$ 4.250.000', ultimoConcepto: 'Factura de servicios' },
  { nombre: 'Martín Villar', saldo: '$ 3.180.000', ultimoConcepto: 'Aporte de capital' },
  { nombre: 'Lucía Villar', saldo: '$ 2.950.000', ultimoConcepto: 'Préstamo a la sociedad' },
  { nombre: 'Elena Pérez', saldo: '$ 2.100.000', ultimoConcepto: 'Cobro pendiente' },
]

export const contratosDemo = [
  { arrendatario: 'Agropecuaria del Sur SA', campo: 'La Esperanza · Lote 2', pactado: '1.200 qq', devengado: '1.200 qq', pendiente: '720 qq' },
  { arrendatario: 'Establecimiento Las Palmas', campo: 'El Ombú · Lote Norte', pactado: '800 qq', devengado: '800 qq', pendiente: '350 qq' },
  { arrendatario: 'Juan Fernández', campo: 'La Esperanza · Lote 4', pactado: '400 qq', devengado: '400 qq', pendiente: '170 qq' },
]
