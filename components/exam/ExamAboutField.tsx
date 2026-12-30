"use client"

interface ExamAboutFieldProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  showHelperText?: boolean
}

/**
 * Shared "About This Exam" textarea used across all exam creation/editing flows.
 * Persists to `exam.description` and is shown on the student exam details page only when filled.
 */
export function ExamAboutField({
  value,
  onChange,
  placeholder = "Describe what this exam covers, target audience, or key highlights (shown to students under 'About This Exam' on the exam entry form)...",
  showHelperText = true,
}: ExamAboutFieldProps) {
  return (
    <div>
      <label className="block text-[11px] font-medium text-slate-500 mb-1.5">
        About This Exam <span className="text-slate-400 font-normal">(Optional)</span>
      </label>
      <textarea
        rows={3}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-3.5 py-2.5 text-xs font-normal rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all placeholder:text-slate-400 resize-y min-h-[76px]"
      />
      {showHelperText && (
        <p className="text-[11px] text-slate-400 mt-1">
          Shown on the student exam details page only when filled (omitted if left empty).
        </p>
      )}
    </div>
  )
}

