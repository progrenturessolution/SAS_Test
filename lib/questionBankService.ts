import mongoose from "mongoose"
import connectDB from "@/lib/mongodb"
import QuestionBankItem from "@/models/QuestionBankItem"
import Exam from "@/models/Exam"
import { formatToDbType, normalizeFormatInput, type CanonicalDifficulty } from "@/lib/ai/canonicalSchema"
import {
  doesShiftReferenceBelongToExam,
  getExamAllowedSubjects,
  normalizeBankStemHash,
  normalizeBankSubject,
  normalizeExamTargetValue,
  selectQuestionsFromBankPool,
  type BankFilterMode,
  type BankPlannedSlot,
  type BankPoolCandidate,
  type BankSelectionResult,
  type NormalizedBankQuestionInput,
} from "@/lib/questionBank"
import { normalizePyqYears, PYQ_YEAR_OPTIONS } from "@/lib/pyqYears"
import {
  selectBalancedQuestionsFromList,
  selectSubjectCountQuestionsFromList,
} from "@/lib/questionBankClientUtils"

export interface QuestionBankPickRequest {
  action?: "pick" | "availability" | "pick_shift" | "pick_shifts"
  exam?: string
  examTarget?: string
  subjects?: string[]
  chapters?: string[]
  difficulty?: string
  pyqYears?: string[]
  bankFilterMode?: BankFilterMode
  slots?: BankPlannedSlot[]
  excludeQuestions?: string[]
  year?: number
  shiftLabel?: string
  shifts?: Array<{
    year?: number
    shiftLabel?: string
    count?: number
    subjectCounts?: Record<string, number>
  }>
  marksPerQuestion?: number
  negativeMarks?: number
}

export interface ShiftOptionSummary {
  id: string
  year: number
  label: string
  source: "bank"
  cachedCount: number
  approxQuestions: number
  subjects: string[]
  subjectCounts: Record<string, number>
}

function toSelectedQuestionPayload(
  item: BankPoolCandidate | NormalizedBankQuestionInput,
  normExam: string,
  marksOverride?: number,
  negativeOverride?: number
): BankSelectionResult["questions"][number] {
  const normSub = normalizeBankSubject(item.subject)
  const canonicalFmt = normalizeFormatInput(String(item.questionFormat || (item as any).type || "mcq_single"))
  const dbType = formatToDbType(canonicalFmt)
  const diff = (item.difficulty === "easy" || item.difficulty === "hard" ? item.difficulty : "medium") as CanonicalDifficulty

  return {
    id: `qbank_${String((item as any)._id || Math.random().toString(36).slice(2, 10))}`,
    ...(typeof (item as any).questionNumber === "number" ? { questionNumber: (item as any).questionNumber } : {}),
    type: dbType,
    questionFormat: canonicalFmt,
    questionText: item.questionText,
    ...(item.questionImage ? { questionImage: item.questionImage } : {}),
    subject: normSub,
    grade: item.classLevel || "12",
    chapter: item.chapter || normSub,
    ...(item.topic ? { topic: item.topic } : {}),
    difficulty: diff,
    marks: marksOverride || item.marks || 4,
    negativeMark: dbType === "descriptive" ? 0 : negativeOverride ?? item.negativeMark ?? 0,
    options: Array.isArray(item.options) ? item.options : [],
    ...(Array.isArray((item as any).optionImages) && (item as any).optionImages.some(Boolean)
      ? { optionImages: (item as any).optionImages }
      : {}),
    correctAnswer: item.correctAnswer,
    ...(Array.isArray(item.blanks) && item.blanks.length > 0
      ? {
          blanks: item.blanks.map((b, i) => ({
            id: b.id || i + 1,
            label: b.label,
            answer: b.answer,
            alsoAccept: Array.isArray(b.alsoAccept) ? b.alsoAccept : [],
            caseInsensitive: b.caseInsensitive !== false,
          })),
        }
      : {}),
    ...(item.caseInsensitive !== undefined ? { caseInsensitive: item.caseInsensitive } : {}),
    ...(item.modelAnswer ? { modelAnswer: item.modelAnswer } : {}),
    ...(Array.isArray(item.rubric) && item.rubric.length > 0 ? { rubric: item.rubric } : {}),
    ...(item.wordLimit ? { wordLimit: item.wordLimit } : {}),
    explanation: item.explanation || "",
    ...(item.pyqReference ? { pyqReference: item.pyqReference } : item.pyqYear ? { pyqReference: `${normExam.replace("_", " ")} ${item.pyqYear}` } : {}),
    stemHash: item.stemHash,
    fromQuestionBank: true,
  }
}

const AVAILABILITY_CACHE_TTL_MS = 30_000
const ALL_EXAM_SHIFTS_CACHE_TTL_MS = 60_000
const availabilityCache = new Map<string, { value: Record<string, unknown>; expiresAt: number }>()
let cachedExamShiftCounts: { value: Record<string, number>; expiresAt: number } | null = null

export async function executeQuestionBankRequest(
  body: QuestionBankPickRequest,
  scope: { instituteId?: string; studentId?: string }
) {
  await connectDB()
  const normExam = normalizeExamTargetValue(String(body.examTarget || body.exam || "NEET"))
  const subjects = Array.from(
    new Set(
      (Array.isArray(body.subjects) && body.subjects.length > 0
        ? body.subjects
        : Array.isArray(body.slots)
          ? body.slots.map((s) => s.subject)
          : ["Physics"]
      ).map((s) => normalizeBankSubject(s))
    )
  )
  const pyqYears = normalizePyqYears(body.pyqYears || [])
  const bankFilterMode: BankFilterMode =
    body.bankFilterMode === "pyq_only" || body.bankFilterMode === "practice_only"
      ? body.bankFilterMode
      : "all"

  // Restrict strictly to Super Admin uploaded / curated bank items (exclude legacy Hugging Face cached rows)
  const nonHfBankGuard: Record<string, unknown> = {
    uploadedBy: { $not: /^huggingface/i },
    sourceFile: { $not: /^(?:hf:|reja1|saarthiatu|ai_paper_builder)/i },
    pyqReference: { $not: /^Chapter Practice/i },
  }
  const chapterBankGuard: Record<string, unknown> = {
    uploadedBy: { $not: /^huggingface/i },
    sourceFile: { $not: /^(?:hf:|reja1|saarthiatu)/i },
    questionImage: { $not: /^https?:\/\//i },
  }

  const baseFilter: Record<string, unknown> = {
    isActive: true,
    examTargets: normExam,
    subject: { $in: subjects },
    ...chapterBankGuard,
  }

  if (bankFilterMode === "pyq_only") {
    baseFilter.isPYQ = true
  } else if (bankFilterMode === "practice_only") {
    baseFilter.isPYQ = false
  }

  if (
    bankFilterMode !== "practice_only" &&
    pyqYears.length > 0 &&
    !(pyqYears.length === PYQ_YEAR_OPTIONS.length && bankFilterMode === "all")
  ) {
    baseFilter.pyqYear = { $in: pyqYears.map(Number) }
  }

  const chapterList = Array.isArray(body.chapters)
    ? body.chapters.map((c) => String(c).trim()).filter(Boolean)
    : []

  if (body.action === "availability") {
    const cacheKey = [
      normExam,
      [...subjects].sort().join(","),
      [...chapterList].sort().join(","),
      [...pyqYears].sort().join(","),
      bankFilterMode,
    ].join("|")
    const now = Date.now()
    const cachedAvail = availabilityCache.get(cacheKey)
    if (cachedAvail && cachedAvail.expiresAt > now) {
      return cachedAvail.value
    }

    const availFilter = {
      ...baseFilter,
      ...(chapterList.length > 0 ? { chapter: { $in: chapterList } } : {}),
    }
    const examYearBaseFilter: Record<string, unknown> = {
      isActive: true,
      examTargets: normExam,
      subject: { $in: subjects },
      ...chapterBankGuard,
      ...(chapterList.length > 0 ? { chapter: { $in: chapterList } } : {}),
    }
    const shouldFetchAllExamShifts = !cachedExamShiftCounts || cachedExamShiftCounts.expiresAt <= now
    const [agg, yearAgg, chapterAgg, shiftAgg, allExamShiftAgg] = await Promise.all([
      QuestionBankItem.aggregate<{ _id: string; count: number }>([
        { $match: availFilter },
        { $group: { _id: "$subject", count: { $sum: 1 } } },
      ]),
      QuestionBankItem.aggregate<{
        _id: { year: number | null; isPYQ: boolean; subject: string }
        count: number
      }>([
        { $match: examYearBaseFilter },
        { $group: { _id: { year: "$pyqYear", isPYQ: "$isPYQ", subject: "$subject" }, count: { $sum: 1 } } },
      ]),
      QuestionBankItem.aggregate<{ _id: string; count: number }>([
        {
          $match: {
            isActive: true,
            examTargets: normExam,
            subject: { $in: subjects },
            ...chapterBankGuard,
            ...(bankFilterMode === "pyq_only"
              ? { isPYQ: true }
              : bankFilterMode === "practice_only"
                ? { isPYQ: false }
                : {}),
          },
        },
        { $group: { _id: "$chapter", count: { $sum: 1 } } },
      ]),
      QuestionBankItem.aggregate<{
        _id: { year: number | null; ref: string; subject: string }
        count: number
        sourceFile?: string
      }>([
        {
          $match: {
            isActive: true,
            examTargets: normExam,
            isPYQ: true,
            pyqYear: { $ne: null },
            pyqReference: { $nin: ["", null] },
            ...nonHfBankGuard,
          },
        },
        {
          $group: {
            _id: { year: "$pyqYear", ref: "$pyqReference", subject: "$subject" },
            count: { $sum: 1 },
            sourceFile: { $first: "$sourceFile" },
          },
        },
      ]),
      shouldFetchAllExamShifts
        ? QuestionBankItem.aggregate<{
            _id: { exam: string; year: number | null; ref: string }
            sourceFile?: string
          }>([
            {
              $match: {
                isActive: true,
                isPYQ: true,
                pyqYear: { $ne: null },
                pyqReference: { $nin: ["", null] },
                ...nonHfBankGuard,
              },
            },
            { $unwind: "$examTargets" },
            {
              $group: {
                _id: { exam: "$examTargets", year: "$pyqYear", ref: "$pyqReference" },
                sourceFile: { $first: "$sourceFile" },
              },
            },
          ])
        : Promise.resolve(null),
    ])

    const bySubject = Object.fromEntries(agg.map((r) => [r._id, r.count]))
    const totalAvailable = agg.reduce((s, r) => s + r.count, 0)
    const byChapter = Object.fromEntries(chapterAgg.filter((r) => r._id).map((r) => [r._id, r.count]))

    // Build paper/shift options exclusively from Super Admin uploaded Question Bank papers
    const shiftMap = new Map<string, ShiftOptionSummary>()
    for (const sRow of shiftAgg) {
      const yr = Number(sRow._id?.year || 0)
      const rawRef = String(sRow._id?.ref || "").trim()
      if (!doesShiftReferenceBelongToExam(normExam, rawRef, sRow.sourceFile)) continue
      const label = rawRef
      const sub = String(sRow._id?.subject || "").trim()
      if (!yr || !label) continue
      const key = `${yr}::${label.toLowerCase()}`
      let entry = shiftMap.get(key)
      if (!entry) {
        entry = {
          id: `db::${yr}::${label}`,
          year: yr,
          label,
          source: "bank",
          cachedCount: 0,
          approxQuestions: 0,
          subjects: [],
          subjectCounts: {},
        }
        shiftMap.set(key, entry)
      }
      const subCnt = Number(sRow.count || 0)
      entry.cachedCount += subCnt
      entry.approxQuestions = entry.cachedCount
      if (sub) {
        if (!entry.subjects.includes(sub)) entry.subjects.push(sub)
        entry.subjectCounts[sub] = (entry.subjectCounts[sub] || 0) + subCnt
      }
    }

    const shiftOptions = Array.from(shiftMap.values()).sort((a, b) => {
      if (b.year !== a.year) return b.year - a.year
      return a.label.localeCompare(b.label)
    })

    const yearMap = new Map<number, { year: number; total: number; bySubject: Record<string, number> }>()
    let practiceAvailable = 0
    for (const r of yearAgg) {
      const cnt = Number(r.count || 0)
      const yr = typeof r._id?.year === "number" && r._id.year >= 1990 ? r._id.year : null
      if (r._id?.isPYQ && yr !== null) {
        let entry = yearMap.get(yr)
        if (!entry) {
          entry = { year: yr, total: 0, bySubject: {} }
          yearMap.set(yr, entry)
        }
        entry.total += cnt
        const sub = String(r._id.subject || "Physics")
        entry.bySubject[sub] = (entry.bySubject[sub] || 0) + cnt
      } else {
        practiceAvailable += cnt
      }
    }

    const yearDetails = Array.from(yearMap.values()).sort((a, b) => b.year - a.year)

    let examShiftCounts: Record<string, number>
    if (allExamShiftAgg !== null) {
      const examShiftKeySets = new Map<string, Set<string>>()
      for (const row of allExamShiftAgg) {
        const ex = normalizeExamTargetValue(String(row._id?.exam || ""))
        const yr = Number(row._id?.year || 0)
        const rawRef = String(row._id?.ref || "").trim()
        if (!ex || !yr || !rawRef) continue
        if (!doesShiftReferenceBelongToExam(ex, rawRef, row.sourceFile)) continue
        if (!examShiftKeySets.has(ex)) examShiftKeySets.set(ex, new Set())
        examShiftKeySets.get(ex)!.add(`${yr}::${rawRef.toLowerCase()}`)
      }
      examShiftCounts = Object.fromEntries(
        Array.from(examShiftKeySets.entries()).map(([ex, set]) => [ex, set.size])
      )
      cachedExamShiftCounts = { value: examShiftCounts, expiresAt: now + ALL_EXAM_SHIFTS_CACHE_TTL_MS }
    } else {
      examShiftCounts = cachedExamShiftCounts?.value || {}
    }

    const resultPayload = {
      success: true,
      action: "availability",
      totalAvailable,
      bySubject,
      byChapter,
      yearDetails,
      shiftOptions,
      examShiftCounts,
      practiceAvailable,
    }
    if (availabilityCache.size >= 100) {
      const oldestKey = availabilityCache.keys().next().value
      if (oldestKey) availabilityCache.delete(oldestKey)
    }
    availabilityCache.set(cacheKey, { value: resultPayload, expiresAt: now + AVAILABILITY_CACHE_TTL_MS })
    return resultPayload
  }

  // Zero-AI Full Paper / Year Loader (Exclusively Super Admin Uploaded Papers)
  if (body.action === "pick_shift") {
    const reqYear = Number(body.year || 0)
    const targetLabel = String(body.shiftLabel || "").trim()
    const marksOverride = body.marksPerQuestion ? Math.max(1, Number(body.marksPerQuestion)) : undefined
    const negOverride = body.negativeMarks !== undefined ? Math.max(0, Number(body.negativeMarks)) : undefined

    const targetYear = reqYear >= 1999 && reqYear <= 2026 ? reqYear : undefined
    if (targetLabel && !doesShiftReferenceBelongToExam(normExam, targetLabel)) {
      return {
        success: false,
        error: `Selected paper "${targetLabel}" does not belong to ${normExam}.`,
        status: 400,
      }
    }
    const examFullSubjects = getExamAllowedSubjects([normExam])

    const dbQuery: Record<string, unknown> = {
      isActive: true,
      examTargets: normExam,
      isPYQ: true,
      subject: { $in: examFullSubjects },
      ...nonHfBankGuard,
      ...(targetYear ? { pyqYear: targetYear } : {}),
      ...(targetLabel ? { pyqReference: targetLabel } : {}),
    }

    const cachedDocs = (await QuestionBankItem.find(dbQuery)
      .sort({ questionNumber: 1, _id: 1 })
      .limit(300)
      .lean()) as unknown as BankPoolCandidate[]

    if (cachedDocs.length === 0) {
      return {
        success: false,
        error: "No questions found in this uploaded paper yet.",
        status: 404,
      }
    }

    const sortedCached = [...cachedDocs].sort(
      (a, b) => (Number(a.questionNumber) || 9999) - (Number(b.questionNumber) || 9999)
    )
    const mapped = sortedCached.map((d) => toSelectedQuestionPayload(d, normExam, marksOverride, negOverride))
    return {
      success: true,
      action: "pick_shift",
      source: "bank",
      shiftLabel: targetLabel || `${normExam} ${targetYear || ""}`,
      questions: mapped,
    }
  }

  // Zero-AI Multi-Paper Loader with per-paper subject-balanced question counts
  if (body.action === "pick_shifts") {
    const rawShifts = Array.isArray(body.shifts) ? body.shifts : []
    const marksOverride = body.marksPerQuestion ? Math.max(1, Number(body.marksPerQuestion)) : undefined
    const negOverride = body.negativeMarks !== undefined ? Math.max(0, Number(body.negativeMarks)) : undefined
    const examFullSubjects = getExamAllowedSubjects([normExam])

    const normalizedShifts: Array<{
      year?: number
      shiftLabel: string
      count?: number
      subjectCounts?: Record<string, number>
    }> = []
    const seenShiftKeys = new Set<string>()
    for (const s of rawShifts) {
      const shiftLabel = String(s?.shiftLabel || "").trim()
      const yrNum = Number(s?.year || 0)
      const year = yrNum >= 1999 && yrNum <= 2026 ? Math.round(yrNum) : undefined
      if (!shiftLabel && !year) continue
      if (shiftLabel && !doesShiftReferenceBelongToExam(normExam, shiftLabel)) {
        return {
          success: false,
          error: `Selected paper "${shiftLabel}" does not belong to ${normExam}.`,
          status: 400,
        }
      }
      const dedupeKey = `${year || ""}::${shiftLabel}`
      if (seenShiftKeys.has(dedupeKey)) continue
      seenShiftKeys.add(dedupeKey)
      const rawCnt = Number(s?.count)
      let cleanSubjectCounts: Record<string, number> | undefined
      if (s?.subjectCounts && typeof s.subjectCounts === "object") {
        const entries = Object.entries(s.subjectCounts)
          .map(([k, v]) => [String(k).trim(), Math.max(0, Math.floor(Number(v) || 0))] as const)
          .filter(([k]) => Boolean(k))
        if (entries.length > 0) {
          cleanSubjectCounts = Object.fromEntries(entries)
        }
      }
      normalizedShifts.push({
        ...(year ? { year } : {}),
        shiftLabel,
        ...(Number.isFinite(rawCnt) && rawCnt > 0 ? { count: Math.round(rawCnt) } : {}),
        ...(cleanSubjectCounts ? { subjectCounts: cleanSubjectCounts } : {}),
      })
    }

    if (normalizedShifts.length === 0) {
      return {
        success: false,
        error: "Please select at least one uploaded paper to load.",
        status: 400,
      }
    }

    const fetchedSets = await Promise.all(
      normalizedShifts.map(async (s) => {
        const dbQuery: Record<string, unknown> = {
          isActive: true,
          examTargets: normExam,
          isPYQ: true,
          subject: { $in: examFullSubjects },
          ...nonHfBankGuard,
          ...(s.year ? { pyqYear: s.year } : {}),
          ...(s.shiftLabel ? { pyqReference: s.shiftLabel } : {}),
        }
        const docs = (await QuestionBankItem.find(dbQuery)
          .sort({ questionNumber: 1, _id: 1 })
          .limit(300)
          .lean()) as unknown as BankPoolCandidate[]
        const sortedDocs = [...docs].sort(
          (a, b) => (Number(a.questionNumber) || 9999) - (Number(b.questionNumber) || 9999)
        )
        return { shift: s, docs: sortedDocs }
      })
    )

    const seenQuestionKeys = new Set<string>()
    const combinedEntries: Array<{ doc: BankPoolCandidate; paperIdx: number }> = []
    const breakdown: Array<{ year: number | null; shiftLabel: string; availableCount: number; pickedCount: number }> = []

    for (let i = 0; i < fetchedSets.length; i++) {
      const { shift, docs } = fetchedSets[i]
      if (docs.length === 0) continue
      const keyFn = (d: BankPoolCandidate) =>
        String(d.stemHash || normalizeBankStemHash(String(d.questionText || "")))
      const picked = shift.subjectCounts
        ? selectSubjectCountQuestionsFromList(docs, shift.subjectCounts, {
            shuffle: true,
            excludeKeys: seenQuestionKeys,
            keyFn,
          })
        : (() => {
            const desiredCount = shift.count ? Math.min(shift.count, docs.length) : docs.length
            return selectBalancedQuestionsFromList(docs, desiredCount, {
              shuffle: desiredCount < docs.length,
              excludeKeys: seenQuestionKeys,
              keyFn,
            })
          })()
      for (const d of picked) {
        const key = keyFn(d)
        if (key) seenQuestionKeys.add(key)
        combinedEntries.push({ doc: d, paperIdx: i })
      }
      breakdown.push({
        year: shift.year ?? null,
        shiftLabel: shift.shiftLabel || `${normExam} ${shift.year || ""}`.trim(),
        availableCount: docs.length,
        pickedCount: picked.length,
      })
    }

    if (combinedEntries.length === 0) {
      return {
        success: false,
        error: "No questions found in the selected uploaded paper(s).",
        status: 404,
      }
    }

    const SUBJECT_PRIORITY = ["Physics", "Chemistry", "Mathematics", "Biology"]
    const orderedEntries =
      breakdown.length > 1
        ? [...combinedEntries].sort((a, b) => {
            const ia = SUBJECT_PRIORITY.indexOf(normalizeBankSubject(a.doc.subject))
            const ib = SUBJECT_PRIORITY.indexOf(normalizeBankSubject(b.doc.subject))
            if (ia !== ib) {
              if (ia === -1) return 1
              if (ib === -1) return -1
              return ia - ib
            }
            if (a.paperIdx !== b.paperIdx) return a.paperIdx - b.paperIdx
            return (Number(a.doc.questionNumber) || 9999) - (Number(b.doc.questionNumber) || 9999)
          })
        : combinedEntries

    const mapped = orderedEntries.map(({ doc }) =>
      toSelectedQuestionPayload(doc, normExam, marksOverride, negOverride)
    )
    return {
      success: true,
      action: "pick_shifts",
      source: "bank",
      shifts: breakdown,
      shiftLabel:
        breakdown.length === 1
          ? breakdown[0].shiftLabel
          : `${normExam.replace(/_/g, " ")} Combined PYQ (${breakdown.length} Papers)`,
      questions: mapped,
    }
  }

  const slots = Array.isArray(body.slots) ? body.slots.filter((s) => Number(s.count) > 0) : []
  if (slots.length === 0) {
    return {
      success: false,
      error: "No question slots provided for Question Bank selection.",
      status: 400,
    }
  }

  // Gather stemHashes from recent exams in this institute/student to avoid repeating recent questions
  const excludeHashes = new Set<string>(
    (Array.isArray(body.excludeQuestions) ? body.excludeQuestions : [])
      .map((q) => normalizeBankStemHash(String(q || "")))
      .filter(Boolean)
  )

  if (scope.instituteId && mongoose.Types.ObjectId.isValid(scope.instituteId)) {
    const instObjId = new mongoose.Types.ObjectId(scope.instituteId)
    const examMatch: Record<string, unknown> = scope.studentId && mongoose.Types.ObjectId.isValid(scope.studentId)
      ? { studentOwnerId: new mongoose.Types.ObjectId(scope.studentId), isStudentPractice: true }
      : { instituteId: instObjId }

    const recentExams = await Exam.find(examMatch)
      .sort({ createdAt: -1 })
      .limit(12)
      .select("sections.questions.questionText")
      .lean()

    for (const ex of recentExams) {
      for (const sec of (ex as any).sections || []) {
        for (const q of sec?.questions || []) {
          const hash = normalizeBankStemHash(String(q?.questionText || ""))
          if (hash) excludeHashes.add(hash)
        }
      }
    }
  }

  const poolDocs = (await QuestionBankItem.find(baseFilter).lean()) as unknown as BankPoolCandidate[]

  const result = selectQuestionsFromBankPool(poolDocs, {
    examTarget: normExam,
    slots,
    difficulty: String(body.difficulty || "balanced"),
    pyqYears,
    bankFilterMode,
    excludeStemHashes: excludeHashes,
  })

  return {
    success: true,
    action: "pick",
    ...result,
    poolCount: poolDocs.length,
  }
}

export async function insertNormalizedBankItems(params: {
  items: NormalizedBankQuestionInput[]
  uploadedBy?: string
  upgradeExisting?: boolean
}): Promise<{ insertedCount: number; skippedDuplicates: number; totalValid: number }> {
  await connectDB()

  const batchUnique: NormalizedBankQuestionInput[] = []
  const seenBatchHashes = new Set<string>()
  for (const q of params.items) {
    if (!q.stemHash || seenBatchHashes.has(q.stemHash)) continue
    seenBatchHashes.add(q.stemHash)
    batchUnique.push(q)
  }

  if (batchUnique.length === 0) {
    return { insertedCount: 0, skippedDuplicates: params.items.length, totalValid: params.items.length }
  }

  const existingDocs = await QuestionBankItem.find({
    stemHash: { $in: batchUnique.map((q) => q.stemHash) },
  })
    .select("stemHash")
    .lean()
  const existingSet = new Set(existingDocs.map((d) => String(d.stemHash)))

  const docsToInsert = batchUnique
    .filter((q) => !existingSet.has(q.stemHash))
    .map((q) => ({
      ...(q.questionNumber !== undefined ? { questionNumber: q.questionNumber } : {}),
      examTargets: q.examTargets,
      subject: q.subject,
      classLevel: q.classLevel,
      chapter: q.chapter,
      topic: q.topic,
      isPYQ: q.isPYQ,
      pyqYear: q.pyqYear,
      pyqReference: q.pyqReference,
      questionFormat: q.questionFormat,
      type: q.type,
      difficulty: q.difficulty,
      questionText: q.questionText,
      ...(q.questionImage ? { questionImage: q.questionImage } : {}),
      options: q.options,
      ...(Array.isArray(q.optionImages) && q.optionImages.some(Boolean) ? { optionImages: q.optionImages } : {}),
      correctAnswer: q.correctAnswer,
      ...(Array.isArray(q.blanks) && q.blanks.length > 0 ? { blanks: q.blanks } : {}),
      explanation: q.explanation,
      marks: q.marks,
      negativeMark: q.negativeMark,
      stemHash: q.stemHash,
      sourceFile: q.sourceFile,
      uploadedBy: params.uploadedBy || "super_admin",
      isActive: true,
    }))

  let insertedCount = 0
  if (docsToInsert.length > 0) {
    try {
      const res = await QuestionBankItem.insertMany(docsToInsert, { ordered: false })
      insertedCount = res.length
    } catch (insertErr: any) {
      insertedCount = Number(insertErr?.insertedDocs?.length || 0)
      if (insertedCount === 0 && !insertErr?.writeErrors) throw insertErr
    }
  }

  if (params.upgradeExisting) {
    const existingToUpgrade = batchUnique.filter((q) => existingSet.has(q.stemHash))
    if (existingToUpgrade.length > 0) {
      const bulkOps = existingToUpgrade.map((q) => ({
        updateOne: {
          filter: { stemHash: q.stemHash },
          update: {
            $set: {
              ...(q.questionNumber !== undefined ? { questionNumber: q.questionNumber } : {}),
              pyqReference: q.pyqReference,
              ...(q.questionImage ? { questionImage: q.questionImage } : {}),
              ...(Array.isArray(q.optionImages) && q.optionImages.some(Boolean)
                ? { optionImages: q.optionImages }
                : {}),
            },
          },
        },
      }))
      try {
        await QuestionBankItem.bulkWrite(bulkOps, { ordered: false })
      } catch (err) {
        console.warn("[QuestionBank] Non-fatal bulk upgrade warning:", err)
      }
    }
  }

  return {
    insertedCount,
    skippedDuplicates: Math.max(0, params.items.length - insertedCount),
    totalValid: params.items.length,
  }
}

