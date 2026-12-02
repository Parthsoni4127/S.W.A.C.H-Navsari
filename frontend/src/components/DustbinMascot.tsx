import { useEffect, useRef, useState } from 'react'
import './DustbinMascot.css'

export type MascotState =
  | 'idle'
  | 'welcome'
  | 'thinking'
  | 'cleaning'
  | 'throwing'
  | 'success'
  | 'greeting'
  | 'concerned'

type DustbinMascotProps = {
  state: MascotState
  trackCursor?: boolean
  className?: string
}

/**
 * Official S.W.A.C.H. Navsari Green Dustbin Mascot — articulated 3D-styled vector rig.
 * Features green dustbin body & hinged lid, expressive eyes with optional desktop cursor tracking,
 * eyebrows, mouth expressions, black arms & legs, white cartoon gloves, brown shoes,
 * and dedicated props per storyboard state (garbage bag, waste bin, sparkles, CLEAN NAVSARI sign).
 */
export default function DustbinMascot({
  state,
  trackCursor = true,
  className = '',
}: DustbinMascotProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [gaze, setGaze] = useState({ x: 0, y: 0 })

  useEffect(() => {
    if (!trackCursor || typeof window === 'undefined') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    if (window.matchMedia?.('(pointer: coarse)').matches) return

    let raf = 0
    const onMove = (e: PointerEvent) => {
      if (raf) return
      raf = window.requestAnimationFrame(() => {
        raf = 0
        const rect = svgRef.current?.getBoundingClientRect()
        if (!rect) return
        const cx = rect.left + rect.width / 2
        const cy = rect.top + rect.height * 0.48
        const dx = Math.max(-1, Math.min(1, (e.clientX - cx) / 260))
        const dy = Math.max(-1, Math.min(1, (e.clientY - cy) / 260))
        setGaze({ x: +(dx * 2.8).toFixed(2), y: +(dy * 2.2).toFixed(2) })
      })
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onMove)
      if (raf) window.cancelAnimationFrame(raf)
    }
  }, [trackCursor])

  const eyeOpenRy = state === 'cleaning' ? 7.8 : state === 'success' ? 6.8 : 7.5
  const showGarbageProp = state === 'cleaning'
  const showThrowingProps = state === 'throwing'
  const showSparkles = state === 'success'
  const showThinkDots = state === 'thinking'
  const showSign = state === 'greeting'

  return (
    <svg
      ref={svgRef}
      className={`dustbin-mascot-svg dm-state-${state} ${className}`}
      viewBox="0 0 148 148"
      role="img"
      aria-label={`S.W.A.C.H. Navsari green dustbin mascot (${state})`}
    >
      <defs>
        {/* 3D Green Dustbin Body Shading */}
        <linearGradient id="dmBinBody" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#12b981" />
          <stop offset="28%" stopColor="#22c55e" />
          <stop offset="68%" stopColor="#0F9D6E" />
          <stop offset="100%" stopColor="#086647" />
        </linearGradient>

        {/* 3D Green Lid Shading */}
        <linearGradient id="dmLidGrad" x1="0%" y1="0%" x2="100%" y2="20%">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="45%" stopColor="#16a34a" />
          <stop offset="100%" stopColor="#096c4c" />
        </linearGradient>

        {/* Rim / Inner Shadow */}
        <linearGradient id="dmRimGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#10b981" />
          <stop offset="50%" stopColor="#059669" />
          <stop offset="100%" stopColor="#065f46" />
        </linearGradient>

        {/* Brown Shoes 3D Shading */}
        <linearGradient id="dmShoeGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#9a5b32" />
          <stop offset="60%" stopColor="#74401f" />
          <stop offset="100%" stopColor="#4c2812" />
        </linearGradient>

        {/* White Glove 3D Shading */}
        <radialGradient id="dmGloveGrad" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="75%" stopColor="#eef2f6" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </radialGradient>
      </defs>

      {/* Natural ground shadow */}
      <ellipse className="dm-shadow" cx="70" cy="135" rx="34" ry="6.5" fill="rgba(11, 31, 58, 0.24)" />

      {/* Prop: CLEAN NAVSARI Welcome Sign (State: greeting) */}
      {showSign && (
        <g className="dm-clean-sign" transform="translate(2, 16)">
          <line x1="16" y1="42" x2="16" y2="112" stroke="#74401f" strokeWidth="4.2" strokeLinecap="round" />
          <rect x="2" y="14" width="44" height="34" rx="6" fill="#0B1F3A" stroke="#0F9D6E" strokeWidth="2.2" />
          <rect x="4" y="16" width="40" height="30" rx="4.5" fill="#ffffff" />
          <rect x="4" y="16" width="40" height="9" rx="3" fill="#0F9D6E" />
          <text x="24" y="22.8" textAnchor="middle" fontSize="5.2" fontWeight="800" fill="#ffffff" fontFamily="Manrope, sans-serif">
            S.W.A.C.H.
          </text>
          <text x="24" y="34" textAnchor="middle" fontSize="6.4" fontWeight="800" fill="#0B1F3A" fontFamily="Manrope, sans-serif">
            CLEAN
          </text>
          <text x="24" y="42.5" textAnchor="middle" fontSize="6.2" fontWeight="800" fill="#0F9D6E" fontFamily="Manrope, sans-serif">
            NAVSARI
          </text>
        </g>
      )}

      {/* Prop: Side Green Waste Bin (State: throwing) */}
      {showThrowingProps && (
        <g className="dm-side-bin">
          <ellipse cx="127" cy="133" rx="16" ry="3.5" fill="rgba(11, 31, 58, 0.2)" />
          <path d="M114 98 L140 98 L137 132 C137 133.5 117 133.5 117 132 Z" fill="url(#dmBinBody)" stroke="#065f46" strokeWidth="1.2" />
          <line x1="122" y1="104" x2="122" y2="126" stroke="#065f46" strokeWidth="1.4" strokeLinecap="round" opacity="0.4" />
          <line x1="132" y1="104" x2="132" y2="126" stroke="#065f46" strokeWidth="1.4" strokeLinecap="round" opacity="0.4" />
          <g className="dm-side-bin-lid">
            <rect x="111" y="93" width="32" height="5.5" rx="2.5" fill="url(#dmLidGrad)" stroke="#065f46" strokeWidth="1.1" />
            <rect x="122" y="89.5" width="10" height="3.5" rx="1.5" fill="#0F9D6E" stroke="#065f46" strokeWidth="1" />
          </g>
          {/* Garbage bag arcing into side bin */}
          <g className="dm-garbage-drop">
            <path d="M113 84 C109 80, 118 75, 122 81 C126 84, 122 90, 116 90 C112 90, 110 87, 113 84 Z" fill="#475569" stroke="#1e293b" strokeWidth="1" />
            <path d="M115 77 L119 79 L121 76" stroke="#cbd5e1" strokeWidth="1.2" fill="none" />
          </g>
        </g>
      )}

      {/* Main Character Rig */}
      <g className="dm-rig-root">
        {/* Left & Right Flexible Black Legs + Brown Shoes */}
        <g className="dm-leg-left">
          <path d="M58 108 C56 116, 55 123, 55 127" stroke="#1e293b" strokeWidth="6.8" strokeLinecap="round" fill="none" />
          {/* Brown Cartoon Shoe */}
          <path d="M44 127 C44 122, 54 121, 61 124 C63 125, 63 132, 60 133 L45 133 C43 133, 43 129, 44 127 Z" fill="url(#dmShoeGrad)" stroke="#3b1d0c" strokeWidth="1.2" />
          <path d="M44 131.5 L61 131.5" stroke="#e2c7b3" strokeWidth="1.5" strokeLinecap="round" opacity="0.65" />
        </g>

        <g className="dm-leg-right">
          <path d="M82 108 C84 116, 85 123, 85 127" stroke="#1e293b" strokeWidth="6.8" strokeLinecap="round" fill="none" />
          <path d="M79 124 C86 121, 96 122, 96 127 C97 129, 97 133, 95 133 L80 133 C77 132, 77 125, 79 124 Z" fill="url(#dmShoeGrad)" stroke="#3b1d0c" strokeWidth="1.2" />
          <path d="M79 131.5 L96 131.5" stroke="#e2c7b3" strokeWidth="1.5" strokeLinecap="round" opacity="0.65" />
        </g>

        {/* Left Flexible Black Arm + White Glove */}
        <g className="dm-arm-left">
          <path d="M44 76 C31 80, 26 88, 28 96" stroke="#1e293b" strokeWidth="6.5" strokeLinecap="round" fill="none" />
          {/* White cartoon glove */}
          <g transform="translate(26, 96)">
            <ellipse cx="0" cy="0" rx="7.2" ry="6.2" fill="url(#dmGloveGrad)" stroke="#1e293b" strokeWidth="1.3" />
            <circle cx="-4.8" cy="-3.2" r="2.6" fill="url(#dmGloveGrad)" stroke="#1e293b" strokeWidth="1.1" />
            <circle cx="-4.2" cy="2.8" r="2.4" fill="url(#dmGloveGrad)" stroke="#1e293b" strokeWidth="1.1" />
            <circle cx="0.2" cy="4.4" r="2.4" fill="url(#dmGloveGrad)" stroke="#1e293b" strokeWidth="1.1" />
          </g>
        </g>

        {/* Green Dustbin Body */}
        <path
          d="M42 44 L98 44 L92 107 C91.4 111.5 85 114 70 114 C55 114 48.6 111.5 48 107 Z"
          fill="url(#dmBinBody)"
          stroke="#065f46"
          strokeWidth="1.5"
        />
        {/* 3D Vertical Specular Highlight */}
        <path
          d="M49 52 L53 106"
          stroke="rgba(255,255,255,0.38)"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        {/* Subtle vertical dustbin ribs */}
        <line x1="56" y1="88" x2="57" y2="105" stroke="#065f46" strokeWidth="1.6" strokeLinecap="round" opacity="0.28" />
        <line x1="70" y1="90" x2="70" y2="107" stroke="#065f46" strokeWidth="1.6" strokeLinecap="round" opacity="0.28" />
        <line x1="84" y1="88" x2="83" y2="105" stroke="#065f46" strokeWidth="1.6" strokeLinecap="round" opacity="0.28" />

        {/* Small SWACH Identity Badge on Lower Bin Front */}
        <rect x="57" y="95" width="26" height="10" rx="5" fill="#0B1F3A" opacity="0.92" />
        <text x="70" y="102.2" textAnchor="middle" fontSize="6" fontWeight="800" fill="#22D3EE" fontFamily="Manrope, sans-serif">
          SWACH
        </text>

        {/* Dustbin Top Rim */}
        <rect x="38" y="38" width="64" height="8.5" rx="4.2" fill="url(#dmRimGrad)" stroke="#065f46" strokeWidth="1.4" />

        {/* Hinged Green Dustbin Lid */}
        <g className="dm-lid-group">
          <path
            d="M36 38 C37 26, 51 22, 70 22 C89 22, 103 26, 104 38 Z"
            fill="url(#dmLidGrad)"
            stroke="#065f46"
            strokeWidth="1.5"
          />
          {/* Top Lid Handle */}
          <path
            d="M61 22 C61 15.5, 79 15.5, 79 22"
            fill="none"
            stroke="#065f46"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path
            d="M62 21.5 C62 17, 78 17, 78 21.5"
            fill="none"
            stroke="#34d399"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          {/* Lid gloss */}
          <path d="M46 31 Q58 26 70 27" stroke="rgba(255,255,255,0.45)" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        </g>

        {/* Facial Features */}
        <g className="dm-face">
          {/* Eyebrows — adapt to emotional state */}
          {state === 'concerned' ? (
            <>
              <path d="M51 54 Q57 50 63 53" stroke="#0B1F3A" strokeWidth="2.4" strokeLinecap="round" fill="none" />
              <path d="M77 53 Q83 50 89 54" stroke="#0B1F3A" strokeWidth="2.4" strokeLinecap="round" fill="none" />
            </>
          ) : state === 'thinking' ? (
            <>
              <path d="M51 51 Q57 49 63 52" stroke="#0B1F3A" strokeWidth="2.4" strokeLinecap="round" fill="none" />
              <path d="M77 53 Q83 51 89 52" stroke="#0B1F3A" strokeWidth="2.4" strokeLinecap="round" fill="none" />
            </>
          ) : (
            <>
              <path d="M51 52 Q57 48 63 51" stroke="#0B1F3A" strokeWidth="2.4" strokeLinecap="round" fill="none" />
              <path d="M77 51 Q83 48 89 52" stroke="#0B1F3A" strokeWidth="2.4" strokeLinecap="round" fill="none" />
            </>
          )}

          {/* Large Expressive Cartoon Eyes */}
          <g className="dm-eyes">
            <ellipse cx="59" cy="63" rx="6.8" ry={eyeOpenRy} fill="#ffffff" stroke="#0B1F3A" strokeWidth="1.5" />
            <ellipse cx="81" cy="63" rx="6.8" ry={eyeOpenRy} fill="#ffffff" stroke="#0B1F3A" strokeWidth="1.5" />

            {/* Cursor-tracking & idle look-around Pupils */}
            <g className="dm-look-around">
              <g className="dm-pupils" style={{ transform: `translate(${gaze.x}px, ${gaze.y}px)` }}>
                <circle cx="59.5" cy="63.5" r="3.7" fill="#0B1F3A" />
                <circle cx="81.5" cy="63.5" r="3.7" fill="#0B1F3A" />
                <circle cx="60.8" cy="61.8" r="1.4" fill="#ffffff" />
                <circle cx="82.8" cy="61.8" r="1.4" fill="#ffffff" />
              </g>
            </g>

            {/* Blinking Eyelids */}
            <ellipse className="dm-eyelid" cx="59" cy="63" rx="7" ry="8" fill="#12b981" />
            <ellipse className="dm-eyelid" cx="81" cy="63" rx="7" ry="8" fill="#12b981" />
          </g>

          {/* Cheeks */}
          <ellipse cx="50" cy="72" rx="3.4" ry="2" fill="#86efac" opacity="0.55" />
          <ellipse cx="90" cy="72" rx="3.4" ry="2" fill="#86efac" opacity="0.55" />

          {/* Expressive Mouth */}
          {state === 'success' || state === 'welcome' ? (
            <path d="M60 76 Q70 86 80 76 Z" fill="#0B1F3A" stroke="#0B1F3A" strokeWidth="1.2" strokeLinejoin="round" />
          ) : state === 'thinking' ? (
            <path d="M64 78 Q70 76 76 78" stroke="#0B1F3A" strokeWidth="2.4" strokeLinecap="round" fill="none" />
          ) : state === 'concerned' ? (
            <path d="M62 80 Q70 74 78 80" stroke="#0B1F3A" strokeWidth="2.4" strokeLinecap="round" fill="none" />
          ) : state === 'cleaning' ? (
            <ellipse cx="70" cy="78" rx="3.8" ry="4.4" fill="#0B1F3A" />
          ) : (
            <path d="M61 76 Q70 83 79 76" stroke="#0B1F3A" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          )}
          {(state === 'success' || state === 'welcome') && (
            <path d="M65 80 Q70 82.5 75 80" stroke="#fb7185" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          )}
        </g>

        {/* Right Flexible Black Arm + White Glove (Thumbs-up in success, reaching in cleaning, chin in thinking) */}
        <g className="dm-arm-right">
          <path d="M96 76 C109 80, 114 88, 112 96" stroke="#1e293b" strokeWidth="6.5" strokeLinecap="round" fill="none" />
          <g transform="translate(113, 96)">
            {state === 'success' ? (
              /* Thumbs-up white glove */
              <>
                <ellipse cx="0" cy="1" rx="6.8" ry="5.6" fill="url(#dmGloveGrad)" stroke="#1e293b" strokeWidth="1.3" />
                <path d="M-2 -3 C-2 -12, 4 -13, 4 -4" fill="url(#dmGloveGrad)" stroke="#1e293b" strokeWidth="1.3" strokeLinecap="round" />
              </>
            ) : (
              /* Open / gripping white cartoon glove */
              <>
                <ellipse cx="0" cy="0" rx="7.2" ry="6.2" fill="url(#dmGloveGrad)" stroke="#1e293b" strokeWidth="1.3" />
                <circle cx="4.8" cy="-3.2" r="2.6" fill="url(#dmGloveGrad)" stroke="#1e293b" strokeWidth="1.1" />
                <circle cx="4.2" cy="2.8" r="2.4" fill="url(#dmGloveGrad)" stroke="#1e293b" strokeWidth="1.1" />
                <circle cx="-0.2" cy="4.4" r="2.4" fill="url(#dmGloveGrad)" stroke="#1e293b" strokeWidth="1.1" />
              </>
            )}
          </g>
        </g>
      </g>

      {/* Prop: Crumpled Garbage / Bag on ground (State: cleaning) */}
      {showGarbageProp && (
        <g className="dm-garbage-prop">
          <path
            d="M114 123 C110 118, 120 113, 125 119 C130 122, 126 129, 119 129 C114 129, 112 126, 114 123 Z"
            fill="#94a3b8"
            stroke="#334155"
            strokeWidth="1.3"
          />
          <path d="M116 122 L122 120 M117 125 L123 124" stroke="#475569" strokeWidth="1.1" />
        </g>
      )}

      {/* Prop: Thinking Dots (State: thinking) */}
      {showThinkDots && (
        <g className="dm-think-dots">
          <circle cx="106" cy="36" r="2.6" fill="#22D3EE" />
          <circle cx="114" cy="28" r="3.4" fill="#0F9D6E" />
          <circle cx="124" cy="19" r="4.5" fill="#22D3EE" />
        </g>
      )}

      {/* Prop: Celebration Sparkles (State: success) */}
      {showSparkles && (
        <g className="dm-sparkles">
          <path className="dm-sparkle" d="M26 24l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#f59e0b" />
          <path className="dm-sparkle" d="M118 22l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#22D3EE" />
          <path className="dm-sparkle" d="M126 62l1.6 3.5 3.5 1.6-3.5 1.6-1.6 3.5-1.6-3.5-3.5-1.6 3.5-1.6z" fill="#0F9D6E" />
        </g>
      )}
    </svg>
  )
}
