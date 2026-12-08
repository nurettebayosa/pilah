import { useMemo } from 'react'
import { encode } from 'uqr'

/** QR code as one SVG path in the ink colour. Low error correction keeps big receipts scannable from a screen. */
export function Qr({ text, label, size = 168 }: { text: string; label: string; size?: number }) {
  const { d, n } = useMemo(() => {
    const q = encode(text, { ecc: 'L', boostEcc: true, border: 2 })
    let path = ''
    q.data.forEach((row, y) => row.forEach((dark, x) => { if (dark) path += `M${x} ${y}h1v1h-1z` }))
    return { d: path, n: q.data.length }
  }, [text])
  return (
    <svg className="qr" viewBox={`0 0 ${n} ${n}`} width={size} height={size} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="currentColor" />
    </svg>
  )
}
