import { NextResponse } from "next/server"
import connectDB from "@/lib/mongodb"
import { getSession } from "@/lib/auth"
import QuestionBankItem from "@/models/QuestionBankItem"
import {
  normalizeBankStemHash,
  normalizeImportedBankItem,
  normalizeExamTargetValue,
  normalizeExamTargetsList,
  normalizeBankSubject,
  resolveBankChapter,
} from "@/lib/questionBank"
import { insertNormalizedBankItems } from "@/lib/questionBankService"

async function assertSuperAdmin(req: Request) {
  const session = await getSession(req)
  const isSuperAdmin = Boolean(session && !session.instituteId && (session.role === "super_admin" || session.role === "admin"))
  if (!session) {
    return { ok: false as const, status: 401, error: "Unauthorized" }
  }
  if (!isSuperAdmin) {
    return { ok: false as const, status: 403, error: "Only Super Admin can manage the global Question Bank." }
  }
  return { ok: true as const, session }
}

export async function GET(req: Request) {
  try {
    const auth = await assertSuperAdmin(req)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    await connectDB()
    const { searchParams } = new URL(req.url)
    const exam = searchParams.get("exam") || ""
    const subject = searchParams.get("subject") || ""
    const classLevel = searchParams.get("classLevel") || ""
    const chapter = searchParams.get("chapter") || ""
    const pyqYear = searchParams.get("pyqYear") || ""
    const pyqReference = (searchParams.get("pyqReference") || "").trim()
    const sourceFilter = searchParams.get("source") || "all" // all | pyq | practice
    const format = searchParams.get("format") || ""
    const difficulty = searchParams.get("difficulty") || ""
    const search = (searchParams.get("search") || "").trim()
    const page = Math.max(1, Number(searchParams.get("page")) || 1)
    const maxLimit = pyqReference ? 300 : 100
    const defaultLimit = pyqReference ? 300 : 25
    const limit = Math.min(maxLimit, Math.max(10, Number(searchParams.get("limit")) || defaultLimit))

    const nonHfGuard: Record<string, unknown> = {
      uploadedBy: { $not: /^huggingface/i },
      sourceFile: { $not: /^(?:hf:|reja1|saarthiatu)/i },
    }
    const baseActiveMatch: Record<string, unknown> = { isActive: true, ...nonHfGuard }

    const filter: Record<string, unknown> = { ...baseActiveMatch }
    if (exam) filter.examTargets = normalizeExamTargetValue(exam)
    if (subject) filter.subject = normalizeBankSubject(subject)
    if (classLevel === "11" || classLevel === "12") filter.classLevel = classLevel
    if (chapter) filter.chapter = chapter
    if (pyqYear) filter.pyqYear = Number(pyqYear)
    if (pyqReference) filter.pyqReference = pyqReference
    if (sourceFilter === "pyq") filter.isPYQ = true
    if (sourceFilter === "practice") filter.isPYQ = false
    if (format) filter.questionFormat = format
    if (difficulty && ["easy", "medium", "hard"].includes(difficulty)) filter.difficulty = difficulty
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      filter.$or = [
        { questionText: { $regex: escaped, $options: "i" } },
        { chapter: { $regex: escaped, $options: "i" } },
        { pyqReference: { $regex: escaped, $options: "i" } },
        { topic: { $regex: escaped, $options: "i" } },
      ]
    }

    const [
      items,
      filteredTotal,
      totalAll,
      pyqTotal,
      legacyHfCount,
      bySubjectAgg,
      byExamAgg,
      byYearAgg,
      matrixAgg,
      chapterAgg,
      uploadedPapersAgg,
    ] = await Promise.all([
      QuestionBankItem.find(filter)
        .sort({ questionNumber: 1, updatedAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      QuestionBankItem.countDocuments(filter),
      QuestionBankItem.countDocuments(baseActiveMatch),
      QuestionBankItem.countDocuments({ ...baseActiveMatch, isPYQ: true }),
      QuestionBankItem.countDocuments({
        $or: [
          { uploadedBy: /^huggingface/i },
          { sourceFile: /^(?:hf:|reja1|saarthiatu)/i },
        ],
      }),
      QuestionBankItem.aggregate<{ _id: string; count: number }>([
        { $match: baseActiveMatch },
        { $group: { _id: "$subject", count: { $sum: 1 } } },
      ]),
      QuestionBankItem.aggregate<{ _id: string; count: number }>([
        { $match: baseActiveMatch },
        { $unwind: "$examTargets" },
        { $group: { _id: "$examTargets", count: { $sum: 1 } } },
      ]),
      QuestionBankItem.aggregate<{ _id: number; count: number }>([
        { $match: { ...baseActiveMatch, pyqYear: { $ne: null } } },
        { $group: { _id: "$pyqYear", count: { $sum: 1 } } },
        { $sort: { _id: -1 } },
      ]),
      QuestionBankItem.aggregate<{
        _id: { exam: string; year: number | null; isPYQ: boolean; subject: string }
        count: number
      }>([
        { $match: baseActiveMatch },
        { $unwind: "$examTargets" },
        {
          $group: {
            _id: {
              exam: "$examTargets",
              year: "$pyqYear",
              isPYQ: "$isPYQ",
              subject: "$subject",
            },
            count: { $sum: 1 },
          },
        },
      ]),
      QuestionBankItem.aggregate<{
        _id: { subject: string; chapter: string; exam: string }
        count: number
      }>([
        { $match: baseActiveMatch },
        { $unwind: "$examTargets" },
        {
          $group: {
            _id: {
              subject: "$subject",
              chapter: "$chapter",
              exam: "$examTargets",
            },
            count: { $sum: 1 },
          },
        },
      ]),
      QuestionBankItem.aggregate<{
        _id: { ref: string; year: number | null; subject: string }
        count: number
        examsRaw: string[][]
        sourceFile?: string
        createdAt?: Date
        updatedAt?: Date
      }>([
        {
          $match: {
            ...baseActiveMatch,
            isPYQ: true,
            pyqReference: { $nin: ["", null] },
          },
        },
        {
          $group: {
            _id: { ref: "$pyqReference", year: "$pyqYear", subject: "$subject" },
            count: { $sum: 1 },
            examsRaw: { $push: "$examTargets" },
            sourceFile: { $first: "$sourceFile" },
            createdAt: { $min: "$createdAt" },
            updatedAt: { $max: "$updatedAt" },
          },
        },
        { $sort: { "_id.year": -1, updatedAt: -1 } },
      ]),
    ])

    const examYearMap = new Map<
      string,
      {
        exam: string
        total: number
        pyqTotal: number
        practiceTotal: number
        bySubject: Record<string, number>
        yearsMap: Map<number, { year: number; total: number; bySubject: Record<string, number> }>
      }
    >()

    for (const row of matrixAgg) {
      const examId = normalizeExamTargetValue(String(row._id?.exam || "NEET"))
      const subjectName = String(row._id?.subject || "Physics")
      const yr = typeof row._id?.year === "number" && row._id.year >= 1990 ? row._id.year : null
      const isPyqRow = Boolean(row._id?.isPYQ) && yr !== null
      const cnt = Number(row.count || 0)

      let entry = examYearMap.get(examId)
      if (!entry) {
        entry = {
          exam: examId,
          total: 0,
          pyqTotal: 0,
          practiceTotal: 0,
          bySubject: {},
          yearsMap: new Map(),
        }
        examYearMap.set(examId, entry)
      }

      entry.total += cnt
      entry.bySubject[subjectName] = (entry.bySubject[subjectName] || 0) + cnt
      if (isPyqRow && yr !== null) {
        entry.pyqTotal += cnt
        let yrEntry = entry.yearsMap.get(yr)
        if (!yrEntry) {
          yrEntry = { year: yr, total: 0, bySubject: {} }
          entry.yearsMap.set(yr, yrEntry)
        }
        yrEntry.total += cnt
        yrEntry.bySubject[subjectName] = (yrEntry.bySubject[subjectName] || 0) + cnt
      } else {
        entry.practiceTotal += cnt
      }
    }

    const examYearSets = Object.fromEntries(
      Array.from(examYearMap.entries()).map(([examId, val]) => [
        examId,
        {
          exam: examId,
          total: val.total,
          pyqTotal: val.pyqTotal,
          practiceTotal: val.practiceTotal,
          bySubject: val.bySubject,
          years: Array.from(val.yearsMap.values()).sort((a, b) => b.year - a.year),
        },
      ])
    )

    const chapterCounts: Record<
      string,
      { total: number; practiceCount: number; pyqCount: number; byExam: Record<string, number> }
    > = {}
    for (const cRow of chapterAgg) {
      const chName = String(cRow._id?.chapter || "").trim()
      const exId = normalizeExamTargetValue(String(cRow._id?.exam || "NEET"))
      if (!chName) continue
      if (!chapterCounts[chName]) {
        chapterCounts[chName] = { total: 0, practiceCount: 0, pyqCount: 0, byExam: {} }
      }
      const cnt = Number(cRow.count || 0)
      chapterCounts[chName].byExam[exId] = (chapterCounts[chName].byExam[exId] || 0) + cnt
      chapterCounts[chName].total += cnt
    }

    // Also compute unique (un-unwound) chapter totals & Practice/PYQ breakdown cleanly
    const uniqueChapterAgg = await QuestionBankItem.aggregate<{
      _id: { chapter: string; isPYQ: boolean }
      count: number
    }>([
      { $match: baseActiveMatch },
      { $group: { _id: { chapter: "$chapter", isPYQ: "$isPYQ" }, count: { $sum: 1 } } },
    ])
    for (const u of uniqueChapterAgg) {
      const chName = String(u._id?.chapter || "").trim()
      if (!chName) continue
      const cnt = Number(u.count || 0)
      const isPyqFlag = Boolean(u._id?.isPYQ)
      if (!chapterCounts[chName]) {
        chapterCounts[chName] = { total: 0, practiceCount: 0, pyqCount: 0, byExam: {} }
      } else if (chapterCounts[chName].practiceCount === 0 && chapterCounts[chName].pyqCount === 0) {
        chapterCounts[chName].total = 0
      }
      if (isPyqFlag) chapterCounts[chName].pyqCount += cnt
      else chapterCounts[chName].practiceCount += cnt
      chapterCounts[chName].total = chapterCounts[chName].practiceCount + chapterCounts[chName].pyqCount
    }

    const paperGroupsMap = new Map<
      string,
      {
        pyqReference: string
        pyqYear: number | null
        count: number
        subjects: string[]
        subjectCounts: Record<string, number>
        examTargets: string[]
        sourceFile: string
        createdAt: string | null
        updatedAt: string | null
      }
    >()

    for (const p of uploadedPapersAgg as any[]) {
      const ref = String(p._id?.ref || "").trim()
      const yr = typeof p._id?.year === "number" ? p._id.year : null
      const sub = String(p._id?.subject || "").trim()
      if (!ref) continue
      const key = `${ref.toLowerCase()}::${yr ?? "none"}`
      let group = paperGroupsMap.get(key)
      if (!group) {
        group = {
          pyqReference: ref,
          pyqYear: yr,
          count: 0,
          subjects: [],
          subjectCounts: {},
          examTargets: [],
          sourceFile: p.sourceFile || "",
          createdAt: p.createdAt ? new Date(p.createdAt).toISOString() : null,
          updatedAt: p.updatedAt ? new Date(p.updatedAt).toISOString() : null,
        }
        paperGroupsMap.set(key, group)
      }
      const cnt = Number(p.count || 0)
      group.count += cnt
      if (sub) {
        if (!group.subjects.includes(sub)) group.subjects.push(sub)
        group.subjectCounts[sub] = (group.subjectCounts[sub] || 0) + cnt
      }
      const flatExams = (Array.isArray(p.examsRaw) ? p.examsRaw.flat() : [])
        .map((e: unknown) => normalizeExamTargetValue(String(e || "")))
        .filter(Boolean)
      for (const ex of flatExams) {
        if (!group.examTargets.includes(ex)) group.examTargets.push(ex)
      }
      if (!group.sourceFile && p.sourceFile) group.sourceFile = String(p.sourceFile)
      if (p.updatedAt && (!group.updatedAt || new Date(p.updatedAt) > new Date(group.updatedAt))) {
        group.updatedAt = new Date(p.updatedAt).toISOString()
      }
      if (p.createdAt && (!group.createdAt || new Date(p.createdAt) < new Date(group.createdAt))) {
        group.createdAt = new Date(p.createdAt).toISOString()
      }
    }

    const uploadedPapers = Array.from(paperGroupsMap.values()).sort((a, b) => {
      const yDiff = Number(b.pyqYear || 0) - Number(a.pyqYear || 0)
      if (yDiff !== 0) return yDiff
      return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
    })

    return NextResponse.json({
      success: true,
      items,
      pagination: {
        page,
        limit,
        total: filteredTotal,
        totalPages: Math.max(1, Math.ceil(filteredTotal / limit)),
      },
      stats: {
        totalAll,
        pyqTotal,
        practiceTotal: Math.max(0, totalAll - pyqTotal),
        legacyHfCount,
        bySubject: Object.fromEntries(bySubjectAgg.map((r) => [r._id, r.count])),
        byExam: Object.fromEntries(byExamAgg.map((r) => [r._id, r.count])),
        byYear: byYearAgg.map((r) => ({ year: r._id, count: r.count })),
        examYearSets,
        chapterCounts,
        uploadedPapers,
      },
    })
  } catch (err: any) {
    console.error("[QuestionBank][GET] Error:", err)
    return NextResponse.json({ error: err?.message || "Failed to fetch Question Bank" }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const auth = await assertSuperAdmin(req)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    await connectDB()
    const body = await req.json()
    const rawItems: Record<string, unknown>[] = Array.isArray(body?.questions)
      ? body.questions
      : body?.question && typeof body.question === "object"
        ? [body.question]
        : []

    if (rawItems.length === 0) {
      return NextResponse.json({ error: "No questions provided to save." }, { status: 400 })
    }

    const rawDefaultSub = String(body?.defaults?.subject || body?.subject || "Physics").trim()
    const rawDefaultRef = String(body?.defaults?.pyqReference || body?.pyqReference || "").trim()
    const defaults = {
      examTargets: normalizeExamTargetsList(body?.defaults?.examTargets || body?.examTargets || ["NEET"]),
      subject: rawDefaultSub.toUpperCase() === "AUTO" ? "AUTO" : normalizeBankSubject(rawDefaultSub),
      classLevel: body?.defaults?.classLevel ? String(body.defaults.classLevel) : undefined,
      chapter: body?.defaults?.chapter ? String(body.defaults.chapter) : undefined,
      lockChapter: Boolean(body?.defaults?.lockChapter || body?.defaults?.chapter),
      isPYQ: body?.defaults?.isPYQ !== undefined ? Boolean(body.defaults.isPYQ) : undefined,
      pyqYear: body?.defaults?.pyqYear ? Number(body.defaults.pyqYear) : null,
      ...(rawDefaultRef ? { pyqReference: rawDefaultRef } : {}),
      sourceFile: body?.sourceFile ? String(body.sourceFile) : undefined,
      preferItemMetadata: Boolean(body?.preferItemMetadata || body?.defaults?.preferItemMetadata),
    }

    const normalized = rawItems
      .map((item) => normalizeImportedBankItem(item, defaults))
      .filter((x): x is NonNullable<typeof x> => x !== null)

    if (normalized.length === 0) {
      return NextResponse.json({ error: "No valid questions found after normalization." }, { status: 400 })
    }

    const { insertedCount, skippedDuplicates } = await insertNormalizedBankItems({
      items: normalized,
      uploadedBy: String(auth.session.id || auth.session.email || "super_admin"),
    })
    return NextResponse.json({
      success: true,
      insertedCount,
      skippedDuplicates,
      totalSubmitted: rawItems.length,
    })
  } catch (err: any) {
    console.error("[QuestionBank][POST] Error:", err)
    return NextResponse.json({ error: err?.message || "Failed to save Question Bank items" }, { status: 500 })
  }
}

export async function PUT(req: Request) {
  try {
    const auth = await assertSuperAdmin(req)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    await connectDB()
    const body = await req.json()
    const id = String(body?.id || "").trim()
    if (!id) {
      return NextResponse.json({ error: "Question id is required" }, { status: 400 })
    }

    const existing = await QuestionBankItem.findById(id)
    if (!existing) {
      return NextResponse.json({ error: "Question not found" }, { status: 404 })
    }

    const nextText = String(body?.questionText ?? existing.questionText).trim()
    const nextSubject = normalizeBankSubject(String(body?.subject ?? existing.subject))
    const resolvedCh = resolveBankChapter(
      String(body?.chapter ?? existing.chapter),
      nextSubject,
      undefined,
      body?.classLevel ? String(body.classLevel) : existing.classLevel
    )
    const nextYear =
      body?.pyqYear === null || body?.pyqYear === ""
        ? null
        : Number.isFinite(Number(body?.pyqYear)) && Number(body.pyqYear) >= 1999 && Number(body.pyqYear) <= 2026
          ? Math.round(Number(body.pyqYear))
          : existing.pyqYear ?? null
    const nextExamTargets = body?.examTargets
      ? normalizeExamTargetsList(body.examTargets)
      : existing.examTargets
    const nextIsPYQ = body?.isPYQ !== undefined ? Boolean(body.isPYQ) : existing.isPYQ

    existing.questionText = nextText
    existing.stemHash = normalizeBankStemHash(nextText)
    existing.subject = nextSubject
    existing.chapter = resolvedCh.chapter
    existing.classLevel = body?.classLevel === "11" || body?.classLevel === "12" ? body.classLevel : resolvedCh.classLevel
    existing.examTargets = nextExamTargets
    existing.isPYQ = nextIsPYQ
    existing.pyqYear = nextIsPYQ ? nextYear : null
    existing.pyqReference = String(
      body?.pyqReference ??
        (nextIsPYQ && nextYear ? `${nextExamTargets[0].replace("_", " ")} ${nextYear}` : nextIsPYQ ? "PYQ" : "")
    ).trim()
    if (body?.questionFormat) existing.questionFormat = String(body.questionFormat)
    if (body?.type) existing.type = String(body.type)
    if (body?.difficulty && ["easy", "medium", "hard"].includes(body.difficulty)) {
      existing.difficulty = body.difficulty
    }
    if (Array.isArray(body?.options)) {
      existing.options = body.options.map((o: unknown) => String(o ?? "").trim()).filter(Boolean)
    }
    if (Array.isArray(body?.optionImages)) {
      existing.optionImages = body.optionImages.map((u: unknown) => String(u ?? "").trim())
    }
    if (body?.correctAnswer !== undefined) {
      existing.correctAnswer = body.correctAnswer
      existing.markModified("correctAnswer")
    }
    if (body?.explanation !== undefined) existing.explanation = String(body.explanation || "")
    if (body?.questionImage !== undefined) existing.questionImage = String(body.questionImage || "").trim() || undefined
    if (body?.marks !== undefined) existing.marks = Math.max(1, Number(body.marks) || 4)
    if (body?.negativeMark !== undefined) existing.negativeMark = Math.max(0, Number(body.negativeMark) || 0)

    await existing.save()
    return NextResponse.json({ success: true, item: existing })
  } catch (err: any) {
    console.error("[QuestionBank][PUT] Error:", err)
    return NextResponse.json({ error: err?.message || "Failed to update question" }, { status: 500 })
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await assertSuperAdmin(req)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    await connectDB()
    const body = await req.json()
    const oldReference = String(body?.oldReference || "").trim()
    const newReference = String(body?.newReference || "").trim()
    const oldYear = body?.oldYear !== undefined && body?.oldYear !== null && body?.oldYear !== "" ? Number(body.oldYear) : null
    const newYear = body?.newYear !== undefined && body?.newYear !== null && body?.newYear !== "" ? Number(body.newYear) : oldYear

    if (!oldReference || !newReference) {
      return NextResponse.json({ error: "Both current and new paper names are required." }, { status: 400 })
    }

    const matchQuery: Record<string, unknown> = {
      pyqReference: oldReference,
      uploadedBy: { $not: /^huggingface/i },
    }
    if (oldYear !== null && Number.isFinite(oldYear)) {
      matchQuery.pyqYear = oldYear
    }

    const updateSet: Record<string, unknown> = {
      pyqReference: newReference,
    }
    if (newYear !== null && Number.isFinite(newYear) && newYear >= 1999 && newYear <= 2026) {
      updateSet.pyqYear = Math.round(newYear)
    }
    if (Array.isArray(body?.examTargets) && body.examTargets.length > 0) {
      updateSet.examTargets = normalizeExamTargetsList(body.examTargets)
    }

    const result = await QuestionBankItem.updateMany(matchQuery, { $set: updateSet })
    return NextResponse.json({
      success: true,
      modifiedCount: Number(result.modifiedCount || 0),
    })
  } catch (err: any) {
    console.error("[QuestionBank][PATCH] Error:", err)
    return NextResponse.json({ error: err?.message || "Failed to rename uploaded paper" }, { status: 500 })
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await assertSuperAdmin(req)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    await connectDB()
    const { searchParams } = new URL(req.url)
    if (searchParams.get("cleanupHf") === "1") {
      const hfRes = await QuestionBankItem.deleteMany({
        $or: [
          { uploadedBy: /^huggingface/i },
          { sourceFile: /^(?:hf:|reja1|saarthiatu)/i },
        ],
      })
      return NextResponse.json({ success: true, deletedCount: Number(hfRes.deletedCount || 0) })
    }

    const refToDelete = (searchParams.get("pyqReference") || "").trim()
    if (refToDelete) {
      const refFilter: Record<string, unknown> = { pyqReference: refToDelete }
      const refYear = searchParams.get("pyqYear")
      if (refYear) refFilter.pyqYear = Number(refYear)
      const refExam = searchParams.get("exam")
      if (refExam) refFilter.examTargets = normalizeExamTargetValue(refExam)
      const delRes = await QuestionBankItem.deleteMany(refFilter)
      return NextResponse.json({ success: true, deletedCount: Number(delRes.deletedCount || 0) })
    }

    const queryId = searchParams.get("id")
    if (queryId) {
      const deleted = await QuestionBankItem.findByIdAndDelete(queryId)
      if (!deleted) {
        return NextResponse.json({ error: "Question not found" }, { status: 404 })
      }
      return NextResponse.json({ success: true, deletedCount: 1 })
    }

    const body = await req.json().catch(() => ({}))
    const ids = Array.isArray(body?.ids) ? body.ids.map(String).filter(Boolean) : []
    if (ids.length === 0) {
      return NextResponse.json({ error: "Question id or ids required" }, { status: 400 })
    }

    const result = await QuestionBankItem.deleteMany({ _id: { $in: ids } })
    return NextResponse.json({ success: true, deletedCount: Number(result.deletedCount || 0) })
  } catch (err: any) {
    console.error("[QuestionBank][DELETE] Error:", err)
    return NextResponse.json({ error: err?.message || "Failed to delete question(s)" }, { status: 500 })
  }
}

