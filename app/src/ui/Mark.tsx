/** The mark: a receipt corner with a perforation and a punched hole. Drawn geometry, no illustration. */
export function PilahMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="mark">
      <path d="M6 3h16l6 6v20H6z" fill="var(--carbon)" />
      <path d="M22 3v6h6" fill="#fff" opacity=".35" />
      <path d="M6 14h22" stroke="#fff" strokeWidth="1.6" strokeDasharray="2 2.2" />
      <circle cx="17" cy="22" r="2.6" fill="var(--numerator)" />
    </svg>
  )
}
