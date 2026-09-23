import { useCallback, useEffect, useState } from 'react'

// Carga datos asincrónicos y expone `recargar` para refrescar tras guardar.
export function useDatos<T>(cargar: () => PromiseLike<T>, deps: unknown[]) {
  const [datos, setDatos] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cargando, setCargando] = useState(true)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let vigente = true
    setCargando(true)
    Promise.resolve(cargar()).then(
      (d) => {
        if (!vigente) return
        setDatos(d)
        setError(null)
        setCargando(false)
      },
      (e: unknown) => {
        if (!vigente) return
        setError(e instanceof Error ? e.message : String(e))
        setCargando(false)
      },
    )
    return () => {
      vigente = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version])

  const recargar = useCallback(() => setVersion((v) => v + 1), [])
  return { datos, error, cargando, recargar }
}

// Ruta simple basada en el hash (#/modulo/seccion/id) para que recargar y "atrás" funcionen.
export function useRuta() {
  const leer = () => window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  const [ruta, setRuta] = useState(leer)
  useEffect(() => {
    const alCambiar = () => setRuta(leer())
    window.addEventListener('hashchange', alCambiar)
    return () => window.removeEventListener('hashchange', alCambiar)
  }, [])
  return ruta
}

export const navegar = (ruta: string) => {
  window.location.hash = `/${ruta}`
}
