import mongoose from "mongoose"
import connectDB from "@/lib/mongodb"
import QuestionBankItem from "@/models/QuestionBankItem"
import Exam from "@/models/Exam"
import { formatToDbType, normalizeFormatInput, type CanonicalDifficulty } from "@/lib/ai/canonicalSchema"
import { getHfCatalogEntriesForExam, HF_SHIFT_CATALOG } from "@/lib/hfShiftCatalog"
import { fetchHfChapterSupply, fetchHfShiftQuestions } from "@/lib/huggingFaceImporter"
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

export interface QuestionBankPickRequest {
  action?: "pick" | "availability" | "pick_shift"
  exam?: string
  examTarget?: string
  subjects?: string[]
  chapters?: string[]
  difficulty?: string
  pyqYears?: string[]
  bankFilterMode?: BankFilterMode
  slots?: BankPlannedSlot[]
  excludeQuestions?: string[]
  autoSyncHuggingFace?: boolean
  year?: number
  shiftLabel?: string
  hfEntryId?: string
  marksPerQuestion?: number
  negativeMarks?: number
}

export interface ShiftOptionSummary {
  id: string
  year: number
  label: string
  source: "bank" | "huggingface" | "both"
  cachedCount: number
  approxQuestions: number
  subjects: string[]
  hfEntryId?: string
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

  // Chapter-wise strict text guard skips watermarked screenshots & image-only items;
  // Full Question Paper guard strictly skips watermarked screenshots (Reja1) & synthetic AI/chapter sets
  const fullPaperCleanGuard: Record<string, unknown> = {
    sourceFile: { $not: /(?:reja1|ai_paper_builder)/i },
    pyqReference: { $not: /^Chapter Practice/i },
  }
  const textOnlyCacheGuard: Record<string, unknown> = {
    sourceFile: { $not: /reja1/i },
    questionImage: { $not: /^https?:\/\//i },
  }

  const baseFilter: Record<string, unknown> = {
    isActive: true,
    examTargets: normExam,
    subject: { $in: subjects },
    ...textOnlyCacheGuard,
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
    const availFilter = {
      ...baseFilter,
      ...(chapterList.length > 0 ? { chapter: { $in: chapterList } } : {}),
    }
    const examYearBaseFilter: Record<string, unknown> = {
      isActive: true,
      examTargets: normExam,
      subject: { $in: subjects },
      ...textOnlyCacheGuard,
      ...(chapterList.length > 0 ? { chapter: { $in: chapterList } } : {}),
    }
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
            ...textOnlyCacheGuard,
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
            ...fullPaperCleanGuard,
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
      QuestionBankItem.aggregate<{
        _id: { exam: string; year: number | null; ref: string }
        sourceFile?: string
      }>([
        {
          $match: {
            isActive: true,
            isPYQ: true,
            pyqYear: { $ne: null },
            pyqReference: { $nin: ["", null] },
            ...fullPaperCleanGuard,
          },
        },
        { $unwind: "$examTargets" },
        {
          $group: {
            _id: { exam: "$examTargets", year: "$pyqYear", ref: "$pyqReference" },
            sourceFile: { $first: "$sourceFile" },
          },
        },
      ]),
    ])

    const bySubject = Object.fromEntries(agg.map((r) => [r._id, r.count]))
    const totalAvailable = agg.reduce((s, r) => s + r.count, 0)
    const byChapter = Object.fromEntries(chapterAgg.filter((r) => r._id).map((r) => [r._id, r.count]))

    const canonicalizeShiftLabel = (exam: string, ref: string): string => {
      const clean = String(ref || "").trim()
      if (exam === "NEET") {
        if (/^re-?neet\s*\(ug\)\s*2026\s*\(paper\s*code/i.test(clean)) return "Re-NEET (UG) 2026 — Official Paper"
        if (/^neet\s*\(ug\)\s*2026\s*\(paper\s*code/i.test(clean)) return "NEET (UG) 2026 — Official Paper"
        if (/^neet\s*\(ug\)\s*2025\s*\(paper\s*code/i.test(clean)) return "NEET (UG) 2025 — Official Paper"
      }
      return clean
    }

    // Merge saved DB shifts with verified Hugging Face catalog papers
    const shiftMap = new Map<string, ShiftOptionSummary>()
    for (const sRow of shiftAgg) {
      const yr = Number(sRow._id?.year || 0)
      const rawRef = String(sRow._id?.ref || "")
      if (!doesShiftReferenceBelongToExam(normExam, rawRef, sRow.sourceFile)) continue
      const label = canonicalizeShiftLabel(normExam, rawRef)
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
        }
        shiftMap.set(key, entry)
      }
      entry.cachedCount += Number(sRow.count || 0)
      entry.approxQuestions = entry.cachedCount
      if (sub && !entry.subjects.includes(sub)) entry.subjects.push(sub)
    }

    for (const hfEntry of getHfCatalogEntriesForExam(normExam)) {
      const key = `${hfEntry.year}::${hfEntry.label.toLowerCase()}`
      const existing = shiftMap.get(key)
      if (existing) {
        existing.source = "both"
        existing.hfEntryId = hfEntry.id
        if (existing.approxQuestions < hfEntry.approxQuestions) {
          existing.approxQuestions = hfEntry.approxQuestions
        }
      } else {
        shiftMap.set(key, {
          id: hfEntry.id,
          year: hfEntry.year,
          label: hfEntry.label,
          source: "huggingface",
          cachedCount: 0,
          approxQuestions: hfEntry.approxQuestions,
          subjects: hfEntry.subjects,
          hfEntryId: hfEntry.id,
        })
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

    const examShiftKeySets = new Map<string, Set<string>>()
    for (const row of allExamShiftAgg) {
      const ex = normalizeExamTargetValue(String(row._id?.exam || ""))
      const yr = Number(row._id?.year || 0)
      const rawRef = String(row._id?.ref || "")
      if (!ex || !yr || !rawRef) continue
      if (!doesShiftReferenceBelongToExam(ex, rawRef, row.sourceFile)) continue
      const label = canonicalizeShiftLabel(ex, rawRef).toLowerCase()
      if (!label) continue
      if (!examShiftKeySets.has(ex)) examShiftKeySets.set(ex, new Set())
      examShiftKeySets.get(ex)!.add(`${yr}::${label}`)
    }
    for (const hf of HF_SHIFT_CATALOG) {
      if (!examShiftKeySets.has(hf.examTarget)) examShiftKeySets.set(hf.examTarget, new Set())
      examShiftKeySets.get(hf.examTarget)!.add(`${hf.year}::${hf.label.toLowerCase()}`)
    }
    const examShiftCounts = Object.fromEntries(
      Array.from(examShiftKeySets.entries()).map(([ex, set]) => [ex, set.size])
    )

    return {
      success: true,
      action: "availability",
      totalAvailable,
      bySubject,
      byChapter,
      yearDetails,
      shiftOptions,
      examShiftCounts,
      hfSupportedForChapters: ["JEE_MAIN", "JEE_ADVANCED", "NEET", "MHT_CET", "CBSE_BOARD"].includes(normExam),
      practiceAvailable,
    }
  }

  // Zero-AI Full Shift / Year Paper Loader (All course subjects, exact paper order & exact question count)
  if (body.action === "pick_shift") {
    const reqYear = Number(body.year || 0)
    const shiftLabel = String(body.shiftLabel || "").trim()
    const hfEntryId = String(body.hfEntryId || "").trim()
    const marksOverride = body.marksPerQuestion ? Math.max(1, Number(body.marksPerQuestion)) : undefined
    const negOverride = body.negativeMarks !== undefined ? Math.max(0, Number(body.negativeMarks)) : undefined

    const hfEntry =
      (hfEntryId ? HF_SHIFT_CATALOG.find((e) => e.id === hfEntryId) : undefined) ||
      HF_SHIFT_CATALOG.find(
        (e) =>
          e.examTarget === normExam &&
          (!reqYear || e.year === reqYear) &&
          shiftLabel &&
          e.label.toLowerCase() === shiftLabel.toLowerCase()
      )

    const targetLabel = hfEntry?.label || shiftLabel
    const targetYear = hfEntry?.year || (reqYear >= 1999 && reqYear <= 2026 ? reqYear : undefined)
    if (targetLabel && !doesShiftReferenceBelongToExam(normExam, targetLabel)) {
      return {
        success: false,
        error: `Selected paper "${targetLabel}" does not belong to ${normExam}.`,
        status: 400,
      }
    }
    // Always load all official subjects of this exam paper (never truncated to UI's active tab)
    const examFullSubjects = getExamAllowedSubjects([normExam])

    const dbQuery: Record<string, unknown> = {
      isActive: true,
      examTargets: normExam,
      isPYQ: true,
      subject: { $in: examFullSubjects },
      ...fullPaperCleanGuard,
      ...(targetYear ? { pyqYear: targetYear } : {}),
      ...(targetLabel ? { pyqReference: targetLabel } : {}),
    }

    const cachedDocs = (await QuestionBankItem.find(dbQuery)
      .sort({ questionNumber: 1, _id: 1 })
      .limit(300)
      .lean()) as unknown as BankPoolCandidate[]

    const minExpectedFull = hfEntry ? Math.max(20, hfEntry.approxQuestions - 2) : 5
    const cachedAllNumbered =
      cachedDocs.length > 0 && cachedDocs.every((d) => typeof d.questionNumber === "number")

    if ((cachedDocs.length >= minExpectedFull && cachedAllNumbered) || (!hfEntry && cachedDocs.length >= 5)) {
      const sortedCached = [...cachedDocs].sort(
        (a, b) => (Number(a.questionNumber) || 9999) - (Number(b.questionNumber) || 9999)
      )
      const mapped = sortedCached.map((d) => toSelectedQuestionPayload(d, normExam, marksOverride, negOverride))
      if (mapped.length === 0) {
        return {
          success: false,
          error: "No questions found in this paper/shift.",
          status: 404,
        }
      }
      return {
        success: true,
        action: "pick_shift",
        source: "bank_cache",
        shiftLabel: targetLabel || `${normExam} ${targetYear || ""}`,
        questions: mapped,
      }
    }

    if (!hfEntry) {
      return {
        success: false,
        error: "No questions found in this paper/shift.",
        status: 404,
      }
    }

    const hfRes = await fetchHfShiftQuestions({ entry: hfEntry })
    const cacheTarget = hfRes.allSplitItems.length > 0 ? hfRes.allSplitItems : hfRes.matchedItems
    let cachedAdded = 0
    if (cacheTarget.length > 0) {
      const saveInfo = await insertNormalizedBankItems({
        items: cacheTarget,
        uploadedBy: "huggingface_shift_sync",
        upgradeExisting: true,
      })
      cachedAdded = saveInfo.insertedCount
    }

    const subjectSet = new Set(examFullSubjects)
    const filteredMatched = hfRes.matchedItems
      .filter((it) => subjectSet.has(normalizeBankSubject(it.subject)))
      .sort((a, b) => (Number(a.questionNumber) || 9999) - (Number(b.questionNumber) || 9999))

    if (filteredMatched.length === 0) {
      return {
        success: false,
        error: `No questions found in "${hfEntry.label}".`,
        status: 404,
      }
    }

    return {
      success: true,
      action: "pick_shift",
      source: "huggingface_live",
      shiftLabel: hfEntry.label,
      cachedAdded,
      questions: filteredMatched.map((d) => toSelectedQuestionPayload(d, normExam, marksOverride, negOverride)),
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

  let poolDocs = (await QuestionBankItem.find(baseFilter).lean()) as unknown as BankPoolCandidate[]

  let result = selectQuestionsFromBankPool(poolDocs, {
    examTarget: normExam,
    slots,
    difficulty: String(body.difficulty || "balanced"),
    pyqYears,
    bankFilterMode,
    excludeStemHashes: excludeHashes,
  })

  // Optional Zero-AI Hugging Face live supply when Bank falls short on chapter-wise selections
  let hfSyncedCount = 0
  if (
    body.autoSyncHuggingFace &&
    result.shortfalls.length > 0 &&
    ["JEE_MAIN", "JEE_ADVANCED", "NEET", "MHT_CET", "CBSE_BOARD"].includes(normExam)
  ) {
    const chaptersBySub = new Map<string, Set<string>>()
    const neededBySub = new Map<string, number>()
    for (const sf of result.shortfalls) {
      const sub = normalizeBankSubject(sf.subject)
      if (!chaptersBySub.has(sub)) chaptersBySub.set(sub, new Set())
      sf.chapters.forEach((c) => chaptersBySub.get(sub)!.add(c))
      neededBySub.set(sub, (neededBySub.get(sub) || 0) + Math.max(0, Number(sf.missing) || 0))
    }

    const supplyBatches = await Promise.all(
      Array.from(chaptersBySub.entries()).map(([sub, chSet]) =>
        fetchHfChapterSupply({
          examTarget: normExam,
          subject: sub,
          chapters: Array.from(chSet),
          neededCount: neededBySub.get(sub) || 25,
        })
      )
    )
    const allSupplied = supplyBatches.flat()
    if (allSupplied.length > 0) {
      const saveInfo = await insertNormalizedBankItems({
        items: allSupplied,
        uploadedBy: "huggingface_chapter_sync",
      })
      hfSyncedCount = saveInfo.insertedCount
      poolDocs = (await QuestionBankItem.find(baseFilter).lean()) as unknown as BankPoolCandidate[]
      result = selectQuestionsFromBankPool(poolDocs, {
        examTarget: normExam,
        slots,
        difficulty: String(body.difficulty || "balanced"),
        pyqYears,
        bankFilterMode,
        excludeStemHashes: excludeHashes,
      })
    }
  }

  return {
    success: true,
    action: "pick",
    ...result,
    poolCount: poolDocs.length,
    hfSyncedCount,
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

