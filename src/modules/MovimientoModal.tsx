import type { FormEvent } from 'react'
import { X } from 'lucide-react'

type Props = { onClose: () => void; onSave: (e: FormEvent<HTMLFormElement>) => void }

export function MovimientoModal({ onClose, onSave }: Props) {
  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={onSave}>
        <div className="modal-head">
          <div>
            <h2>Nuevo movimiento</h2>
            <p>Registrar un movimiento de existencias.</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose}>
            <X />
          </button>
        </div>

        <div className="form-grid">
          <label>
            Tipo de movimiento
            <select required>
              <option value="">Seleccionar…</option>
              <option>Ingreso de cosecha</option>
              <option>Venta / salida</option>
              <option>Ajuste</option>
              <option>Reclasificación de vía</option>
            </select>
          </label>
          <label>
            Fecha
            <input type="date" required defaultValue={new Date().toISOString().slice(0, 10)} />
          </label>
          <label>
            Depósito
            <select required>
              <option value="">Seleccionar…</option>
              <option>Silo bolsa 01</option>
              <option>Planta El Ombú</option>
            </select>
          </label>
          <label>
            Vía
            <select required>
              <option value="">Seleccionar…</option>
              <option>Comercial</option>
              <option>Canje</option>
            </select>
          </label>
          <label>
            Cantidad (toneladas)
            <input type="number" min="0" step="0.01" required />
          </label>
          <label>
            Concepto
            <input placeholder="Ej.: Cosecha lote Norte" />
          </label>
        </div>

        <label className="full">
          Observaciones
          <textarea placeholder="Información adicional (opcional)" />
        </label>

        <div className="modal-actions">
          <button type="button" className="outline" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary" type="submit">
            Guardar movimiento
          </button>
        </div>
      </form>
    </div>
  )
}
