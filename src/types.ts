export type Empresa = 'sucesion' | 'solnegro' | 'consolidado'
export type Modulo = 'inicio' | 'existencias' | 'socios' | 'arrendamientos' | 'configuracion'

export type Stock = {
  empresa: string
  cultivo: string
  ubicacion: string
  via: string
  toneladas: number
}

export const empresas: Record<Empresa, string> = {
  sucesion: 'Sucesión Indivisa',
  solnegro: 'Sol Negro',
  consolidado: 'Vista consolidada',
}

// Cuentas corrientes solo aplica a Sol Negro y Arrendamientos solo a la Sucesión.
export function moduloDisponible(modulo: Modulo, empresa: Empresa): boolean {
  if (modulo === 'socios') return empresa === 'solnegro'
  if (modulo === 'arrendamientos') return empresa === 'sucesion'
  return true
}
