import type { ReactNode } from 'react'

type MetricProps = { icon: ReactNode; label: string; value: string; detail: string; tone: string }

export function Metric({ icon, label, value, detail, tone }: MetricProps) {
  return (
    <div className="metric">
      <div className={`metric-icon ${tone}`}>{icon}</div>
      <div>
        <p>{label}</p>
        <h2>{value}</h2>
        <small>{detail}</small>
      </div>
    </div>
  )
}

type ActivityProps = { icon: ReactNode; title: string; desc: string; value: string }

export function Activity({ icon, title, desc, value }: ActivityProps) {
  return (
    <div className="activity">
      <div className="activity-icon">{icon}</div>
      <div>
        <b>{title}</b>
        <span>{desc}</span>
      </div>
      <strong>{value}</strong>
    </div>
  )
}
