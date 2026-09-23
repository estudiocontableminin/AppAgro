import { useState } from 'react'
import { Plus } from 'lucide-react'
import { PageHeading } from '../../components/PageHeading'
import { Tabs } from '../../components/ui'
import { navegar } from '../../lib/hooks'
import { useApp } from '../../context/AppContext'
import { StockReporte } from './StockReporte'
import { MovimientosStock } from './MovimientosStock'
import { Silos } from './Silos'
import { OperacionModal } from './OperacionModal'

type Seccion = 'stock' | 'movimientos' | 'silos'

export function Existencias({ seccion }: { seccion?: string }) {
  const { empresa } = useApp()
  const activa: Seccion = seccion === 'movimientos' || seccion === 'silos' ? seccion : 'stock'
  const [nueva, setNueva] = useState(false)
  const [version, setVersion] = useState(0)

  return (
    <>
      <PageHeading
        eyebrow={`EXISTENCIAS · ${empresa ? empresa.nombre.toUpperCase() : 'CONSOLIDADO'}`}
        title="Stock de granos"
        sub="Silos, movimientos y stock discriminado por vía."
      >
        {empresa ? (
          <button className="primary" onClick={() => setNueva(true)}>
            <Plus size={18} />
            Nuevo movimiento
          </button>
        ) : (
          <span className="hint">Elegí una empresa para cargar movimientos o silos.</span>
        )}
      </PageHeading>

      <Tabs
        items={[
          ['stock', 'Stock actual'],
          ['movimientos', 'Movimientos'],
          ['silos', 'Silos y ubicaciones'],
        ]}
        activo={activa}
        onCambiar={(s) => navegar(`existencias/${s}`)}
      />

      {activa === 'stock' && <StockReporte key={version} />}
      {activa === 'movimientos' && <MovimientosStock key={version} />}
      {activa === 'silos' && <Silos />}

      {nueva && empresa && (
        <OperacionModal
          empresa={empresa}
          onCerrar={() => setNueva(false)}
          onGuardado={() => {
            setVersion((v) => v + 1)
          }}
        />
      )}
    </>
  )
}
