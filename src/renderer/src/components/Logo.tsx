export function Logo({ size = 24 }: { size?: number }): React.JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="tuluo-logo-bg" x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1D2A36" />
          <stop offset="1" stopColor="#101820" />
        </linearGradient>
        <linearGradient id="tuluo-logo-line" x1="8" y1="8" x2="26" y2="24" gradientUnits="userSpaceOnUse">
          <stop stopColor="#7FF0BF" />
          <stop offset="1" stopColor="#3DDC97" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="8.5" fill="url(#tuluo-logo-bg)" />
      <rect x="1.5" y="1.5" width="29" height="29" rx="8" stroke="rgba(127,240,191,0.3)" />
      <path d="M9 16H15.2M15.2 16L22.5 8.8M15.2 16V8.8M15.2 16L22.5 23.2M15.2 16V23.2" stroke="url(#tuluo-logo-line)" strokeWidth="1.35" strokeLinecap="round" />
      <circle cx="9" cy="16" r="2.5" fill="#3DDC97" />
      <circle cx="15.2" cy="16" r="1.7" fill="#0E1A16" stroke="#7FF0BF" strokeWidth="1.1" />
      <circle cx="22.5" cy="8.8" r="1.9" fill="#6EA8FE" />
      <circle cx="22.5" cy="16" r="1.9" fill="#F0B86E" opacity="0" />
      <circle cx="22.5" cy="23.2" r="1.9" fill="#C792EA" />
      <circle cx="15.2" cy="8.8" r="1.55" fill="#7FF0BF" opacity="0.85" />
      <circle cx="15.2" cy="23.2" r="1.55" fill="#FF7B8A" opacity="0.85" />
    </svg>
  )
}
