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
    const sourceFilter = searchParams.get("source") || "all" // all | pyq | practice
    const format = searchParams.get("format") || ""
    const difficulty = searchParams.get("difficulty") || ""
    const search = (searchParams.get("search") || "").trim()
    const page = Math.max(1, Number(searchParams.get("page")) || 1)
    const limit = Math.min(100, Math.max(10, Number(searchParams.get("limit")) || 25))

    const filter: Record<string, unknown> = { isActive: true }
    if (exam) filter.examTargets = normalizeExamTargetValue(exam)
    if (subject) filter.subject = normalizeBankSubject(subject)
    if (classLevel === "11" || classLevel === "12") filter.classLevel = classLevel
    if (chapter) filter.chapter = chapter
    if (pyqYear) filter.pyqYear = Number(pyqYear)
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

    const [items, filteredTotal, totalAll, pyqTotal, bySubjectAgg, byExamAgg, byYearAgg, matrixAgg, chapterAgg] = await Promise.all([
      QuestionBankItem.find(filter)
        .sort({ updatedAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      QuestionBankItem.countDocuments(filter),
      QuestionBankItem.countDocuments({ isActive: true }),
      QuestionBankItem.countDocuments({ isActive: true, isPYQ: true }),
      QuestionBankItem.aggregate<{ _id: string; count: number }>([
        { $match: { isActive: true } },
        { $group: { _id: "$subject", count: { $sum: 1 } } },
      ]),
      QuestionBankItem.aggregate<{ _id: string; count: number }>([
        { $match: { isActive: true } },
        { $unwind: "$examTargets" },
        { $group: { _id: "$examTargets", count: { $sum: 1 } } },
      ]),
      QuestionBankItem.aggregate<{ _id: number; count: number }>([
        { $match: { isActive: true, pyqYear: { $ne: null } } },
        { $group: { _id: "$pyqYear", count: { $sum: 1 } } },
        { $sort: { _id: -1 } },
      ]),
      QuestionBankItem.aggregate<{
        _id: { exam: string; year: number | null; isPYQ: boolean; subject: string }
        count: number
      }>([
        { $match: { isActive: true } },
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
        { $match: { isActive: true } },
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

    const chapterCounts: Record<string, { total: number; byExam: Record<string, number> }> = {}
    for (const cRow of chapterAgg) {
      const chName = String(cRow._id?.chapter || "").trim()
      const exId = normalizeExamTargetValue(String(cRow._id?.exam || "NEET"))
      if (!chName) continue
      if (!chapterCounts[chName]) {
        chapterCounts[chName] = { total: 0, byExam: {} }
      }
      const cnt = Number(cRow.count || 0)
      chapterCounts[chName].byExam[exId] = (chapterCounts[chName].byExam[exId] || 0) + cnt
      chapterCounts[chName].total += cnt
    }

    // Also compute unique (un-unwound) chapter totals cleanly from filtered QuestionBankItem docs via subject+chapter
    const uniqueChapterAgg = await QuestionBankItem.aggregate<{ _id: string; count: number }>([
      { $match: { isActive: true } },
      { $group: { _id: "$chapter", count: { $sum: 1 } } },
    ])
    for (const u of uniqueChapterAgg) {
      const chName = String(u._id || "").trim()
      if (!chName) continue
      if (!chapterCounts[chName]) {
        chapterCounts[chName] = { total: Number(u.count || 0), byExam: {} }
      } else {
        chapterCounts[chName].total = Number(u.count || 0)
      }
    }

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
        bySubject: Object.fromEntries(bySubjectAgg.map((r) => [r._id, r.count])),
        byExam: Object.fromEntries(byExamAgg.map((r) => [r._id, r.count])),
        byYear: byYearAgg.map((r) => ({ year: r._id, count: r.count })),
        examYearSets,
        chapterCounts,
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
    const defaults = {
      examTargets: normalizeExamTargetsList(body?.defaults?.examTargets || body?.examTargets || ["NEET"]),
      subject: rawDefaultSub.toUpperCase() === "AUTO" ? "AUTO" : normalizeBankSubject(rawDefaultSub),
      classLevel: body?.defaults?.classLevel ? String(body.defaults.classLevel) : undefined,
      chapter: body?.defaults?.chapter ? String(body.defaults.chapter) : undefined,
      isPYQ: body?.defaults?.isPYQ !== undefined ? Boolean(body.defaults.isPYQ) : undefined,
      pyqYear: body?.defaults?.pyqYear ? Number(body.defaults.pyqYear) : null,
      sourceFile: body?.sourceFile ? String(body.sourceFile) : undefined,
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
    if (body?.correctAnswer !== undefined) existing.correctAnswer = body.correctAnswer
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

export async function DELETE(req: Request) {
  try {
    const auth = await assertSuperAdmin(req)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    await connectDB()
    const { searchParams } = new URL(req.url)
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

