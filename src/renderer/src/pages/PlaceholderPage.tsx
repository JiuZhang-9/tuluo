import type { LucideIcon } from 'lucide-react'
import { Check } from 'lucide-react'

export function PlaceholderPage({
  title,
  subtitle,
  Icon,
  phase,
  features
}: {
  title: string
  subtitle: string
  Icon: LucideIcon
  phase: string
  features: string[]
}): React.JSX.Element {
  return (
    <div className="scroll-area h-full">
      <div className="mx-auto w-full max-w-[980px] px-8 py-10">
        <div className="flex items-center gap-2">
          <span className="badge border-amber/25 bg-amber/10 text-amber">规划中 · {phase}</span>
        </div>
        <div className="mt-5 flex items-start gap-4">
          <div className="grid h-12 w-12 flex-none place-items-center rounded-2xl border border-white/8 bg-white/[0.03]">
            <Icon size={23} className="text-accent" />
          </div>
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight text-text">{title}</h1>
            <p className="mt-1.5 max-w-[640px] text-[12px] leading-relaxed text-muted">{subtitle}</p>
          </div>
        </div>

        <div className="card mt-8 overflow-hidden">
          <div className="border-b border-white/[0.06] px-6 py-4">
            <div className="text-[12.5px] font-medium text-text">这个模块会包含</div>
            <div className="mt-1 text-[11px] text-dim">
              当前 0.1 版本先把画布和文件预览做扎实，下面是后续阶段的实现清单。
            </div>
          </div>
          <div className="grid grid-cols-1 gap-x-8 gap-y-0 px-6 py-3 md:grid-cols-2">
            {features.map((feature) => (
              <div
                key={feature}
                className="flex items-start gap-2.5 border-b border-white/[0.045] py-3 text-[11.5px] leading-relaxed text-muted last:border-b-0 md:[&:nth-last-child(2)]:border-b-0"
              >
                <span className="mt-0.5 grid h-4 w-4 flex-none place-items-center rounded-full bg-accent/10">
                  <Check size={10.5} className="text-accent" />
                </span>
                {feature}
              </div>
            ))}
          </div>
        </div>

        <div className="mt-5 text-[11px] leading-relaxed text-dim">
          路线图和进度都在 GitHub 仓库里维护。你不需要写代码，直接告诉 AI「做资料库」或「做地图」，
          它会按阶段继续实现并发布新版本。
        </div>
      </div>
    </div>
  )
}
