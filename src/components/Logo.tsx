// Isotipo de Torres Pasquini: espiga de trigo sobre surcos. Usa currentColor para adaptarse al fondo.
export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M16 29V9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <ellipse cx="16" cy="6.2" rx="2.1" ry="3.6" fill="currentColor" />
      {[11, 16, 21].map((y) => (
        <g key={y}>
          <ellipse cx="12.6" cy={y - 1.2} rx="1.9" ry="3.4" transform={`rotate(-35 12.6 ${y - 1.2})`} fill="currentColor" />
          <ellipse cx="19.4" cy={y - 1.2} rx="1.9" ry="3.4" transform={`rotate(35 19.4 ${y - 1.2})`} fill="currentColor" />
        </g>
      ))}
      <path d="M5 26.5c3.5-1.6 7-2.3 11-2.3s7.5.7 11 2.3M7.5 30c2.8-1 5.6-1.5 8.5-1.5s5.7.5 8.5 1.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity=".55" />
    </svg>
  )
}

export const NOMBRE_APP = 'Torres Pasquini'
