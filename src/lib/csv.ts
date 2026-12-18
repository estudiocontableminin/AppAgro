// Exporta un listado a CSV listo para abrir en Excel con configuración regional argentina
// (separador ";", coma decimal y BOM para que respete los acentos).

export type Columna<T> = { titulo: string; valor: (fila: T) => string | number | null | undefined }

function celda(v: string | number | null | undefined) {
  if (v === null || v === undefined) return ''
  const texto = typeof v === 'number' ? String(v).replace('.', ',') : v
  return /[;"\n\r]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto
}

export function exportarCsv<T>(nombreArchivo: string, columnas: Columna<T>[], filas: T[]) {
  const lineas = [columnas.map((c) => celda(c.titulo)).join(';'), ...filas.map((f) => columnas.map((c) => celda(c.valor(f))).join(';'))]
  const blob = new Blob(['﻿' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const enlace = document.createElement('a')
  enlace.href = URL.createObjectURL(blob)
  enlace.download = `${nombreArchivo}.csv`
  enlace.click()
  URL.revokeObjectURL(enlace.href)
}
