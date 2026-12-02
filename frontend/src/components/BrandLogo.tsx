import { useState } from 'react'

type BrandLogoProps = {
  size?: 'sm' | 'md' | 'lg'
  subtitle?: string
  showSubtitle?: boolean
}

const SIZE_MAP = {
  sm: 34,
  md: 42,
  lg: 52,
}

/**
 * Displays the official SWACH Navsari logo asset (`/swach-logo.webp` or `/swach-logo.png`)
 * when provided in `frontend/public/`, preserving exact aspect ratio with zero distortion.
 * Falls back cleanly to a minimal S.W.A.C.H. mark if the asset has not been added yet.
 */
export default function BrandLogo({
  size = 'md',
  subtitle = 'NAVSARI · GUJARAT',
  showSubtitle = true,
}: BrandLogoProps) {
  const [logoIndex, setLogoIndex] = useState(0)
  const candidates = ['/swach-logo.webp', '/swach-logo.png', '/swach-logo.svg']
  const px = SIZE_MAP[size]
  const activeSrc = candidates[logoIndex]

  return (
    <span className={`brand-lockup brand-${size}`}>
      {activeSrc ? (
        <span className="brand-img-frame" style={{ width: px, height: px }}>
          <img
            src={activeSrc}
            alt="S.W.A.C.H. Navsari Official Logo"
            width={px}
            height={px}
            loading="eager"
            decoding="async"
            onError={() => setLogoIndex((i) => i + 1)}
            style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
          />
        </span>
      ) : (
        <span className="brand-icon" aria-hidden="true">
          S<span>.</span>
        </span>
      )}
      <span className="brand-text">
        <b>S.W.A.C.H. NAVSARI</b>
        {showSubtitle && <small>{subtitle}</small>}
      </span>
    </span>
  )
}
