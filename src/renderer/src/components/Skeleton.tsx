export function Skeleton({
  className = ''
}: {
  className?: string
}): React.JSX.Element {
  return <div className={`skeleton ${className}`} aria-hidden="true" />
}

export function SkeletonRows({ count = 4 }: { count?: number }): React.JSX.Element {
  return (
    <div className="flex flex-col gap-2 p-4">
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className="flex items-center gap-3 rounded-xl border border-white/[0.05] bg-white/[0.015] px-4 py-3"
        >
          <Skeleton className="h-8 w-8 flex-none rounded-lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-2.5 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  )
}
