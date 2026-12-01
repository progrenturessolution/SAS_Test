import { Clock, Mail, MessageSquare, ShieldCheck, Wrench } from "lucide-react"

export function UnderMaintenancePage() {
  return (
    <main className="relative min-h-screen overflow-hidden bg-[#f8fafc] text-[#324158] flex flex-col justify-between px-4 py-8 sm:px-8 sm:py-10">
      {/* Subtle architectural background accents */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:28px_28px] opacity-40"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/2 h-80 w-[42rem] -translate-x-1/2 rounded-full bg-[#324158]/5 blur-3xl"
      />

      {/* Minimal Brand Header */}
      <header className="relative z-10 mx-auto flex w-full max-w-4xl items-center justify-between">
        <div className="flex items-center gap-2.5">
          <svg
            className="h-9 w-9 shrink-0 drop-shadow-xs"
            viewBox="0 0 44 44"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M0 12C0 5.37258 5.37258 0 12 0H32C38.6274 0 44 5.37258 44 12V32C44 38.6274 38.6274 44 32 44H3C1.34315 44 0 42.6569 0 41V12Z"
              fill="#324158"
            />
            <path d="M15.5 13.5H28.5V17.5H24V28.5H20V17.5H15.5V13.5Z" fill="white" />
          </svg>
          <span className="flex flex-col leading-none">
            <span className="text-[15px] font-bold tracking-[0.12em] text-[#324158]">
              TESTRO
            </span>
            <span className="mt-1 text-[8px] font-semibold tracking-[0.24em] text-[#64748b]">
              LAB
            </span>
          </span>
        </div>

        <span className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50/90 px-3 py-1 text-xs font-medium text-amber-800 shadow-2xs">
          <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
          Scheduled Maintenance
        </span>
      </header>

      {/* Center Maintenance Card */}
      <section className="relative z-10 mx-auto my-8 w-full max-w-2xl">
        <div className="rounded-3xl border border-slate-200/90 bg-white p-7 sm:p-11 shadow-[0_20px_60px_-20px_rgba(50,65,88,0.12)]">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 bg-[#324158]/5 text-[#324158]">
            <Wrench className="h-6 w-6" />
          </div>

          <div className="mt-6 text-center space-y-3">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#1e293b]">
              We&apos;re Upgrading Our Platform
            </h1>
            <p className="mx-auto max-w-lg text-sm sm:text-[15px] leading-relaxed text-slate-600">
              Testro Lab is currently undergoing scheduled maintenance to roll out performance enhancements and new assessment features. We&apos;ll be back online shortly.
            </p>
          </div>

          {/* Reassurance Grid */}
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-4 text-left">
              <Wrench className="h-4 w-4 text-[#324158] mb-2" />
              <p className="text-xs font-semibold text-[#1e293b]">System Updates</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                Deploying stability &amp; speed improvements across modules.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-4 text-left">
              <ShieldCheck className="h-4 w-4 text-emerald-600 mb-2" />
              <p className="text-xs font-semibold text-[#1e293b]">All Data Safe</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                Existing exams, questions, and results remain completely secure.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-4 text-left">
              <Clock className="h-4 w-4 text-indigo-600 mb-2" />
              <p className="text-xs font-semibold text-[#1e293b]">Back Online Soon</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                Normal access will resume automatically once updates complete.
              </p>
            </div>
          </div>

          {/* Support Contact Bar */}
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 px-4 py-3.5 text-xs">
            <span className="font-medium text-slate-600">
              Need urgent assistance during maintenance?
            </span>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <a
                href="mailto:hello@progrentures.com"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-[#324158] hover:bg-slate-100 transition-colors"
              >
                <Mail className="h-3.5 w-3.5 text-slate-500" />
                <span>hello@progrentures.com</span>
              </a>
              <a
                href="https://wa.me/919309470958"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#324158] px-3 py-1.5 font-medium text-white hover:bg-[#243246] transition-colors"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>Support Desk</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Clean Footer */}
      <footer className="relative z-10 mx-auto w-full max-w-4xl text-center text-[11px] text-slate-500">
        © 2026 Progrentures Solution Pvt. Ltd. All rights reserved.
      </footer>
    </main>
  )
}

