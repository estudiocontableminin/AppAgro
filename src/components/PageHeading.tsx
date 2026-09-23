import type { ReactNode } from 'react'

type Props = { eyebrow: string; title: string; sub: string; children?: ReactNode }

export function PageHeading({ eyebrow, title, sub, children }: Props) {
  return (
    <div className="page-heading">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="sub">{sub}</p>
      </div>
      {children}
    </div>
  )
}
