import type { Campania, Cultivo, Silo, StockFila } from '../../lib/db'
import { aNumero } from '../../lib/format'

export const TIPOS_SILO: Record<string, string> = {
  silo_bolsa: 'Silo bolsa',
  silo_planta: 'Silo de planta',
  planta_terceros: 'Acopio en planta de terceros',
  otro: 'Otro',
}

export const TIPOS_OPERACION: Record<string, string> = {
  ingreso: 'Ingreso',
  salida: 'Salida',
  reclasificacion: 'Reclasificación de vía',
  transferencia: 'Transferencia entre silos',
  ajuste: 'Ajuste',
}

export const MOTIVOS: Record<string, string> = {
  cosecha: 'Cosecha',
  compra: 'Compra',
  venta: 'Venta',
  consumo: 'Consumo',
  reclasificacion: 'Reclasificación',
  transferencia: 'Transferencia',
  ajuste: 'Ajuste',
  otro: 'Otro',
}

// El mismo nombre de silo se repite por cultivo y campaña, como en la planilla: se muestra completo.
export const etiquetaSilo = (s: Silo, cultivos: Cultivo[], campanias: Campania[]) =>
  [s.nombre, cultivos.find((c) => c.id === s.cultivo_id)?.nombre, campanias.find((c) => c.id === s.campania_id)?.nombre].filter(Boolean).join(' · ')

export type Grupo = { clave: string; etiqueta: string; extra: string[]; porVia: Record<number, number>; total: number }

// Agrupa las filas de stock (una por silo y vía) según la clave indicada, con subtotales por vía.
export function agrupar(filas: StockFila[], clave: (f: StockFila) => string, etiqueta: (f: StockFila) => string, extra: (f: StockFila) => string[] = () => []): Grupo[] {
  const grupos = new Map<string, Grupo>()
  for (const f of filas) {
    const k = clave(f)
    let g = grupos.get(k)
    if (!g) {
      g = { clave: k, etiqueta: etiqueta(f), extra: extra(f), porVia: {}, total: 0 }
      grupos.set(k, g)
    }
    g.porVia[f.via_id] = (g.porVia[f.via_id] ?? 0) + aNumero(f.kg)
    g.total += aNumero(f.kg)
  }
  return [...grupos.values()].sort((a, b) => a.etiqueta.localeCompare(b.etiqueta))
}
