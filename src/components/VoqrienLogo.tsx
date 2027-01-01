import { useId } from 'react';

interface VoqrienMarkProps {
  tone?: 'light' | 'dark';
  size?: number;
  className?: string;
}

/**
 * Bespoke architectural luxury emblem for VOQRIEN:
 * A faceted octagonal bezel framing a sculpted V-Q optical prism monogram
 * with a brushed champagne-gold finish on dark surfaces or deep botanical
 * forest + burnished bronze on warm cream surfaces.
 */
export function VoqrienMark({ tone = 'light', size = 30, className = '' }: VoqrienMarkProps) {
  const uid = useId().replace(/:/g, '');
  const metalGradId = `vq-metal-${uid}`;
  const coreGradId = `vq-core-${uid}`;
  const ringGradId = `vq-ring-${uid}`;

  const isLight = tone === 'light';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={metalGradId} x1="6" y1="4" x2="34" y2="36" gradientUnits="userSpaceOnUse">
          {isLight ? (
            <>
              <stop offset="0%" stopColor="#FAF2DE" />
              <stop offset="48%" stopColor="#E1C28B" />
              <stop offset="100%" stopColor="#B88B4A" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#1B3A29" />
              <stop offset="58%" stopColor="#0E2117" />
              <stop offset="100%" stopColor="#0A1811" />
            </>
          )}
        </linearGradient>

        <linearGradient id={ringGradId} x1="12" y1="10" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          {isLight ? (
            <>
              <stop offset="0%" stopColor="#FFF7E6" />
              <stop offset="100%" stopColor="#D4A662" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#D98A42" />
              <stop offset="100%" stopColor="#9C5621" />
            </>
          )}
        </linearGradient>

        <radialGradient id={coreGradId} cx="50%" cy="38%" r="65%">
          {isLight ? (
            <>
              <stop offset="0%" stopColor="#1A3527" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#0B1812" stopOpacity="0.96" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#FAF6EA" />
              <stop offset="100%" stopColor="#E8DEC6" />
            </>
          )}
        </radialGradient>
      </defs>

      {/* Outer Chamfered Architectural Octagon Seal */}
      <path
        d="M12.5 3.2H27.5L36.8 12.5V27.5L27.5 36.8H12.5L3.2 27.5V12.5L12.5 3.2Z"
        fill={`url(#${coreGradId})`}
        stroke={`url(#${metalGradId})`}
        strokeWidth="1.5"
      />

      {/* Inner Fine Hairline Frame */}
      <path
        d="M13.9 6.2H26.1L33.8 13.9V26.1L26.1 33.8H13.9L6.2 26.1V13.9L13.9 6.2Z"
        stroke={isLight ? 'rgba(241, 219, 173, 0.28)' : 'rgba(16, 36, 25, 0.16)'}
        strokeWidth="0.75"
      />

      {/* Sculpted V Chevron Wings */}
      <path
        d="M10.8 12.6L20 29.2L29.2 12.6"
        stroke={`url(#${metalGradId})`}
        strokeWidth="2.15"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Optical Precision Ring (Q / Lens Aperture) */}
      <circle
        cx="20"
        cy="17.8"
        r="5.1"
        stroke={`url(#${ringGradId})`}
        strokeWidth="1.65"
      />

      {/* Precision Q Tail Slash */}
      <path
        d="M23.1 21.3L26.9 25.1"
        stroke={`url(#${ringGradId})`}
        strokeWidth="1.65"
        strokeLinecap="round"
      />

      {/* Center Luminous Focal Spark */}
      <path
        d="M20 15.2L20.85 17L22.6 17.8L20.85 18.6L20 20.4L19.15 18.6L17.4 17.8L19.15 17L20 15.2Z"
        fill={isLight ? '#F8E9C5' : '#C46C2B'}
      />
    </svg>
  );
}

interface VoqrienLogoProps {
  tone?: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function VoqrienLogo({ tone = 'light', size = 'md', className = '' }: VoqrienLogoProps) {
  const isLight = tone === 'light';
  const markSize = size === 'sm' ? 24 : size === 'lg' ? 38 : 29;
  const wordSize =
    size === 'sm'
      ? 'text-[14px] tracking-[0.22em]'
      : size === 'lg'
        ? 'text-[22px] tracking-[0.26em]'
        : 'text-[14.5px] tracking-[0.18em] sm:text-[16.5px] sm:tracking-[0.24em]';

  return (
    <span className={`inline-flex items-center gap-2 select-none sm:gap-2.5 ${className}`}>
      <VoqrienMark tone={tone} size={markSize} />
      <span
        className={`font-serif-ed font-medium uppercase leading-none ${wordSize} ${
          isLight ? 'text-[#F5EFE0]' : 'text-[#102419]'
        }`}
      >
        VOQRIEN
      </span>
    </span>
  );
}
