import { NextResponse } from "next/server"
import * as XLSX from "xlsx"
import connectDB from "@/lib/mongodb"
import { getSession } from "@/lib/auth"
import QuestionBankItem from "@/models/QuestionBankItem"
import {
  extractAnswerKeyFromImagesWithAI,
  extractTextFromDocxBuffer,
  extractTextFromPdfBuffer,
  normalizeBankSubject,
  normalizeExamTargetsList,
  normalizeImportedBankItem,
  parsePageImagesWithAI,
  parsePatternQuestionsFromText,
  parseQuestionsWithAI,
  type BankImportDefaults,
  type NormalizedBankQuestionInput,
} from "@/lib/questionBank"
import { extractMetadataFromJsonPayload } from "@/lib/questionBankClientUtils"

export async function POST(req: Request) {
  try {
    const session = await getSession(req)
    const isSuperAdmin = Boolean(session && !session.instituteId && (session.role === "super_admin" || session.role === "admin"))
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    if (!isSuperAdmin) {
      return NextResponse.json({ error: "Only Super Admin can parse and import Question Bank files." }, { status: 403 })
    }

    const contentType = req.headers.get("content-type") || ""
    let file: File | null = null
    let rawTextInput = ""
    let parseMode: "smart_ai" | "pattern" = "smart_ai"
    let uploadScope: "subject_wise" | "full_set" = "subject_wise"
    let examTargetsRaw: unknown = ["NEET"]
    let subjectRaw = "Physics"
    let classLevelRaw = ""
    let chapterRaw = ""
    let pyqYearRaw: number | null = null
    let pyqReferenceRaw = ""
    let isPYQ = true
    let difficultyRaw: "easy" | "medium" | "hard" = "medium"

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData()
      file = formData.get("file") as File | null
      rawTextInput = String(formData.get("rawText") || "").trim()
      parseMode = formData.get("parseMode") === "pattern" ? "pattern" : "smart_ai"
      uploadScope = formData.get("uploadScope") === "full_set" ? "full_set" : "subject_wise"
      const examRawStr = String(formData.get("examTargets") || "NEET")
      try {
        examTargetsRaw = JSON.parse(examRawStr)
      } catch {
        examTargetsRaw = examRawStr
      }
      subjectRaw = String(formData.get("subject") || "Physics")
      classLevelRaw = String(formData.get("classLevel") || "")
      chapterRaw = String(formData.get("chapter") || "")
      const yrNum = Number(formData.get("pyqYear") || 0)
      pyqYearRaw = yrNum >= 1999 && yrNum <= 2026 ? Math.round(yrNum) : null
      pyqReferenceRaw = String(formData.get("pyqReference") || "").trim()
      isPYQ = formData.get("isPYQ") !== "false"
      const diffStr = String(formData.get("difficulty") || "medium")
      difficultyRaw = diffStr === "easy" || diffStr === "hard" ? diffStr : "medium"
    } else {
      const body = await req.json()

      // Action 1: Extract scanned Answer Key page images visually
      if (body?.action === "extract_answer_key" && Array.isArray(body?.pageImages)) {
        const answerKeyMap = await extractAnswerKeyFromImagesWithAI(body.pageImages)
        return NextResponse.json({ success: true, answerKeyMap })
      }

      // Action 2: Extract questions visually from 2-3 rendered PDF page images
      if (Array.isArray(body?.pageImages) && body.pageImages.length > 0) {
        const isBatchFullSet = body?.uploadScope === "full_set" || String(body?.subject || "").toUpperCase() === "AUTO"
        const batchDefaults: BankImportDefaults = {
          examTargets: normalizeExamTargetsList(body?.examTargets || ["NEET"]),
          subject: isBatchFullSet ? "AUTO" : normalizeBankSubject(String(body?.subject || "Physics")),
          classLevel:
            !isBatchFullSet && (body?.classLevel === "11" || body?.classLevel === "12")
              ? String(body.classLevel)
              : undefined,
          chapter: !isBatchFullSet && body?.chapter ? String(body.chapter).trim() : undefined,
          lockChapter: Boolean(!isBatchFullSet && (body?.lockChapter || body?.chapter)),
          isPYQ: body?.isPYQ !== false,
          pyqYear:
            Number(body?.pyqYear) >= 1999 && Number(body?.pyqYear) <= 2026
              ? Math.round(Number(body.pyqYear))
              : null,
          pyqReference: body?.pyqReference ? String(body.pyqReference).trim() : undefined,
          difficulty: body?.difficulty === "easy" || body?.difficulty === "hard" ? body.difficulty : "medium",
          sourceFile: body?.sourceFile ? String(body.sourceFile) : "PDF Visual Extract",
        }
        const batchItems = await parsePageImagesWithAI({
          pages: body.pageImages,
          defaults: batchDefaults,
          answerKeyMap: body?.answerKeyMap && typeof body.answerKeyMap === "object" ? body.answerKeyMap : undefined,
          sectionSubjectHint: body?.sectionSubjectHint ? String(body.sectionSubjectHint) : undefined,
          targetQuestionNumbers: Array.isArray(body?.targetQuestionNumbers) ? body.targetQuestionNumbers : undefined,
        })

        await connectDB()
        const existingDocs = await QuestionBankItem.find({
          stemHash: { $in: batchItems.map((q) => q.stemHash).filter(Boolean) },
        })
          .select("stemHash")
          .lean()
        const existingHashes = new Set(existingDocs.map((d) => String(d.stemHash)))
        const annotatedBatch = batchItems.map((item) => ({
          ...item,
          alreadyExists: existingHashes.has(item.stemHash),
        }))

        return NextResponse.json({
          success: true,
          extractionMethod: "Visual PDF Page-Image Extractor",
          questions: annotatedBatch,
        })
      }

      rawTextInput = String(body?.rawText || "").trim()
      parseMode = body?.parseMode === "pattern" ? "pattern" : "smart_ai"
      uploadScope = body?.uploadScope === "full_set" ? "full_set" : "subject_wise"
      examTargetsRaw = body?.examTargets || ["NEET"]
      subjectRaw = String(body?.subject || "Physics")
      classLevelRaw = String(body?.classLevel || "")
      chapterRaw = String(body?.chapter || "")
      const yrNum = Number(body?.pyqYear || 0)
      pyqYearRaw = yrNum >= 1999 && yrNum <= 2026 ? Math.round(yrNum) : null
      pyqReferenceRaw = String(body?.pyqReference || "").trim()
      isPYQ = body?.isPYQ !== false
      difficultyRaw = body?.difficulty === "easy" || body?.difficulty === "hard" ? body.difficulty : "medium"
    }

    if (!file && !rawTextInput) {
      return NextResponse.json({ error: "Please upload a PDF, Word (.docx), Excel/CSV, or JSON file, or paste questions text." }, { status: 400 })
    }

    const isFullSet = uploadScope === "full_set" || subjectRaw.trim().toUpperCase() === "AUTO"
    const defaults: BankImportDefaults = {
      examTargets: normalizeExamTargetsList(examTargetsRaw),
      subject: isFullSet ? "AUTO" : normalizeBankSubject(subjectRaw),
      classLevel: isFullSet ? undefined : classLevelRaw === "11" || classLevelRaw === "12" ? classLevelRaw : undefined,
      chapter: isFullSet ? undefined : chapterRaw.trim() || undefined,
      lockChapter: !isFullSet && Boolean(chapterRaw.trim()),
      isPYQ,
      pyqYear: pyqYearRaw,
      ...(pyqReferenceRaw ? { pyqReference: pyqReferenceRaw } : {}),
      difficulty: difficultyRaw,
      sourceFile: file?.name || "Pasted Text",
    }

    let extractedItems: NormalizedBankQuestionInput[] = []
    let extractedTextPreview = ""
    let usedExtractionMethod = ""

    if (file) {
      const fileNameLower = file.name.toLowerCase()
      const arrayBuffer = await file.arrayBuffer()
      const buffer = Buffer.from(arrayBuffer)

      if (fileNameLower.endsWith(".json")) {
        usedExtractionMethod = "JSON Structured Import"
        let jsonVal: unknown
        try {
          jsonVal = JSON.parse(buffer.toString("utf8"))
        } catch (parseErr: any) {
          return NextResponse.json(
            {
              error: `Invalid JSON file (${parseErr?.message || "syntax error"}). Make sure LaTeX backslashes are double-escaped (e.g. \\\\frac, \\\\mathrm).`,
            },
            { status: 400 }
          )
        }
        const jsonMeta = extractMetadataFromJsonPayload(jsonVal, file.name)
        const jsonDefaults: BankImportDefaults = {
          ...defaults,
          ...(jsonMeta.examTargets.length > 0 ? { examTargets: jsonMeta.examTargets } : {}),
          ...(jsonMeta.subjects.length > 1 ? { subject: "AUTO" } : {}),
          ...(jsonMeta.isPYQ !== null ? { isPYQ: jsonMeta.isPYQ } : {}),
          ...(jsonMeta.pyqYear !== null ? { pyqYear: jsonMeta.pyqYear } : {}),
          ...(jsonMeta.hasEmbeddedReference ? { pyqReference: jsonMeta.pyqReference } : {}),
          preferItemMetadata: true,
        }
        extractedItems = jsonMeta.questions
          .map((item) => normalizeImportedBankItem(item, jsonDefaults))
          .filter((x: NormalizedBankQuestionInput | null): x is NormalizedBankQuestionInput => x !== null)
      } else if (fileNameLower.endsWith(".xlsx") || fileNameLower.endsWith(".xls") || fileNameLower.endsWith(".csv")) {
        usedExtractionMethod = "Spreadsheet Import"
        const workbook = XLSX.read(buffer, { type: "buffer" })
        const firstSheet = workbook.SheetNames[0]
        if (!firstSheet) {
          return NextResponse.json({ error: "Uploaded spreadsheet has no sheets." }, { status: 400 })
        }
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[firstSheet], { defval: "" })
        const pick = (row: Record<string, unknown>, keys: string[]) => {
          for (const [k, v] of Object.entries(row)) {
            const normK = k.toLowerCase().replace(/[^a-z0-9]/g, "")
            if (keys.includes(normK)) return String(v ?? "").trim()
          }
          return ""
        }
        extractedItems = rows
          .map((row) =>
            normalizeImportedBankItem(
              {
                questionText: pick(row, ["questiontext", "question", "prompt", "q"]),
                optionA: pick(row, ["optiona", "opta", "a"]),
                optionB: pick(row, ["optionb", "optb", "b"]),
                optionC: pick(row, ["optionc", "optc", "c"]),
                optionD: pick(row, ["optiond", "optd", "d"]),
                correctAnswer: pick(row, ["correctanswer", "answer", "ans", "correct", "key"]),
                explanation: pick(row, ["explanation", "solution", "sol"]),
                chapter: pick(row, ["chapter", "chaptername", "unit"]),
                subject: pick(row, ["subject", "sub"]) || (isFullSet ? undefined : defaults.subject),
                classLevel: pick(row, ["class", "classlevel", "grade"]) || defaults.classLevel,
                pyqYear: pick(row, ["pyqyear", "year"]) || defaults.pyqYear,
                pyqReference: pick(row, ["pyqreference", "reference", "source"]),
                examTargets: pick(row, ["exam", "exams", "examtarget", "examtargets"]) || undefined,
                difficulty: pick(row, ["difficulty", "level"]) || defaults.difficulty,
                questionFormat: pick(row, ["format", "questionformat", "type"]) || "mcq_single",
                questionImage: pick(row, ["image", "questionimage", "svg", "diagram"]),
              },
              defaults
            )
          )
          .filter((x: NormalizedBankQuestionInput | null): x is NormalizedBankQuestionInput => x !== null)
      } else if (fileNameLower.endsWith(".docx")) {
        const docText = extractTextFromDocxBuffer(buffer)
        if (!docText || docText.trim().length < 15) {
          return NextResponse.json(
            { error: "Could not extract text from this Word (.docx) file. If it is a legacy .doc file, please save as .docx or PDF first." },
            { status: 400 }
          )
        }
        extractedTextPreview = docText.slice(0, 1200)
        if (parseMode === "smart_ai") {
          usedExtractionMethod = "Word (.docx) + Smart AI LaTeX Parser"
          extractedItems = await parseQuestionsWithAI({ text: docText, defaults })
        } else {
          usedExtractionMethod = "Word (.docx) Pattern Parser"
          extractedItems = parsePatternQuestionsFromText(docText, defaults)
        }
      } else if (fileNameLower.endsWith(".pdf") || file.type === "application/pdf") {
        const pdfText = await extractTextFromPdfBuffer(buffer)
        extractedTextPreview = pdfText.slice(0, 1200)
        if (parseMode === "smart_ai" || pdfText.trim().length < 80) {
          usedExtractionMethod =
            pdfText.trim().length < 80
              ? "Scanned PDF Multimodal AI Extractor"
              : "PDF Text + Smart AI LaTeX Parser"
          extractedItems = await parseQuestionsWithAI({ text: pdfText, pdfBuffer: buffer, defaults })
        } else {
          usedExtractionMethod = "PDF Fast Pattern Parser"
          extractedItems = parsePatternQuestionsFromText(pdfText, defaults)
        }
      } else {
        const txt = buffer.toString("utf8")
        extractedTextPreview = txt.slice(0, 1200)
        usedExtractionMethod = parseMode === "smart_ai" ? "Text + Smart AI Parser" : "Text Pattern Parser"
        extractedItems =
          parseMode === "smart_ai"
            ? await parseQuestionsWithAI({ text: txt, defaults })
            : parsePatternQuestionsFromText(txt, defaults)
      }
    } else {
      extractedTextPreview = rawTextInput.slice(0, 1200)
      usedExtractionMethod = parseMode === "smart_ai" ? "Pasted Text + Smart AI Parser" : "Pasted Text Pattern Parser"
      extractedItems =
        parseMode === "smart_ai"
          ? await parseQuestionsWithAI({ text: rawTextInput, defaults })
          : parsePatternQuestionsFromText(rawTextInput, defaults)
    }

    if (extractedItems.length === 0) {
      return NextResponse.json(
        {
          error:
            "No complete questions could be extracted. Try switching Parse Mode to Smart AI Parse or check that the file has readable questions.",
          extractedTextPreview,
        },
        { status: 400 }
      )
    }

    // Deduplicate within file and mark items that already exist in DB
    const uniqueInFile: NormalizedBankQuestionInput[] = []
    const seen = new Set<string>()
    for (const item of extractedItems) {
      if (!item.stemHash || seen.has(item.stemHash)) continue
      seen.add(item.stemHash)
      uniqueInFile.push(item)
    }

    await connectDB()
    const existingDocs = await QuestionBankItem.find({
      stemHash: { $in: uniqueInFile.map((q) => q.stemHash) },
    })
      .select("stemHash")
      .lean()
    const existingHashes = new Set(existingDocs.map((d) => String(d.stemHash)))

    const annotated = uniqueInFile.map((item) => ({
      ...item,
      alreadyExists: existingHashes.has(item.stemHash),
    }))

    const bySubject: Record<string, number> = {}
    for (const q of annotated) {
      bySubject[q.subject] = (bySubject[q.subject] || 0) + 1
    }

    return NextResponse.json({
      success: true,
      uploadScope: isFullSet ? "full_set" : "subject_wise",
      extractionMethod: usedExtractionMethod,
      extractedTextPreview,
      totalExtracted: annotated.length,
      bySubject,
      duplicateCount: annotated.filter((q) => q.alreadyExists).length,
      needsReviewCount: annotated.filter((q) => q.answerNeedsReview).length,
      questions: annotated,
    })
  } catch (err: any) {
    const errMsg = String(err?.message || "Failed to parse Question Bank document")
    const isRecitation = /RECITATION/i.test(errMsg)
    const isAllKeysFailed = !isRecitation && /Gemini API key\(s\) failed/i.test(errMsg)
    const isQuotaError = /429|quota|resource_exhausted|rate/i.test(errMsg)
    console.error("[QuestionBank][Parse] Error:", err)
    return NextResponse.json(
      {
        error: errMsg,
        ...(isRecitation ? { recitationBlocked: true } : {}),
        ...(isAllKeysFailed ? { allKeysFailed: true } : {}),
      },
      { status: isRecitation ? 422 : isAllKeysFailed ? (isQuotaError ? 429 : 503) : 500 }
    )
  }
}

