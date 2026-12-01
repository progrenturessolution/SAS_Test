import { Mail, MessageSquare, Settings } from "lucide-react"

export function UnderMaintenancePage() {
  return (
    <main className="relative min-h-screen overflow-hidden bg-gradient-to-b from-[#0c1524] via-[#132034] to-[#0c1524] text-white flex flex-col justify-between px-4 py-7 sm:px-8 sm:py-10">
      {/* Subtle architectural background glow & hairline grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-[size:48px_48px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 left-1/2 h-96 w-[44rem] -translate-x-1/2 rounded-full bg-indigo-500/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 left-1/2 h-80 w-[38rem] -translate-x-1/2 rounded-full bg-sky-400/10 blur-3xl"
      />

      {/* Brand Header */}
      <header className="relative z-10 mx-auto flex w-full max-w-4xl items-center justify-between">
        <div className="flex items-center gap-2.5">
          <svg
            className="h-9 w-9 shrink-0 drop-shadow-sm"
            viewBox="0 0 44 44"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M0 12C0 5.37258 5.37258 0 12 0H32C38.6274 0 44 5.37258 44 12V32C44 38.6274 38.6274 44 32 44H3C1.34315 44 0 42.6569 0 41V12Z"
              fill="white"
            />
            <path d="M15.5 13.5H28.5V17.5H24V28.5H20V17.5H15.5V13.5Z" fill="#0c1524" />
          </svg>
          <span className="flex flex-col leading-none">
            <span className="text-[15px] font-bold tracking-[0.14em] text-white">
              TESTRO
            </span>
            <span className="mt-1 text-[8px] font-semibold tracking-[0.26em] text-slate-400">
              LAB
            </span>
          </span>
        </div>

        <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/25 bg-amber-400/10 px-3.5 py-1.5 text-xs font-medium text-amber-200 backdrop-blur-sm">
          <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
          Maintenance Mode
        </span>
      </header>

      {/* Elevated Center Card */}
      <section className="relative z-10 mx-auto my-8 w-full max-w-lg">
        <div className="rounded-[28px] border border-white/15 bg-white p-8 sm:p-11 text-center shadow-[0_32px_90px_-20px_rgba(0,0,0,0.65)]">
          {/* Clean Animated Visual Emblem */}
          <div className="relative mx-auto flex h-20 w-20 items-center justify-center">
            <div className="absolute inset-0 rounded-full border border-dashed border-slate-300 animate-[spin_18s_linear_infinite]" />
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#324158] text-white shadow-lg shadow-[#324158]/25">
              <Settings className="h-7 w-7 animate-[spin_9s_linear_infinite]" />
            </div>
            <span className="absolute right-1.5 top-1.5 flex h-3.5 w-3.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
              <span className="relative inline-flex h-3.5 w-3.5 rounded-full border-2 border-white bg-amber-500" />
            </span>
          </div>

          {/* Simple Crisp Message */}
          <div className="mt-6 space-y-3">
            <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#0f172a]">
              We&apos;ll Be Back Soon
            </h1>
            <p className="mx-auto max-w-sm text-sm sm:text-[15px] leading-relaxed text-slate-600">
              Our platform is currently under scheduled maintenance for updates. We&apos;ll be back online shortly.
            </p>
          </div>

          {/* Minimal Subtle Progress Bar */}
          <div className="mx-auto mt-7 h-1.5 w-36 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-[#324158] via-indigo-500 to-[#324158] animate-pulse" />
          </div>

          {/* Compact Support Footer */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-2.5 border-t border-slate-100 pt-6 text-xs">
            <a
              href="mailto:hello@progrentures.com"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-medium text-[#324158] hover:bg-slate-100 transition-colors"
            >
              <Mail className="h-3.5 w-3.5 text-slate-500" />
              <span>hello@progrentures.com</span>
            </a>
            <a
              href="https://wa.me/919309470958"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#324158] px-3.5 py-2 font-medium text-white shadow-xs hover:bg-[#243246] transition-colors"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Contact Support</span>
            </a>
          </div>
        </div>
      </section>

      {/* Clean Copyright Footer */}
      <footer className="relative z-10 mx-auto w-full max-w-4xl text-center text-[11px] text-slate-400">
        © 2026 Progrentures Solution Pvt. Ltd. All rights reserved.
      </footer>
    </main>
  )
}
