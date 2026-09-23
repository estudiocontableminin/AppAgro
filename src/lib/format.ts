const num = (decimales: number) =>
  new Intl.NumberFormat('es-AR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales })

const n0 = num(0)
const n2 = num(2)
const n3 = num(3)

// Numeric de Postgres puede llegar como string: normalizamos siempre.
export const aNumero = (v: unknown) => Number(v ?? 0) || 0

export const kg = (v: unknown) => `${n0.format(aNumero(v))} kg`
export const toneladas = (v: unknown) => `${n3.format(aNumero(v) / 1000)} t`
export const quintales = (v: unknown) => `${n2.format(aNumero(v))} qq`
// Cantidades ya expresadas en toneladas (arrendamientos). 1 t = 10 qq.
export const tn = (v: unknown) => `${n3.format(aNumero(v))} t`
export const tnYqq = (v: unknown) => `${n3.format(aNumero(v))} t · ${n0.format(aNumero(v) * 10)} qq`
// Muestra toneladas en la unidad del contrato (qq o t).
export const enUnidad = (t: unknown, unidad: 't' | 'qq') => (unidad === 'qq' ? `${n2.format(aNumero(t) * 10)} qq` : `${n3.format(aNumero(t))} t`)
export const mesAnio = (v: string) => `${MESES[Number(v.slice(5, 7)) - 1]?.slice(0, 3)} ${v.slice(0, 4)}`
export const pesos = (v: unknown) => `$ ${n2.format(aNumero(v))}`
export const numero = (v: unknown, decimales = 2) => num(decimales).format(aNumero(v))
export const porcentaje = (v: unknown) => `${n2.format(aNumero(v))} %`

export function fecha(v: string | null | undefined) {
  if (!v) return ''
  const [a, m, d] = v.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

export function fechaHora(v: string | null | undefined) {
  if (!v) return ''
  return new Date(v).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })
}

export const hoy = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

export const sumar = <T>(filas: T[], campo: (f: T) => unknown) => filas.reduce((total, f) => total + aNumero(campo(f)), 0)
