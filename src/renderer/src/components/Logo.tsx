export function Logo({ size = 24 }: { size?: number }): React.JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M6.6 12h4.2M11.4 11.1l4.8-3.7M11.4 12.9l4.8 3.7"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="5" cy="12" r="2.15" fill="currentColor" />
      <circle cx="12" cy="12" r="2" fill="currentColor" />
      <circle cx="19" cy="6.8" r="2.15" fill="currentColor" opacity="0.88" />
      <circle cx="19" cy="17.2" r="2.15" fill="currentColor" opacity="0.88" />
    </svg>
  )
}
