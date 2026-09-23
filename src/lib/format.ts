export const toneladas = (n: number) => `${n.toLocaleString('es-AR')} t`

export const sumarVia = (rows: { via: string; toneladas: number }[], via: string) =>
  rows.filter((r) => r.via === via).reduce((n, r) => n + r.toneladas, 0)
