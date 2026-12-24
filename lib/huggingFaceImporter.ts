import { CHAPTERS_DATABASE } from "@/lib/curriculumData"
import { HF_DATASET_PRESETS, parseHfDatasetIdentifier } from "@/lib/huggingFacePresets"
import { formatRuhAiShiftLabel, type HfCatalogShiftEntry } from "@/lib/hfShiftCatalog"
import {
  extractPyqYearFromText,
  mapOptionLetterToIndex,
  normalizeBankSubject,
  normalizeExamTargetsList,
} from "@/lib/questionBankClientUtils"
import {
  normalizeImportedBankItem,
  type BankImportDefaults,
  type NormalizedBankQuestionInput,
} from "@/lib/questionBank"

export interface HfSplitInfo {
  dataset: string
  config: string
  split: string
  numRows?: number
}

export interface HfSyncOptions {
  dataset: string
  config?: string
  split?: string
  examTargets?: string[]
  defaultSubject?: string
  defaultPyqYear?: number | null
  isPYQ?: boolean
  skipImageQuestions?: boolean
  hfToken?: string
}

const DATASETS_SERVER_BASE = "https://datasets-server.huggingface.co"

function getAuthHeaders(hfToken?: string): Record<string, string> {
  const token = String(hfToken || process.env.HF_TOKEN || "").trim()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export function cleanHfMathText(raw: string): string {
  let text = String(raw || "")
    .replace(/\r\n/g, "\n")
    // Common UTF-8 decoded as Latin-1 artifacts
    .replace(/Âº/g, "°")
    .replace(/Â°/g, "°")
    .replace(/Â\u00a0|\u00a0/g, " ")
    .replace(/Â(?=\s|$|[0-9\\])/g, "")
    .replace(/â€™|â€˜/g, "'")
    .replace(/â€œ|â€/g, '"')
    .replace(/â€“|â€”/g, "-")
    .replace(/â†’/g, "\\rightarrow ")
    .replace(/âˆž/g, "\\infty ")
    .replace(/Ï\s+/g, "$\\rho$ ")

  // Strip trailing bilingual KrutiDev Hindi OCR fragments (preserve clean English + LaTeX math lines)
  const krutiDevLineRe = /\b(?:ekuk|ewy\s+fcUnq|f=Hkqt|dsoy|izFke|prqFkkZ|fuf'pr|vuqizLFk|yEck|gSa,)\b|P\s+js\[kk/i
  const cleanedLines = text
    .split("\n")
    .filter((line) => !krutiDevLineRe.test(line))
    .map((line) => line.replace(/\s+(?:ekuk|ewy\s+fcUnq|f=Hkqt|dsoy\s+izFke).*$/i, "").trimEnd())

  text = cleanedLines.join("\n").replace(/\n{3,}/g, "\n\n").trim()

  // Normalize safe inline HTML tags & entities commonly found in ruh-ai JEE datasets
  text = text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/<sup>([\s\S]*?)<\/sup>/gi, (_, inner: string) => {
      const cleanInner = inner.replace(/\$/g, "").trim()
      return cleanInner ? `$^{${cleanInner}}$` : ""
    })
    .replace(/<sub>([\s\S]*?)<\/sub>/gi, (_, inner: string) => {
      const cleanInner = inner.replace(/\$/g, "").trim()
      return cleanInner ? `$_{${cleanInner}}$` : ""
    })
    .replace(/<\/?(?:p|div|span|strong|em|b|i|u)>/gi, "")

  return latexTabularToMarkdown(text)
}

export function latexTabularToMarkdown(raw: string): string {
  let out = String(raw || "").replace(/\\begin\{center\}|\\end\{center\}/g, "")
  out = out.replace(/\\begin\{tabular\}\{[^}]*\}([\s\S]*?)\\end\{tabular\}/g, (_, body: string) => {
    const cleanedBody = body.replace(/\\hline/g, "").trim()
    const rawRows = cleanedBody
      .split(/\\\\/)
      .map((r) => r.trim())
      .filter(Boolean)
    if (rawRows.length === 0) return ""
    const parsedRows = rawRows.map((r) => r.split("&").map((c) => c.trim()))
    const colCount = Math.max(...parsedRows.map((r) => r.length), 1)
    const padRow = (cells: string[]) => {
      const padded = [...cells]
      while (padded.length < colCount) padded.push("")
      return `| ${padded.join(" | ")} |`
    }
    const header = padRow(parsedRows[0])
    const sep = `| ${Array(colCount).fill("---").join(" | ")} |`
    const data = parsedRows.slice(1).map(padRow)
    return [header, sep, ...data].join("\n")
  })
  return out.replace(/\n{3,}/g, "\n\n").trim()
}

export function splitInlineOptionsFromStem(text: string): {
  stem: string
  options: string[]
  letterFormat: "alpha" | "numeric" | null
} {
  const src = String(text || "").trim()
  if (!src) return { stem: "", options: [], letterFormat: null }

  // Match either (A)...(B)...(C)...(D)... OR (1)...(2)...(3)...(4)... cleanly separated by line breaks or double spaces
  const tryMatchPattern = (labels: [string, string, string, string], letterFormat: "alpha" | "numeric") => {
    const esc = (l: string) => l.replace(/[()]/g, "\\$&")
    const re = new RegExp(
      `([\\s\\S]*?)(?:^|\\n|\\s{2,})\\(${esc(labels[0])}\\)\\s*([\\s\\S]+?)(?:\\n|\\s{2,})\\(${esc(labels[1])}\\)\\s*([\\s\\S]+?)(?:\\n|\\s{2,})\\(${esc(labels[2])}\\)\\s*([\\s\\S]+?)(?:\\n|\\s{2,})\\(${esc(labels[3])}\\)\\s*([\\s\\S]+)$`
    )
    const m = src.match(re)
    if (!m) return null
    const stem = m[1].trim()
    const opts = [m[2], m[3], m[4], m[5]].map((o) => o.replace(/\s+$/g, "").trim())
    if (!stem || opts.some((o) => o.length === 0)) return null
    return { stem, options: opts, letterFormat }
  }

  const tryInlineSingleLine = (labels: [string, string, string, string], letterFormat: "alpha" | "numeric") => {
    const esc = (l: string) => l.replace(/[()]/g, "\\$&")
    const re = new RegExp(
      `([\\s\\S]*?)\\n\\s*\\(${esc(labels[0])}\\)\\s+([\\s\\S]+?)\\s+\\(${esc(labels[1])}\\)\\s+([\\s\\S]+?)\\s+\\(${esc(labels[2])}\\)\\s+([\\s\\S]+?)\\s+\\(${esc(labels[3])}\\)\\s+([^\\n]+)$`
    )
    const m = src.match(re)
    if (!m) return null
    const stem = m[1].trim()
    const opts = [m[2], m[3], m[4], m[5]].map((o) => o.replace(/\s+$/g, "").trim())
    if (!stem || opts.some((o) => o.length === 0)) return null
    return { stem, options: opts, letterFormat }
  }

  return (
    tryMatchPattern(["A", "B", "C", "D"], "alpha") ||
    tryMatchPattern(["1", "2", "3", "4"], "numeric") ||
    tryInlineSingleLine(["A", "B", "C", "D"], "alpha") ||
    tryInlineSingleLine(["1", "2", "3", "4"], "numeric") || {
      stem: src,
      options: [],
      letterFormat: null,
    }
  )
}

const DOMAIN_CHAPTER_HINTS: Array<{ subject: string; chapter: string; pattern: RegExp }> = [
  { subject: "Mathematics", chapter: "Sequences and Series", pattern: /\b(?:a\.p\.|g\.p\.|h\.p\.|arithmetic progression|geometric progression|harmonic mean|common difference|common ratio)\b/i },
  { subject: "Mathematics", chapter: "Differential Equations", pattern: /\b(?:differential equation|\\frac\{dy\}\{dx\}|\\frac\{dx\}\{dy\}|integrating factor)\b/i },
  { subject: "Mathematics", chapter: "Definite Integration", pattern: /\\int_|\bdefinite integral\b/i },
  { subject: "Mathematics", chapter: "Indefinite Integration", pattern: /\b(?:indefinite integral|antiderivative)\b/i },
  { subject: "Mathematics", chapter: "Conic Sections", pattern: /\b(?:parabola|ellipse|hyperbola|eccentricity|latus rectum|directrix)\b/i },
  { subject: "Mathematics", chapter: "Matrices", pattern: /\b(?:matrix|matrices|adjoint|transpose|skew-symmetric|invertible)\b/i },
  { subject: "Mathematics", chapter: "Determinants", pattern: /\b(?:determinant|cramer)\b/i },
  { subject: "Mathematics", chapter: "Vectors", pattern: /\b(?:unit vector|dot product|cross product|coplanar|scalar triple product)\b/i },
  { subject: "Mathematics", chapter: "Three Dimensional Geometry", pattern: /\b(?:direction cosines|direction ratios|skew lines|shortest distance|image of the point.*line|equation of the plane)\b/i },
  { subject: "Mathematics", chapter: "Probability", pattern: /\b(?:probability|bayes|random variable|variance|without replacement|coins?|dice)\b/i },
  { subject: "Mathematics", chapter: "Complex Numbers and Quadratic Equations", pattern: /\b(?:complex number|argand|iota|quadratic equation|roots of the equation)\b/i },
  { subject: "Mathematics", chapter: "Permutations and Combinations", pattern: /\b(?:permutations?|combinations?|ways|arranged|divisible by)\b/i },
  { subject: "Mathematics", chapter: "Binomial Theorem", pattern: /\b(?:binomial|coefficient of x|remainder when.*divided by)\b/i },
  { subject: "Chemistry", chapter: "Chemical Equilibrium", pattern: /\b(?:equilibrium constant|k_?c|k_?p|le chatelier|esterfied|degree of dissociation)\b/i },
  { subject: "Chemistry", chapter: "Ionic Equilibrium", pattern: /\b(?:buffer|solubility product|k_?sp|pH\b|pOH|weak acid|hydrolysis)\b/i },
  { subject: "Chemistry", chapter: "Solutions", pattern: /\b(?:osmotic pressure|molarity|molality|raoult|boiling point|freezing point|henry's law|van't hoff)\b/i },
  { subject: "Chemistry", chapter: "Electrochemistry", pattern: /\b(?:nernst|electrode potential|faraday|molar conductivity|galvanic|cell potential)\b/i },
  { subject: "Chemistry", chapter: "Chemical Kinetics", pattern: /\b(?:rate constant|first order|half-life|arrhenius|activation energy)\b/i },
  { subject: "Chemistry", chapter: "Coordination Compounds", pattern: /\b(?:coordination|ligand|crystal field|cfse|chelate|iupac name of complex)\b/i },
  { subject: "Physics", chapter: "Dual Nature of Radiation and Matter", pattern: /\b(?:photoelectric|work function|stopping potential|de broglie|planck's constant)\b/i },
  { subject: "Physics", chapter: "Current Electricity", pattern: /\b(?:kirchhoff|wheatstone|potentiometer|ohm's law|resistor|internal resistance|drift velocity)\b/i },
  { subject: "Physics", chapter: "Electrostatics", pattern: /\b(?:gauss's law|electric dipole|electric flux|capacitor|capacitance|dielectric)\b/i },
  { subject: "Physics", chapter: "Moving Charges and Magnetism", pattern: /\b(?:biot-savart|ampere's circuital|lorentz force|solenoid|cyclotron|magnetic field)\b/i },
  { subject: "Physics", chapter: "Thermodynamics", pattern: /\b(?:carnot|isothermal|adiabatic|entropy|first law of thermodynamics|heat engine)\b/i },
  { subject: "Physics", chapter: "Ray Optics", pattern: /\b(?:focal length|concave mirror|convex lens|snell's law|refractive index|prism)\b/i },
  { subject: "Physics", chapter: "Mechanical Properties of Fluids", pattern: /\b(?:surface tension|bernoulli|terminal velocity|viscosity|stokes|buoyant|capillary)\b/i },
  { subject: "Physics", chapter: "Rotational Motion", pattern: /\b(?:moment of inertia|angular momentum|torque|rolling motion|radius of gyration)\b/i },
  { subject: "Biology", chapter: "Cell Division", pattern: /\b(?:mitosis|meiosis|synaptonemal|crossing over|chiasmata|metaphase|anaphase|telophase|prophase|cytokinesis|cell cycle)\b/i },
  { subject: "Biology", chapter: "Cell Structure and Organization", pattern: /\b(?:mitochondria|chloroplast|golgi|endoplasmic reticulum|ribosome|lysosome|plasma membrane|fluid mosaic|prokaryotic|eukaryotic)\b/i },
  { subject: "Biology", chapter: "Photosynthesis", pattern: /\b(?:photosynthesis|calvin cycle|rubisco|photosystem|chlorophyll|c4 pathway|kranz anatomy|photophosphorylation)\b/i },
  { subject: "Biology", chapter: "Respiration and Energy Transfer", pattern: /\b(?:glycolysis|krebs cycle|tca cycle|oxidative phosphorylation|electron transport system|fermentation|respiratory quotient)\b/i },
  { subject: "Biology", chapter: "Plant Growth and Mineral Nutrition", pattern: /\b(?:auxin|gibberellin|cytokinin|abscisic acid|ethylene|vernalization|photoperiodism|nitrogen fixation|rhizobium|leghemoglobin)\b/i },
  { subject: "Biology", chapter: "Plant Tissues and Anatomy", pattern: /\b(?:xylem|phloem|cambium|meristem|parenchyma|collenchyma|sclerenchyma|stomata|secondary growth|casparian strip)\b/i },
  { subject: "Biology", chapter: "Morphology of Flowering Plants", pattern: /\b(?:placentation|aestivation|phyllotaxy|inflorescence|androecium|gynoecium|hypogynous|epigynous|perigynous)\b/i },
  { subject: "Biology", chapter: "Reproduction in Lower and Higher Plants", pattern: /\b(?:double fertilization|embryo sac|pollen grain|megaspore|microspore|apomixis|polyembryony|parthenocarpy)\b/i },
  { subject: "Biology", chapter: "Reproduction in Lower and Higher Animals", pattern: /\b(?:spermatogenesis|oogenesis|menstrual cycle|ovulation|implantation|placenta|acrosome|corpus luteum|fertilization)\b/i },
  { subject: "Biology", chapter: "Inheritance and Variation", pattern: /\b(?:mendel|dihybrid|monohybrid|pleiotropy|codominance|incomplete dominance|linkage|recombination|sex-linked|haemophilia|turner|klinefelter)\b/i },
  { subject: "Biology", chapter: "Molecular Basis of Inheritance", pattern: /\b(?:dna replication|transcription|translation|lac operon|okazaki|rna polymerase|codon|anticodon|spliceosome|nucleosome|dna fingerprinting)\b/i },
  { subject: "Biology", chapter: "Biotechnology", pattern: /\b(?:restriction enzyme|plasmid|pbr322|pcr|taq polymerase|recombinant dna|bt toxin|bacillus thuringiensis|electrophoresis|gene therapy)\b/i },
  { subject: "Biology", chapter: "Human Health and Diseases", pattern: /\b(?:immunity|immunoglobulin|antibody|interferon|hiv|aids|malaria|plasmodium|typhoid|widal|vaccine|carcinogen)\b/i },
  { subject: "Biology", chapter: "Control and Co-ordination", pattern: /\b(?:synapse|myelin|node of ranvier|neurotransmitter|acetylcholine|hypothalamus|pituitary|thyroid|insulin|glucagon|adrenaline|reflex arc|cochlea|retina)\b/i },
  { subject: "Biology", chapter: "Respiration and Circulation", pattern: /\b(?:haemoglobin|bohr effect|vital capacity|tidal volume|ecg|cardiac cycle|sinoatrial|pacemaker|erythrocyte|platelet|lymph)\b/i },
  { subject: "Biology", chapter: "Excretion and Osmoregulation", pattern: /\b(?:nephron|glomerulus|bowman's capsule|loop of henle|juxtaglomerular|adh|vasopressin|aldosterone|uricotelic|ureotelic)\b/i },
  { subject: "Biology", chapter: "Human Nutrition", pattern: /\b(?:trypsin|pepsin|amylase|lipase|bilirubin|chylomicron|villi|peristalsis|gastric|duodenum|ileum)\b/i },
  { subject: "Biology", chapter: "Skeleton and Movement", pattern: /\b(?:sarcomere|actin|myosin|troponin|tropomyosin|synovial|osteoporosis|myasthenia gravis)\b/i },
  { subject: "Biology", chapter: "Study of Animal Type: Cockroach", pattern: /\b(?:cockroach|periplaneta|malpighian tubules|spiracles|tegmina|ommatidia|labrum|labium)\b/i },
  { subject: "Biology", chapter: "Kingdom Animalia", pattern: /\b(?:cnidaria|platyhelminthes|aschelminthes|annelida|arthropoda|mollusca|echinodermata|chordata|notochord|coelom|nematocyst|flame cells)\b/i },
  { subject: "Biology", chapter: "Kingdom Plantae", pattern: /\b(?:bryophyte|pteridophyte|gymnosperm|angiosperm|archegonium|antheridium|prothallus|rhodophyceae|phaeophyceae)\b/i },
  { subject: "Biology", chapter: "Origin and Evolution of Life", pattern: /\b(?:hardy-weinberg|natural selection|adaptive radiation|homologous|analogous|industrial melanism|miller-urey|genetic drift)\b/i },
  { subject: "Biology", chapter: "Biomolecules (Biology)", pattern: /\b(?:amino acid|peptide bond|glycosidic|phosphodiester|enzyme|michaelis|km value|coenzyme|holoenzyme|nucleotide)\b/i },
  { subject: "Biology", chapter: "Organisms and Populations", pattern: /\b(?:mutualism|commensalism|parasitism|amensalism|carrying capacity|logistic growth|verhulst-pearl|age pyramid)\b/i },
  { subject: "Biology", chapter: "Ecosystems and Energy Flow", pattern: /\b(?:trophic level|primary productivity|ecological pyramid|10% law|detritus|humification|ecological succession)\b/i },
  { subject: "Biology", chapter: "Biodiversity, Conservation and Environmental Issues", pattern: /\b(?:biodiversity|hotspot|in-situ|ex-situ|cryopreservation|red data book|eutrophication|bod\b|biomagnification|ozone)\b/i },
]

export function inferChapterFromContent(
  text: string,
  subject: string,
  rawTopicHint?: string
): string | undefined {
  const cleanTopic = String(rawTopicHint || "").trim()
  if (cleanTopic && cleanTopic.length >= 3) {
    return cleanTopic
  }

  const normSub = normalizeBankSubject(subject)
  for (const hint of DOMAIN_CHAPTER_HINTS) {
    if (hint.subject === normSub && hint.pattern.test(text)) {
      return hint.chapter
    }
  }

  const lower = text.toLowerCase()
  const subChapters = CHAPTERS_DATABASE.filter((c) => c.subject === normSub)
  let bestChapter: string | undefined
  let bestScore = 0

  for (const ch of subChapters) {
    let score = 0
    if (lower.includes(ch.name.toLowerCase())) {
      score += 10
    }
    for (const subtopic of ch.subtopics || []) {
      const subLower = subtopic.toLowerCase()
      if (lower.includes(subLower)) {
        score += 6
      } else {
        const tokens = subLower.split(/[^a-z0-9]+/).filter((t) => t.length >= 5)
        for (const tok of tokens) {
          if (lower.includes(tok)) score += 1.5
        }
      }
    }
    if (score > bestScore) {
      bestScore = score
      bestChapter = ch.name
    }
  }

  return bestScore >= 2 ? bestChapter : undefined
}

function hasBrokenOrImageDependentContent(row: Record<string, unknown>, cleanedStem: string, cleanedOptions: string[]): boolean {
  if (row.has_image === true) return true
  if (Array.isArray(row.question_images) && row.question_images.length > 0) return true
  if (Array.isArray(row.images) && row.images.length > 0) return true
  if (Array.isArray(row.figures) && row.figures.length > 0) return true
  if (row.image && !cleanedStem) return true

  const combined = `${cleanedStem} ${cleanedOptions.join(" ")}`
  if (/\[IMAGE\]|<image_\d+>/i.test(combined)) return true

  // Skip stems explicitly referring to a figure/diagram that was stripped or missing
  if (
    /\b(?:shown in (?:the )?(?:figure|diagram|circuit|graph|adjoining|above)|as shown in (?:the )?(?:fig|figure|diagram)|from the (?:given )?(?:figure|diagram|circuit|graph)|adjoining (?:figure|diagram)|given figure|following circuit|above graph)\b/i.test(
      cleanedStem
    )
  ) {
    return true
  }
  return false
}

export function mapHfRowToBankItem(
  row: Record<string, unknown>,
  ctx: {
    dataset: string
    config?: string
    split?: string
    examTargets: string[]
    defaultSubject?: string
    defaultPyqYear?: number | null
    defaultPyqReference?: string
    isPYQ?: boolean
    skipImageQuestions?: boolean
    rowIndex?: number
  }
): { item: NormalizedBankQuestionInput | null; skippedReason?: "image" | "invalid" } {
  const skipImages = ctx.skipImageQuestions !== false
  const presetMeta = HF_DATASET_PRESETS.find((p) => p.id.toLowerCase() === ctx.dataset.toLowerCase())
  const dsLower = ctx.dataset.toLowerCase()
  const licenseTag = presetMeta
    ? ` (${presetMeta.license})`
    : dsLower.includes("reja1/jee-neet-benchmark")
      ? " (MIT)"
      : ""
  const sourceFile = `hf:${ctx.dataset}${licenseTag}`

  // Never import watermarked coaching/ExamGOAL screenshot images (Reja1)
  if (dsLower.includes("reja1/jee-neet-benchmark")) {
    return { item: null, skippedReason: "image" }
  }

  // Helper for clean non-watermarked cropped HF figures (geekyrakshit / propar2750)
  const rawFigureArray = Array.isArray(row.figures)
    ? row.figures
    : Array.isArray(row.images)
      ? row.images
      : []
  const figureNames = Array.isArray(row.figure_names) ? row.figure_names.map((n) => String(n || "").trim()) : []
  const buildFigureProxyUrl = (figIdx: number): string => {
    if (ctx.rowIndex === undefined || ctx.rowIndex < 0 || figIdx < 0 || figIdx >= rawFigureArray.length) return ""
    const cfg = ctx.config || "default"
    const sp = ctx.split || (dsLower.includes("geekyrakshit") ? "validation" : "test")
    return `/api/question-bank/hf-figure?dataset=${encodeURIComponent(ctx.dataset)}&config=${encodeURIComponent(
      cfg
    )}&split=${encodeURIComponent(sp)}&row=${ctx.rowIndex}&fig=${figIdx}`
  }
  const resolveProxyForTag = (tag: string): string => {
    const namedIdx = figureNames.indexOf(tag.trim())
    if (namedIdx >= 0) return buildFigureProxyUrl(namedIdx)
    const numMatch = tag.match(/(\d+)/)
    if (numMatch) return buildFigureProxyUrl(Number(numMatch[1]) - 1)
    return ""
  }

  // Extract raw stem candidate cleanly across dataset schemas
  let rawStem = String(
    row.questionText ??
      row.question_text ??
      row["Question Text"] ??
      row.question ??
      row.prompt ??
      row.problem ??
      ""
  ).trim()

  if (row.is_paragraph && row.paragraph) {
    const passage = cleanHfMathText(String(row.paragraph))
    if (passage) {
      rawStem = `**Passage:** ${passage}\n\n${rawStem}`
    }
  }

  // Append Match List-I / List-II tables if present (propar2750/jee-advanced)
  const optsObj = row.options && !Array.isArray(row.options) && typeof row.options === "object" ? (row.options as Record<string, unknown>) : null
  if (optsObj && Array.isArray(optsObj.list_I) && Array.isArray(optsObj.list_II)) {
    const l1 = optsObj.list_I as unknown[]
    const l2 = optsObj.list_II as unknown[]
    const maxLen = Math.max(l1.length, l2.length)
    if (maxLen > 0) {
      const tableLines = ["| List-I | List-II |", "| --- | --- |"]
      for (let i = 0; i < maxLen; i++) {
        const c1 = cleanHfMathText(String((l1[i] as any)?.text ?? l1[i] ?? ""))
        const c2 = cleanHfMathText(String((l2[i] as any)?.text ?? l2[i] ?? ""))
        tableLines.push(`| ${c1} | ${c2} |`)
      }
      rawStem = `${rawStem}\n\n${tableLines.join("\n")}`
    }
  }

  let stem = cleanHfMathText(rawStem)

  // Gather options across schemas (including "choices" for sweatSmile/neet-biology-qa)
  let options: string[] = []
  let rawOpts: unknown = row.options ?? row.choices
  if (typeof rawOpts === "string" && rawOpts.trim().startsWith("[")) {
    try {
      rawOpts = JSON.parse(rawOpts)
    } catch {
      // Keep as string if invalid JSON
    }
  }

  if (Array.isArray(rawOpts)) {
    options = rawOpts
      .map((o) =>
        cleanHfMathText(
          String(
            typeof o === "object" && o !== null
              ? (o as any).content ?? (o as any).text ?? (o as any).value ?? ""
              : o ?? ""
          )
        )
      )
      .filter(Boolean)
  } else if (optsObj && Array.isArray(optsObj.choices)) {
    options = (optsObj.choices as unknown[])
      .map((c) => cleanHfMathText(String(typeof c === "object" && c !== null ? (c as any).text ?? (c as any).value ?? "" : c ?? "")))
      .filter(Boolean)
  } else {
    const flatOpts = [
      row.option_1 ?? row.optionA,
      row.option_2 ?? row.optionB,
      row.option_3 ?? row.optionC,
      row.option_4 ?? row.optionD,
    ]
      .map((o) => cleanHfMathText(String(o ?? "")))
      .filter(Boolean)
    if (flatOpts.length > 0) options = flatOpts
  }

  // Strip shared leading prefixes like "(1) " or "(A) " if every option starts with one
  if (options.length >= 2 && options.every((o) => /^\((?:[1-4]|[A-D])\)\s+/i.test(o))) {
    options = options.map((o) => o.replace(/^\((?:[1-4]|[A-D])\)\s+/i, "").trim())
  }

  // Split inline (1)..(4) or (A)..(D) options out of stem if structured options weren't separate
  if (options.length === 0) {
    const split = splitInlineOptionsFromStem(stem)
    if (split.options.length >= 2) {
      stem = split.stem
      options = split.options
    }
  }

  if (stem.length < 10) {
    return { item: null, skippedReason: "invalid" }
  }

  if (skipImages && hasBrokenOrImageDependentContent(row, stem, options)) {
    return { item: null, skippedReason: "image" }
  }

  let resolvedQuestionImage = ""
  const optionImages: string[] = new Array(options.length).fill("")
  let hasOptionImgUrls = false

  if (!skipImages && rawFigureArray.length > 0 && ctx.rowIndex !== undefined) {
    // 1. Resolve <image_k> tags in stem
    const stemImgTags = stem.match(/<image_\d+>/gi) || []
    const firstStemTag = stemImgTags[0]
    if (stemImgTags.length === 1 && firstStemTag) {
      const singleUrl = resolveProxyForTag(firstStemTag)
      if (singleUrl) {
        resolvedQuestionImage = singleUrl
        stem = stem.replace(/<image_\d+>/gi, "").replace(/\n{3,}/g, "\n\n").trim()
      }
    } else if (stemImgTags.length > 1) {
      stem = stem.replace(/<image_\d+>/gi, (tag) => {
        const url = resolveProxyForTag(tag)
        return url ? ` ![Figure](${url}) ` : ""
      })
    } else if (dsLower.includes("propar2750") && rawFigureArray.length > 0) {
      const singleUrl = buildFigureProxyUrl(0)
      if (singleUrl) resolvedQuestionImage = singleUrl
    }

    // 2. Resolve <image_k> tags inside options (setting optionImages[])
    options = options.map((opt, oi) => {
      const optTags = opt.match(/<image_\d+>/gi) || []
      const firstOptTag = optTags[0]
      if (firstOptTag) {
        const url = resolveProxyForTag(firstOptTag)
        if (url) {
          optionImages[oi] = url
          hasOptionImgUrls = true
        }
        const strippedOpt = opt.replace(/<image_\d+>/gi, "").trim()
        return strippedOpt || `Figure ${String.fromCharCode(65 + oi)}`
      }
      return opt
    })
  } else if (!skipImages) {
    // Cleanly strip unresolved <image_k> placeholders if figure array missing
    if (/<image_\d+>|\[IMAGE\]/i.test(`${stem} ${options.join(" ")}`)) {
      return { item: null, skippedReason: "image" }
    }
  }

  // Reject unrendered KrutiDev OCR lines that slipped past cleanup
  if (/\b(?:ekuk|ewy fcUnq|f=Hkqt|dsoy izFke|vuqizLFkdkV)\b/i.test(`${stem} ${options.join(" ")}`)) {
    return { item: null, skippedReason: "invalid" }
  }

  // Resolve Subject
  const configSubHint =
    ctx.config && /^(?:physics|chemistry|mathematics|maths|biology)$/i.test(ctx.config.trim())
      ? ctx.config.trim()
      : ""
  const presetSingleSub = presetMeta?.subjects.length === 1 ? presetMeta.subjects[0] : ""
  const defaultSubFallback = ctx.defaultSubject && ctx.defaultSubject !== "AUTO" ? ctx.defaultSubject : ""
  const rawSub = String(
    row.subject || row.Subject || configSubHint || presetSingleSub || defaultSubFallback
  ).trim()
  const subject = rawSub ? normalizeBankSubject(rawSub, stem) : normalizeBankSubject("AUTO", stem)

  // Resolve PYQ year & reference
  const paperIdRaw = String(row.paper_id ?? "").trim()
  const shiftOrDesc = String(row["Shift Name"] ?? row.description ?? row.source_paper ?? "").trim()
  const explicitYear = Number(row.year ?? row.exam_year ?? 0)
  const inferredYear = extractPyqYearFromText(`${shiftOrDesc} ${paperIdRaw} ${stem}`)
  const pyqYear =
    explicitYear >= 1999 && explicitYear <= 2026
      ? Math.round(explicitYear)
      : inferredYear ?? (ctx.defaultPyqYear && ctx.defaultPyqYear >= 1999 && ctx.defaultPyqYear <= 2026 ? ctx.defaultPyqYear : null)

  let pyqReference = ctx.defaultPyqReference || ""
  if (pyqReference) {
    // Explicit canonical paper reference preserved
  } else if (dsLower.includes("ruh-ai/grafite-jee-mains") && paperIdRaw && pyqYear) {
    pyqReference = formatRuhAiShiftLabel(pyqYear, paperIdRaw)
  } else if (shiftOrDesc) {
    pyqReference = shiftOrDesc
      .replace(/\.docx$/i, "")
      .replace(/\bJEE\s+Adv\b/gi, "JEE Advanced")
      .slice(0, 80)
  } else if (dsLower.includes("geekyrakshit/indian-entrance-exams")) {
    const cfg = String(ctx.config || "").toLowerCase()
    if (cfg.startsWith("reneet2026")) pyqReference = "Re-NEET (UG) 2026 — Official Paper"
    else if (cfg.startsWith("neet2025")) pyqReference = "NEET (UG) 2025 — Official Paper"
    else if (cfg.startsWith("neet2026")) pyqReference = "NEET (UG) 2026 — Official Paper"
  } else if (dsLower.includes("physicswallahai/jee-main-2025")) {
    pyqReference =
      ctx.config === "jan"
        ? "JEE Main 2025 (Jan Session — Complete Math Archive)"
        : ctx.config === "apr"
          ? "JEE Main 2025 (Apr Session — Complete Math Archive)"
          : "JEE Main 2025"
  } else if (dsLower.includes("propar2750") && row.paper && pyqYear) {
    pyqReference = `JEE Advanced ${pyqYear} Paper ${row.paper}`
  } else if (row.paper && pyqYear) {
    pyqReference = `${ctx.examTargets[0]?.replace("_", " ") || "JEE"} ${pyqYear} Paper ${row.paper}`
  }

  // Resolve format & answer across schemas
  const rawTypeStr = String(row.type ?? row.question_type ?? "").toLowerCase().trim()
  let questionFormat = "mcq_single"
  let correctAnswer: string | string[] = ""
  let alsoAccept: string[] = []
  let rangeNote = ""

  // Handle PhysicsWallahAI (question_type: 0 | 1, correct_options: number[], answer: string)
  if ("correct_options" in row && row.question_type !== undefined) {
    const isMcqType = Number(row.question_type) === 1 && options.length >= 2
    if (isMcqType) {
      const idxs = Array.isArray(row.correct_options) ? row.correct_options.map(Number).filter((n) => n >= 0 && n < options.length) : []
      if (idxs.length > 1) {
        questionFormat = "mcq_multi"
        correctAnswer = idxs.map((i) => options[i])
      } else if (idxs.length === 1) {
        questionFormat = "mcq_single"
        correctAnswer = options[idxs[0]]
      } else {
        correctAnswer = cleanHfMathText(String(row.answer ?? ""))
      }
    } else {
      questionFormat = "fib"
      correctAnswer = cleanHfMathText(String(row.answer ?? ""))
    }
  } else if ("Correct Option" in row) {
    // CK0607 schema
    const rawAns = String(row["Correct Option"] ?? "").trim()
    if (options.length >= 2) {
      const idx = mapOptionLetterToIndex(rawAns)
      correctAnswer = idx >= 0 && options[idx] ? options[idx] : rawAns
    } else {
      questionFormat = "fib"
      correctAnswer = rawAns
    }
  } else if ("gold" in row) {
    // daman1209arora/jeebench schema
    const gold = String(row.gold ?? "").trim()
    if (rawTypeStr.includes("integer") || rawTypeStr.includes("numeric") || options.length === 0) {
      questionFormat = "fib"
      correctAnswer = gold
    } else if (rawTypeStr.includes("multiple") || (gold.length > 1 && /^[A-D]+$/i.test(gold))) {
      questionFormat = "mcq_multi"
      const mapped = gold
        .toUpperCase()
        .split("")
        .map((ch) => options[mapOptionLetterToIndex(ch)])
        .filter(Boolean)
      correctAnswer = mapped.length > 0 ? mapped : gold
    } else {
      const idx = mapOptionLetterToIndex(gold)
      correctAnswer = idx >= 0 && options[idx] ? options[idx] : gold
    }
  } else if ("correct_answer" in row && row.correct_answer !== undefined) {
    // propar2750/jee-advanced JSON-encoded answers
    let parsedAns: any = row.correct_answer
    if (typeof parsedAns === "string" && (parsedAns.trim().startsWith("{") || parsedAns.trim().startsWith("["))) {
      try {
        parsedAns = JSON.parse(parsedAns)
      } catch {
        // Keep string
      }
    }

    if (parsedAns && typeof parsedAns === "object" && !Array.isArray(parsedAns) && parsedAns.kind === "range") {
      questionFormat = "fib"
      const minV = Number(parsedAns.min)
      const maxV = Number(parsedAns.max)
      if (Number.isFinite(minV) && Number.isFinite(maxV)) {
        const mid = minV === maxV ? String(minV) : String(Number(((minV + maxV) / 2).toFixed(4)))
        correctAnswer = mid
        alsoAccept = Array.from(new Set([String(minV), String(maxV), String(row.answer_raw || "").trim()].filter(Boolean)))
        rangeNote = minV === maxV ? "" : `Official answer range: ${minV} to ${maxV}`
      } else {
        correctAnswer = String(row.answer_raw || "").trim()
      }
    } else if (rawTypeStr.includes("numerical") || rawTypeStr.includes("integer") || options.length === 0) {
      questionFormat = "fib"
      const val =
        parsedAns && typeof parsedAns === "object" && !Array.isArray(parsedAns)
          ? (parsedAns.value ?? parsedAns.answer ?? row.answer_raw ?? "")
          : parsedAns
      correctAnswer = String(val ?? row.answer_raw ?? "").trim()
    } else {
      const choiceLabels: string[] = Array.isArray(parsedAns)
        ? parsedAns.map(String)
        : parsedAns && typeof parsedAns === "object" && Array.isArray(parsedAns.choices)
          ? parsedAns.choices.map(String)
          : parsedAns && typeof parsedAns === "object" && typeof parsedAns.choice === "string"
            ? [parsedAns.choice]
            : typeof parsedAns === "string"
              ? parsedAns.split(/[,;\s]+/).filter(Boolean)
              : []

      const mapChoiceCode = (code: string) => {
        const cleanCode = code.trim().toUpperCase()
        if (optsObj && Array.isArray(optsObj.choices)) {
          const matchIdx = (optsObj.choices as any[]).findIndex(
            (c) => String(c?.label || "").trim().toUpperCase() === cleanCode
          )
          if (matchIdx >= 0 && options[matchIdx]) return options[matchIdx]
        }
        const idx = mapOptionLetterToIndex(cleanCode)
        return idx >= 0 && options[idx] ? options[idx] : code
      }

      const mappedChoices = choiceLabels.map(mapChoiceCode).filter(Boolean)
      if (rawTypeStr.includes("multi") || mappedChoices.length > 1) {
        questionFormat = "mcq_multi"
        correctAnswer = mappedChoices.length > 0 ? mappedChoices : String(row.answer_raw || "").trim()
      } else {
        questionFormat = "mcq_single"
        correctAnswer = mappedChoices[0] || String(row.answer_raw || "").trim()
      }
    }
  } else if (dsLower.includes("ruh-ai/grafite-jee-mains")) {
    // ruh-ai/grafite-jee-mains-qna-no-img schema
    let parsedOptCodes: string[] = []
    if (Array.isArray(row.correct_option)) {
      parsedOptCodes = row.correct_option.map(String)
    } else if (typeof row.correct_option === "string" && row.correct_option.trim().startsWith("[")) {
      try {
        const arr = JSON.parse(row.correct_option)
        if (Array.isArray(arr)) parsedOptCodes = arr.map(String)
      } catch {
        // Ignore parse error
      }
    } else if (typeof row.correct_option === "string" && row.correct_option.trim()) {
      parsedOptCodes = [row.correct_option.trim()]
    }

    if (options.length >= 2 && parsedOptCodes.length > 0) {
      const mapped = parsedOptCodes
        .map((code) => options[mapOptionLetterToIndex(code)])
        .filter(Boolean)
      if (mapped.length > 1) {
        questionFormat = "mcq_multi"
        correctAnswer = mapped
      } else if (mapped.length === 1) {
        questionFormat = "mcq_single"
        correctAnswer = mapped[0]
      }
    } else {
      const numVal = cleanHfMathText(String(row.answer ?? "")).trim()
      if (numVal) {
        questionFormat = "fib"
        options = []
        correctAnswer = numVal
      }
    }
  } else if (dsLower.includes("geekyrakshit/indian-entrance-exams") && Array.isArray(row.correct_option)) {
    // geekyrakshit/indian-entrance-exams-benchmark schema (0-based index array in correct_option)
    const idxs = (row.correct_option as unknown[])
      .map(Number)
      .filter((n) => Number.isFinite(n) && n >= 0 && n < options.length)
    if (options.length >= 2 && idxs.length > 1) {
      questionFormat = "mcq_multi"
      correctAnswer = idxs.map((i) => options[i])
    } else if (options.length >= 2 && idxs.length === 1) {
      questionFormat = "mcq_single"
      correctAnswer = options[idxs[0]]
    }
  } else if ("numerical_answer" in row || "correct_option" in row) {
    // soughed/jee-main-questions schema
    const numAns = row.numerical_answer !== null && row.numerical_answer !== undefined ? String(row.numerical_answer).trim() : ""
    const optNum = row.correct_option !== null && row.correct_option !== undefined ? Number(row.correct_option) : 0
    if (options.length >= 2 && optNum >= 1 && optNum <= options.length && options[optNum - 1]) {
      questionFormat = "mcq_single"
      correctAnswer = options[optNum - 1]
    } else if (numAns && options.length === 0) {
      questionFormat = "fib"
      correctAnswer = numAns
    } else if (numAns) {
      questionFormat = "fib"
      options = []
      correctAnswer = numAns
    }
  } else {
    // Generic fallback
    const fallbackAns = row.correctAnswer ?? row.correct_answer ?? row.answer ?? ""
    if (Array.isArray(fallbackAns)) {
      correctAnswer = fallbackAns.map((a) => cleanHfMathText(String(a))).filter(Boolean)
      if (correctAnswer.length > 1) questionFormat = "mcq_multi"
    } else {
      const strAns = cleanHfMathText(String(fallbackAns))
      const idx = options.length > 0 ? mapOptionLetterToIndex(strAns) : -1
      correctAnswer = idx >= 0 && options[idx] ? options[idx] : strAns
      if (options.length === 0 && strAns) questionFormat = "fib"
    }
  }

  // Ensure MCQ answers exist and aren't blank (preserve official dropped/bonus questions cleanly)
  let droppedOfficialNote = ""
  const hasAnswer = Array.isArray(correctAnswer)
    ? correctAnswer.length > 0
    : Boolean(String(correctAnswer || "").trim())
  const answerStatusLower = String(row.answer_status || "").toLowerCase().trim()
  if (!hasAnswer) {
    if ((answerStatusLower === "dropped" || answerStatusLower === "bonus") && options.length >= 2) {
      correctAnswer = options[0]
      droppedOfficialNote = "[Official NTA Key: Question marked Dropped/Bonus in final key] "
    } else {
      return { item: null, skippedReason: "invalid" }
    }
  }
  if (questionFormat !== "fib" && options.length < 2) {
    return { item: null, skippedReason: "invalid" }
  }

  // Infer chapter from topic/subtopic or question text
  const rawTopic = String(row.chapter ?? row.topic ?? row.subtopic ?? "").replace(/-/g, " ").trim()
  const inferredChapter = inferChapterFromContent(stem, subject, rawTopic)

  // Clean solution text (drop <image_k> / [IMAGE] markers in solution strings)
  let rawSolution = cleanHfMathText(String(row.solution ?? row.explanation ?? ""))
    .replace(/<image_\d+>/gi, "")
    .trim()
  if (/\[IMAGE\]/i.test(rawSolution)) {
    rawSolution = ""
  }
  const explanation = [droppedOfficialNote + rangeNote, rawSolution].filter(Boolean).join("\n")

  const rawDiff = String(row.difficulty ?? "").toLowerCase()
  const difficulty: "easy" | "medium" | "hard" =
    rawDiff.includes("hard") || rawDiff.includes("tough") || ctx.examTargets.includes("JEE_ADVANCED")
      ? "hard"
      : rawDiff.includes("easy")
        ? "easy"
        : "medium"

  const defaults: BankImportDefaults = {
    examTargets: normalizeExamTargetsList(ctx.examTargets),
    subject,
    chapter: inferredChapter,
    isPYQ: ctx.isPYQ !== false,
    pyqYear: pyqYear ?? (dsLower.includes("2025") ? 2025 : null),
    difficulty,
    sourceFile,
  }

  const normalized = normalizeImportedBankItem(
    {
      questionNumber: row.question_number ?? row.q_number ?? row["Question Number"] ?? row.original_question_num ?? row.index,
      examTargets: defaults.examTargets,
      subject,
      chapter: inferredChapter,
      topic: row.subtopic ? String(row.subtopic).trim() : rawTopic || undefined,
      isPYQ: defaults.isPYQ,
      pyqYear: defaults.pyqYear,
      pyqReference: pyqReference || (defaults.pyqYear ? `${defaults.examTargets[0].replace("_", " ")} ${defaults.pyqYear}` : sourceFile),
      questionFormat,
      difficulty,
      questionText: stem,
      ...(resolvedQuestionImage ? { questionImage: resolvedQuestionImage } : {}),
      options,
      ...(hasOptionImgUrls ? { optionImages } : {}),
      correctAnswer,
      answerResolvedToOptionText: options.length > 0,
      explanation,
      sourceFile,
    },
    defaults
  )

  if (!normalized) {
    return { item: null, skippedReason: "invalid" }
  }

  if (normalized.questionFormat === "fib" && alsoAccept.length > 0 && normalized.blanks?.[0]) {
    normalized.blanks[0].alsoAccept = alsoAccept.filter((a) => a && a !== normalized.blanks![0].answer)
  }

  return { item: normalized }
}

export async function fetchHfDatasetSplits(datasetInput: string, hfToken?: string): Promise<{
  dataset: string
  splits: HfSplitInfo[]
}> {
  const dataset = parseHfDatasetIdentifier(datasetInput)
  if (!dataset) {
    throw new Error("Invalid Hugging Face dataset ID or URL (expected format: owner/dataset).")
  }

  const res = await fetch(`${DATASETS_SERVER_BASE}/splits?dataset=${encodeURIComponent(dataset)}`, {
    headers: getAuthHeaders(hfToken),
    signal: AbortSignal.timeout(15_000),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data?.error || `Hugging Face Dataset API returned HTTP ${res.status} for ${dataset}`)
  }

  const rawSplits: Array<{ dataset?: string; config?: string; split?: string }> = Array.isArray(data?.splits)
    ? data.splits
    : []
  if (rawSplits.length === 0) {
    throw new Error(`No readable dataset splits found on Hugging Face for "${dataset}".`)
  }

  return {
    dataset,
    splits: rawSplits.map((s) => ({
      dataset: String(s.dataset || dataset),
      config: String(s.config || "default"),
      split: String(s.split || "train"),
    })),
  }
}

export async function fetchHfRowsBatch(params: {
  dataset: string
  config: string
  split: string
  offset: number
  length: number
  hfToken?: string
}): Promise<{
  rows: Record<string, unknown>[]
  numRowsTotal: number
}> {
  const safeLen = Math.min(100, Math.max(1, Math.round(params.length)))
  const safeOffset = Math.max(0, Math.round(params.offset))
  const url = `${DATASETS_SERVER_BASE}/rows?dataset=${encodeURIComponent(params.dataset)}&config=${encodeURIComponent(
    params.config
  )}&split=${encodeURIComponent(params.split)}&offset=${safeOffset}&length=${safeLen}`

  let res: Response | null = null
  for (let attempt = 0; attempt < 3; attempt++) {
    res = await fetch(url, {
      headers: getAuthHeaders(params.hfToken),
      signal: AbortSignal.timeout(25_000),
    })
    if (res.status !== 429 && res.status !== 503) break
    await new Promise((r) => setTimeout(r, (attempt + 1) * 1200))
  }
  const data = res ? await res.json().catch(() => ({})) : {}
  if (!res || !res.ok) {
    throw new Error(data?.error || `Failed fetching rows at offset ${safeOffset} (HTTP ${res?.status || 500})`)
  }

  const rows: Record<string, unknown>[] = Array.isArray(data?.rows)
    ? data.rows
        .map((r: any, idx: number) => {
          const obj = r && typeof r.row === "object" ? r.row : r
          if (!obj || typeof obj !== "object") return null
          const rowIdx = typeof r?.row_idx === "number" ? r.row_idx : safeOffset + idx
          try {
            Object.defineProperty(obj, "__hfRowIdx", { value: rowIdx, enumerable: false, configurable: true })
          } catch {}
          return obj
        })
        .filter(Boolean)
    : []

  const numRowsTotal = Number(data?.num_rows_total ?? rows.length)
  return { rows, numRowsTotal }
}

async function tryFilterHfRows(params: {
  dataset: string
  config: string
  split: string
  whereClause: string
  length?: number
  hfToken?: string
}): Promise<Record<string, unknown>[] | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const len = Math.min(100, Math.max(1, params.length || 100))
      const url = `${DATASETS_SERVER_BASE}/filter?dataset=${encodeURIComponent(params.dataset)}&config=${encodeURIComponent(
        params.config
      )}&split=${encodeURIComponent(params.split)}&where=${encodeURIComponent(params.whereClause)}&offset=0&length=${len}`
      const res = await fetch(url, {
        headers: getAuthHeaders(params.hfToken),
        signal: AbortSignal.timeout(15_000),
      })
      if (res.status === 429 || res.status === 503) {
        await new Promise((r) => setTimeout(r, (attempt + 1) * 1200))
        continue
      }
      if (!res.ok) return null
      const data = await res.json().catch(() => null)
      const rows: Record<string, unknown>[] = Array.isArray(data?.rows)
        ? data.rows
            .map((r: any) => {
              const obj = r && typeof r.row === "object" ? r.row : r
              if (!obj || typeof obj !== "object") return null
              if (typeof r?.row_idx === "number") {
                try {
                  Object.defineProperty(obj, "__hfRowIdx", { value: r.row_idx, enumerable: false, configurable: true })
                } catch {}
              }
              return obj
            })
            .filter(Boolean)
        : []
      return rows.length > 0 ? rows : null
    } catch {
      if (attempt === 2) return null
      await new Promise((r) => setTimeout(r, (attempt + 1) * 800))
    }
  }
  return null
}

export async function fetchAllSplitRowsParallel(params: {
  dataset: string
  config: string
  split: string
  maxRows?: number
  hfToken?: string
}): Promise<Record<string, unknown>[]> {
  const first = await fetchHfRowsBatch({
    dataset: params.dataset,
    config: params.config,
    split: params.split,
    offset: 0,
    length: 100,
    hfToken: params.hfToken,
  })
  const allRows = [...first.rows]
  const cap = Math.min(params.maxRows ?? 1200, first.numRowsTotal)
  if (cap <= 100) return allRows

  const offsets: number[] = []
  for (let off = 100; off < cap; off += 100) {
    offsets.push(off)
  }

  const CONCURRENCY = 3
  for (let i = 0; i < offsets.length; i += CONCURRENCY) {
    const wave = offsets.slice(i, i + CONCURRENCY)
    const results = await Promise.allSettled(
      wave.map((off) =>
        fetchHfRowsBatch({
          dataset: params.dataset,
          config: params.config,
          split: params.split,
          offset: off,
          length: 100,
          hfToken: params.hfToken,
        })
      )
    )
    for (const r of results) {
      if (r.status === "fulfilled" && r.value.rows.length > 0) {
        allRows.push(...r.value.rows)
      }
    }
  }
  return allRows
}

export function parseSaarthiMarkdownQuestions(
  mdText: string,
  meta: {
    dirPath: string
    year: number
    label: string
    examTarget?: string
    skipImageQuestions?: boolean
  }
): NormalizedBankQuestionInput[] {
  const skipImages = meta.skipImageQuestions !== false
  const lines = String(mdText || "").replace(/\r\n/g, "\n").split("\n")
  let currentSubject = "Mathematics"
  let inMath = false
  let inSol = false
  let lastQNum = 0
  const blocks: Array<{ qNum: number; subject: string; lines: string[] }> = []
  let cur: { qNum: number; subject: string; lines: string[] } | null = null

  for (const line of lines) {
    const subMatch = line.match(/^#\s*(PHYSICS|CHEMISTRY|MATHEMATICS)\b/i)
    if (subMatch) {
      if (cur) blocks.push(cur)
      cur = null
      inSol = false
      inMath = false
      lastQNum = 0
      const rawSub = subMatch[1].toUpperCase()
      currentSubject = rawSub === "PHYSICS" ? "Physics" : rawSub === "CHEMISTRY" ? "Chemistry" : "Mathematics"
      continue
    }
    if (/^#\s*SECTION-[AB]\b/i.test(line)) {
      inSol = false
      inMath = false
      continue
    }
    if (line.trim() === "$$") inMath = !inMath

    if (cur && !inMath && /^(?:Sol\.|\*\*Sol\.|Solution[:.]|Ans\.?\s*[\[\(:]?|Correct\s*Answer\s*:)/i.test(line.trim())) {
      inSol = true
    }

    const qStart = !inMath ? line.match(/^(?:Q\.\s*(\d{1,2})\s+|(\d{1,2})\.\s+)(.+)$/) : null
    if (qStart) {
      const qNum = Number(qStart[1] || qStart[2])
      const body = qStart[3] || ""
      const looksSequential = !inSol || qNum === lastQNum + 1 || (lastQNum === 0 && qNum === 1)
      const looksRealStart = !/^[\d\s\\=+\-*\/()\[\]{}.,$]+$/.test(body)
      if (qNum >= 1 && qNum <= 90 && (looksSequential || qNum > lastQNum) && looksRealStart) {
        if (cur) blocks.push(cur)
        cur = { qNum, subject: currentSubject, lines: [body] }
        lastQNum = qNum
        inSol = false
        continue
      }
    }
    if (cur) cur.lines.push(line)
  }
  if (cur) blocks.push(cur)

  const targetExam = normalizeExamTargetsList([meta.examTarget || "JEE_MAIN"])
  const sourceFile = `hf:saarthiatu/jee-pdfs (${meta.label})`
  const results: NormalizedBankQuestionInput[] = []

  for (const b of blocks) {
    const full = b.lines.join("\n")
    const ansRe =
      /(?:^|\n)(?:#\s*)?(?:Correct\s*Answer\s*[:\-]\s*([^\n]+)|Ans\.?\s*[\[\(:]?\s*([^\n\]\)]+?)[\]\)]?|Ans\s+is\s+([^\s.\n]+))(?:\s*$|\s*\n)/im
    const ansM = full.match(ansRe)
    if (!ansM) continue

    const rawAns = String(ansM[1] || ansM[2] || ansM[3] || "")
      .replace(/^\[|\]$/g, "")
      .trim()
    if (!rawAns) continue

    const splitIdx = full.search(/(?:^|\n)(?:#\s*)?(?:Ans\.?\s*[\[\(:]?|Ans\s+is|Correct\s*Answer\s*[:\-]|\*\*Sol\.|Sol\.|\*\*Ans\.)/im)
    const rawBody = splitIdx > 0 ? full.slice(0, splitIdx).trim() : full.slice(0, ansM.index).trim()
    const solStartIdx = full.search(/(?:^|\n)(?:\*\*Sol\.|Sol\.|Solution[:.])/im)
    const rawSolText = solStartIdx >= 0 ? full.slice(solStartIdx).replace(/^(?:\*\*Sol\.|Sol\.|Solution[:.])\s*/i, "").trim() : ""

    // Check prompt images BEFORE stripping markdown; skip cropped-image rows in text-only mode
    const imgMatches = [...rawBody.matchAll(/!\[[^\]]*\]\((images\/[^)]+)\)/g)]
    if (skipImages && imgMatches.length > 0) continue
    const questionImage =
      !skipImages && imgMatches.length === 1
        ? `https://huggingface.co/datasets/saarthiatu/jee-pdfs/resolve/main/${meta.dirPath}/vlm/${imgMatches[0][1]}`
        : undefined

    const strippedBody = rawBody
      .replace(/<details>[\s\S]*?<\/details>/gi, "")
      .replace(/!\[[^\]]*\]\((images\/[^)]+)\)/g, (_, relPath: string) =>
        !skipImages && imgMatches.length > 1
          ? `\n![Figure](https://huggingface.co/datasets/saarthiatu/jee-pdfs/resolve/main/${meta.dirPath}/vlm/${relPath})\n`
          : ""
      )
      .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
      .trim()

    let stem = cleanHfMathText(strippedBody)
    const optSplit = splitInlineOptionsFromStem(stem)
    let options: string[] = []
    if (optSplit.options.length >= 2) {
      stem = optSplit.stem
      options = optSplit.options
    }

    if (stem.length < 10) continue
    if (skipImages && hasBrokenOrImageDependentContent({}, stem, options)) continue

    let questionFormat = "mcq_single"
    let correctAnswer: string | string[] = ""
    if (options.length >= 2) {
      const codeParts = rawAns
        .split(/[,;&\s]+/)
        .map((p) => p.trim())
        .filter(Boolean)
      const mappedOpts = codeParts
        .map((code) => {
          const idx = mapOptionLetterToIndex(code)
          return idx >= 0 && options[idx] ? options[idx] : ""
        })
        .filter(Boolean)
      if (mappedOpts.length > 1) {
        questionFormat = "mcq_multi"
        correctAnswer = mappedOpts
      } else if (mappedOpts.length === 1) {
        questionFormat = "mcq_single"
        correctAnswer = mappedOpts[0]
      } else {
        continue
      }
    } else {
      questionFormat = "fib"
      correctAnswer = rawAns
    }

    const cleanSol = cleanHfMathText(
      rawSolText
        .replace(/<details>[\s\S]*?<\/details>/gi, "")
        .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
        .replace(/(?:^|\n)#\s*Correct\s*Answer\s*[:\-][^\n]*/gi, "")
    )

    const inferredChapter = inferChapterFromContent(stem, b.subject)
    const defaults: BankImportDefaults = {
      examTargets: targetExam,
      subject: b.subject,
      chapter: inferredChapter,
      isPYQ: true,
      pyqYear: meta.year,
      difficulty: "medium",
      sourceFile,
    }

    const normalized = normalizeImportedBankItem(
      {
        questionNumber: b.qNum,
        examTargets: targetExam,
        subject: b.subject,
        chapter: inferredChapter,
        isPYQ: true,
        pyqYear: meta.year,
        pyqReference: meta.label,
        questionFormat,
        difficulty: "medium",
        questionText: stem,
        ...(questionImage ? { questionImage } : {}),
        options,
        correctAnswer,
        answerResolvedToOptionText: options.length > 0,
        explanation: cleanSol,
        sourceFile,
      },
      defaults
    )
    if (normalized) results.push(normalized)
  }

  return results
}

export function parseSaarthiAdv2015Questions(
  items: Array<Record<string, unknown>>,
  meta: {
    paper: number
    year?: number
    label: string
    skipImageQuestions?: boolean
  }
): NormalizedBankQuestionInput[] {
  const skipImages = meta.skipImageQuestions !== false
  const yearVal = meta.year || 2015
  const sourceFile = `hf:saarthiatu/jee-pdfs (${meta.label})`
  const results: NormalizedBankQuestionInput[] = []

  for (const row of items) {
    const qNum = Number(row.question_number || 0)
    let rawSub = String(row.subject || "Physics").trim()
    // CareerPoint P1 JSON tagged Q41-Q60 Mathematics section as CHEMISTRY
    if (meta.paper === 1 && qNum >= 41 && rawSub.toUpperCase() === "CHEMISTRY") {
      rawSub = "Mathematics"
    }
    const rawQText = String(row.question_text || "")
    const subject = normalizeBankSubject(rawSub, rawQText)

    const imgs = Array.isArray(row.question_images) ? row.question_images.map(String).filter(Boolean) : []
    if (skipImages && imgs.length > 0) continue
    const questionImage =
      !skipImages && imgs.length > 0
        ? `https://huggingface.co/datasets/saarthiatu/jee-pdfs/resolve/main/careerpoint_outputs/JEE_Advanced_${yearVal}_P${meta.paper}_Sol/vlm/images/${imgs[0].replace(/^images\//, "")}`
        : undefined

    const strippedStem = rawQText
      .replace(/<details>[\s\S]*?<\/details>/gi, "")
      .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
      .trim()
    const stem = cleanHfMathText(strippedStem)
    if (stem.length < 10) continue
    if (skipImages && hasBrokenOrImageDependentContent({ question_images: imgs }, stem, [])) continue

    let options: string[] = []
    const optsObj = row.options && typeof row.options === "object" && !Array.isArray(row.options) ? (row.options as Record<string, unknown>) : null
    if (optsObj) {
      const orderedKeys = Object.keys(optsObj).sort((a, b) => a.localeCompare(b))
      options = orderedKeys.map((k) => cleanHfMathText(String(optsObj[k] ?? ""))).filter(Boolean)
    }

    const rawAns = String(row.correct_answer ?? "").trim()
    if (!rawAns) continue

    let questionFormat = "mcq_single"
    let correctAnswer: string | string[] = ""

    if (options.length >= 2) {
      const parts = rawAns
        .split(/[,;&\s]+/)
        .map((p) => p.trim().toUpperCase())
        .filter(Boolean)
      const mapped = parts
        .map((code) => {
          if (optsObj && optsObj[code] !== undefined) return cleanHfMathText(String(optsObj[code]))
          const idx = mapOptionLetterToIndex(code)
          return idx >= 0 && options[idx] ? options[idx] : ""
        })
        .filter(Boolean)
      if (mapped.length > 1) {
        questionFormat = "mcq_multi"
        correctAnswer = mapped
      } else if (mapped.length === 1) {
        questionFormat = "mcq_single"
        correctAnswer = mapped[0]
      } else {
        continue
      }
    } else {
      questionFormat = "fib"
      correctAnswer = rawAns
    }

    const rawSol = cleanHfMathText(
      String(row.solution_text || "")
        .replace(/<details>[\s\S]*?<\/details>/gi, "")
        .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    )
    const inferredChapter = inferChapterFromContent(stem, subject)
    const defaults: BankImportDefaults = {
      examTargets: ["JEE_ADVANCED"],
      subject,
      chapter: inferredChapter,
      isPYQ: true,
      pyqYear: yearVal,
      difficulty: "hard",
      sourceFile,
    }

    const normalized = normalizeImportedBankItem(
      {
        questionNumber: qNum || undefined,
        examTargets: ["JEE_ADVANCED"],
        subject,
        chapter: inferredChapter,
        isPYQ: true,
        pyqYear: yearVal,
        pyqReference: meta.label,
        questionFormat,
        difficulty: "hard",
        questionText: stem,
        ...(questionImage ? { questionImage } : {}),
        options,
        correctAnswer,
        answerResolvedToOptionText: options.length > 0,
        explanation: rawSol,
        sourceFile,
      },
      defaults
    )
    if (normalized) results.push(normalized)
  }

  return results
}

export async function fetchHfShiftQuestions(params: {
  entry: HfCatalogShiftEntry
  hfToken?: string
}): Promise<{
  matchedItems: NormalizedBankQuestionInput[]
  allSplitItems: NormalizedBankQuestionInput[]
}> {
  const { entry, hfToken } = params

  // Adapter: saarthiatu/jee-pdfs Markdown shifts (JEE Main 2025 & 2026) — include clean HF CDN figures in Full Paper mode
  if (entry.adapter === "saarthi_md" && entry.matchValue) {
    const dirPath = entry.matchValue
    const baseName = dirPath.split("/").pop() || ""
    const mdUrl = `https://huggingface.co/datasets/saarthiatu/jee-pdfs/resolve/main/${dirPath}/vlm/${baseName}.md`
    const res = await fetch(mdUrl, {
      headers: getAuthHeaders(hfToken),
      signal: AbortSignal.timeout(25_000),
    })
    if (!res.ok) {
      throw new Error(`Failed loading ${entry.label} markdown (HTTP ${res.status})`)
    }
    const mdText = await res.text()
    const matchedItems = parseSaarthiMarkdownQuestions(mdText, {
      dirPath,
      year: entry.year,
      label: entry.label,
      examTarget: entry.examTarget,
      skipImageQuestions: false,
    })
    return { matchedItems, allSplitItems: matchedItems }
  }

  // Adapter: saarthiatu/jee-pdfs JEE Advanced 2015 JSON v2 (Paper 1 & Paper 2) — include clean HF CDN figures in Full Paper mode
  if (entry.adapter === "saarthi_adv_v2" && entry.matchValue) {
    const jsonUrl = `https://huggingface.co/datasets/saarthiatu/jee-pdfs/resolve/main/${entry.matchValue}`
    const res = await fetch(jsonUrl, {
      headers: getAuthHeaders(hfToken),
      signal: AbortSignal.timeout(25_000),
    })
    if (!res.ok) {
      throw new Error(`Failed loading ${entry.label} JSON (HTTP ${res.status})`)
    }
    const data = await res.json()
    const items = Array.isArray(data) ? (data as Array<Record<string, unknown>>) : []
    const matchedItems = parseSaarthiAdv2015Questions(items, {
      paper: entry.filterPaper || 1,
      year: entry.year,
      label: entry.label,
      skipImageQuestions: false,
    })
    return { matchedItems, allSplitItems: matchedItems }
  }

  const isRuhAi = entry.dataset.toLowerCase().includes("ruh-ai/grafite-jee-mains")

  // Attempt indexed /filter first when shift filter is available
  let whereClause = ""
  if (entry.matchField && entry.matchValue) {
    const escaped = entry.matchValue.replace(/'/g, "''")
    whereClause = `"${entry.matchField}"='${escaped}'`
  } else if (entry.filterYear && entry.filterPaper) {
    whereClause = `"year"=${entry.filterYear} AND "paper"=${entry.filterPaper}`
  }

  if (whereClause) {
    let filteredRows = await tryFilterHfRows({
      dataset: entry.dataset,
      config: entry.config,
      split: entry.split,
      whereClause,
      hfToken,
    })
    if (!filteredRows && isRuhAi) {
      // Retry once cleanly before failing — ruh-ai has 11.3k rows, /filter is the fast path
      filteredRows = await tryFilterHfRows({
        dataset: entry.dataset,
        config: entry.config,
        split: entry.split,
        whereClause,
        hfToken,
      })
    }
    if (filteredRows && filteredRows.length > 0) {
      const matchedItems = filteredRows
        .map((row, idx) =>
          mapHfRowToBankItem(row, {
            dataset: entry.dataset,
            config: entry.config,
            split: entry.split,
            examTargets: [entry.examTarget],
            defaultPyqYear: entry.year,
            defaultPyqReference: entry.label,
            isPYQ: true,
            skipImageQuestions: false,
            rowIndex: typeof (row as any).__hfRowIdx === "number" ? (row as any).__hfRowIdx : idx,
          }).item
        )
        .filter((x): x is NormalizedBankQuestionInput => x !== null)
      if (matchedItems.length > 0) {
        return { matchedItems, allSplitItems: matchedItems }
      }
    }
    if (isRuhAi) {
      return { matchedItems: [], allSplitItems: [] }
    }
  }

  // Parallel bulk fetch + cache entire split so repeat clicks on sibling shifts are instant
  const rawRows = await fetchAllSplitRowsParallel({
    dataset: entry.dataset,
    config: entry.config,
    split: entry.split,
    maxRows: 1200,
    hfToken,
  })

  const allSplitItems: NormalizedBankQuestionInput[] = []
  const matchedItems: NormalizedBankQuestionInput[] = []

  for (let i = 0; i < rawRows.length; i++) {
    const row = rawRows[i]
    const res = mapHfRowToBankItem(row, {
      dataset: entry.dataset,
      config: entry.config,
      split: entry.split,
      examTargets: [entry.examTarget],
      defaultPyqYear: entry.year,
      defaultPyqReference: entry.label,
      isPYQ: true,
      skipImageQuestions: false,
      rowIndex: typeof (row as any).__hfRowIdx === "number" ? (row as any).__hfRowIdx : i,
    })
    if (!res.item) continue
    allSplitItems.push(res.item)

    const isMatch =
      entry.matchField && entry.matchValue
        ? String(row[entry.matchField] || "").trim().toLowerCase() === entry.matchValue.trim().toLowerCase()
        : entry.filterYear && entry.filterPaper
          ? Number(row.year) === entry.filterYear && Number(row.paper) === entry.filterPaper
          : true

    if (isMatch) {
      matchedItems.push(res.item)
    }
  }

  return { matchedItems, allSplitItems }
}

export function mapCurriculumChapterToRuhAiSlugs(subject: string, chapterName: string): string[] {
  const sub = normalizeBankSubject(subject)
  const key = `${sub.toLowerCase()}::${chapterName.trim().toLowerCase()}`
  const table: Record<string, string[]> = {
    // Physics
    "physics::units and measurements": ["units-and-measurements"],
    "physics::mathematical methods": ["vector-algebra"],
    "physics::motion in a plane": ["motion-in-a-plane", "motion-in-a-straight-line"],
    "physics::laws of motion": ["laws-of-motion", "work-power-and-energy"],
    "physics::gravitation": ["gravitation"],
    "physics::mechanical properties of solids": ["properties-of-matter"],
    "physics::thermal properties of matter": ["heat-and-thermodynamics"],
    "physics::sound": ["waves"],
    "physics::optics": ["geometrical-optics"],
    "physics::electrostatics (class 11)": ["electrostatics"],
    "physics::electric current through conductors": ["current-electricity"],
    "physics::magnetism": ["magnetic-properties-of-matter"],
    "physics::electromagnetic waves and communication system": ["electromagnetic-waves", "communication-systems"],
    "physics::semiconductors": ["electronic-devices"],
    "physics::rotational dynamics": ["rotational-motion", "center-of-mass", "circular-motion"],
    "physics::mechanical properties of fluids": ["properties-of-matter"],
    "physics::kinetic theory of gases and radiation": ["heat-and-thermodynamics"],
    "physics::thermodynamics": ["heat-and-thermodynamics"],
    "physics::oscillations": ["simple-harmonic-motion"],
    "physics::superposition of waves": ["waves"],
    "physics::wave optics": ["wave-optics"],
    "physics::electrostatics (class 12)": ["electrostatics", "capacitor"],
    "physics::current electricity": ["current-electricity"],
    "physics::magnetic fields due to electric current": ["magnetics"],
    "physics::magnetic materials": ["magnetic-properties-of-matter"],
    "physics::electromagnetic induction": ["electromagnetic-induction"],
    "physics::ac circuits": ["alternating-current"],
    "physics::dual nature of radiation and matter": ["dual-nature-of-radiation"],
    "physics::structure of atoms and nuclei": ["atoms-and-nuclei"],
    "physics::semiconductor devices": ["electronic-devices"],
    // Chemistry
    "chemistry::some basic concepts of chemistry": ["some-basic-concepts-of-chemistry"],
    "chemistry::basic analytical techniques": ["practical-organic-chemistry"],
    "chemistry::structure of atom": ["structure-of-atom"],
    "chemistry::chemical bonding": ["chemical-bonding-and-molecular-structure"],
    "chemistry::redox reaction": ["redox-reactions"],
    "chemistry::modern periodic table": ["periodic-table-and-periodicity"],
    "chemistry::elements of group 1 and 2": ["s-block-elements", "hydrogen"],
    "chemistry::elements of group 13, 14 and 15": ["p-block-elements"],
    "chemistry::states of matter": ["gaseous-state"],
    "chemistry::adsorption and colloids": ["surface-chemistry"],
    "chemistry::chemical equilibrium": ["chemical-equilibrium"],
    "chemistry::nuclear chemistry and radioactivity": ["chemical-kinetics-and-nuclear-chemistry"],
    "chemistry::basic principles of organic chemistry": ["basics-of-organic-chemistry"],
    "chemistry::hydrocarbons": ["hydrocarbons"],
    "chemistry::chemistry in everyday life": ["chemistry-in-everyday-life", "environmental-chemistry"],
    "chemistry::solid state": ["solid-state"],
    "chemistry::solutions": ["solutions"],
    "chemistry::ionic equilibria": ["ionic-equilibrium"],
    "chemistry::chemical thermodynamics": ["thermodynamics"],
    "chemistry::electrochemistry": ["electrochemistry"],
    "chemistry::chemical kinetics": ["chemical-kinetics-and-nuclear-chemistry"],
    "chemistry::elements of groups 16, 17 and 18": ["p-block-elements"],
    "chemistry::transition and inner transition elements": ["d-and-f-block-elements", "isolation-of-elements"],
    "chemistry::coordination compounds": ["coordination-compounds"],
    "chemistry::halogen derivatives": ["haloalkanes-and-haloarenes"],
    "chemistry::alcohols, phenols and ethers": ["alcohols-phenols-and-ethers"],
    "chemistry::aldehydes, ketones and carboxylic acids": ["aldehydes-ketones-and-carboxylic-acids"],
    "chemistry::amines": ["compounds-containing-nitrogen"],
    "chemistry::biomolecules (chemistry)": ["biomolecules"],
    "chemistry::introduction to polymer chemistry": ["polymers"],
    "chemistry::green chemistry and nanochemistry": ["environmental-chemistry"],
    // Mathematics
    "mathematics::angle and its measurement": ["trigonometric-ratio-and-identites"],
    "mathematics::trigonometry - i": ["trigonometric-ratio-and-identites"],
    "mathematics::trigonometry - ii": ["trigonometric-ratio-and-identites", "height-and-distance", "properties-of-triangle"],
    "mathematics::determinants and matrices": ["matrices-and-determinants"],
    "mathematics::straight line": ["straight-lines-and-pair-of-straight-lines"],
    "mathematics::circle": ["circle"],
    "mathematics::conic sections": ["parabola", "ellipse", "hyperbola"],
    "mathematics::measures of dispersion": ["statistics"],
    "mathematics::probability": ["probability"],
    "mathematics::complex numbers": ["complex-numbers", "quadratic-equation-and-inequalities"],
    "mathematics::sequences and series": ["sequences-and-series"],
    "mathematics::permutations and combination": ["permutations-and-combinations"],
    "mathematics::methods of induction and binomial theorem": ["binomial-theorem", "mathematical-induction"],
    "mathematics::sets and relations": ["sets-and-relations"],
    "mathematics::functions": ["functions"],
    "mathematics::limits": ["limits-continuity-and-differentiability"],
    "mathematics::continuity": ["limits-continuity-and-differentiability"],
    "mathematics::differentiation (class 11)": ["differentiation"],
    "mathematics::mathematical logic": ["mathematical-reasoning"],
    "mathematics::matrices": ["matrices-and-determinants"],
    "mathematics::trigonometric functions": ["trigonometric-functions-and-equations", "inverse-trigonometric-functions"],
    "mathematics::pair of straight lines": ["straight-lines-and-pair-of-straight-lines"],
    "mathematics::vectors": ["vector-algebra"],
    "mathematics::line and plane": ["3d-geometry"],
    "mathematics::differentiation (class 12)": ["differentiation"],
    "mathematics::applications of derivatives": ["application-of-derivatives"],
    "mathematics::indefinite integration": ["indefinite-integrals"],
    "mathematics::definite integration": ["definite-integration"],
    "mathematics::application of definite integration": ["area-under-the-curves"],
    "mathematics::differential equations": ["differential-equations"],
    "mathematics::probability distributions": ["probability"],
    "mathematics::binomial distribution": ["probability"],
  }
  return table[key] || []
}

export async function fetchHfChapterSupply(params: {
  examTarget: string
  subject: string
  chapters: string[]
  neededCount?: number
  hfToken?: string
}): Promise<NormalizedBankQuestionInput[]> {
  const normSub = normalizeBankSubject(params.subject)
  const requestedChapters = params.chapters.map((c) => c.trim()).filter(Boolean)
  const chapterLowerSet = new Set(requestedChapters.map((c) => c.toLowerCase()))
  const targetMatchCount = Math.max(25, Math.min(180, params.neededCount || 25))
  const collected: NormalizedBankQuestionInput[] = []

  const ruhSub =
    normSub === "Physics"
      ? "physics"
      : normSub === "Chemistry"
        ? "chemistry"
        : normSub === "Mathematics"
          ? "maths"
          : ""

  // 1. Targeted Fast Path: pull exact requested chapters directly from ruh-ai (11.3k pure-text questions)
  if (
    ruhSub &&
    requestedChapters.length > 0 &&
    (params.examTarget === "JEE_MAIN" ||
      params.examTarget === "MHT_CET" ||
      params.examTarget === "CBSE_BOARD" ||
      params.examTarget === "NEET")
  ) {
    const slugTasks: Array<{ slug: string; targetChapter: string }> = []
    const seenSlugs = new Set<string>()
    for (const reqChap of requestedChapters) {
      for (const slug of mapCurriculumChapterToRuhAiSlugs(normSub, reqChap)) {
        if (!seenSlugs.has(slug)) {
          seenSlugs.add(slug)
          slugTasks.push({ slug, targetChapter: reqChap })
        }
      }
    }

    const isNativeJeeMain = params.examTarget === "JEE_MAIN"
    const MAX_CONCURRENT = 4
    for (let i = 0; i < Math.min(slugTasks.length, 16); i += MAX_CONCURRENT) {
      const wave = slugTasks.slice(i, i + MAX_CONCURRENT)
      const rowsBatch = await Promise.all(
        wave.map(async ({ slug, targetChapter }) => {
          const rows = await tryFilterHfRows({
            dataset: "ruh-ai/grafite-jee-mains-qna-no-img",
            config: "default",
            split: "train",
            whereClause: `"subject"='${ruhSub}' AND "chapter"='${slug}'`,
            length: 100,
            hfToken: params.hfToken,
          })
          return { rows: rows || [], targetChapter }
        })
      )
      for (const { rows, targetChapter } of rowsBatch) {
        for (const r of rows) {
          const mapped = mapHfRowToBankItem(r, {
            dataset: "ruh-ai/grafite-jee-mains-qna-no-img",
            config: "default",
            split: "train",
            examTargets: [params.examTarget],
            defaultSubject: normSub,
            isPYQ: isNativeJeeMain,
            skipImageQuestions: true,
          })
          if (!mapped.item) continue
          mapped.item.chapter = targetChapter
          if (!isNativeJeeMain) {
            mapped.item.isPYQ = false
            mapped.item.pyqYear = null
            mapped.item.pyqReference = "Chapter Practice (HF Pure Text)"
          }
          collected.push(mapped.item)
        }
      }
    }

    const targetedMatches = collected.filter((c) => chapterLowerSet.has(c.chapter.toLowerCase()))
    if (targetedMatches.length >= targetMatchCount) {
      return collected
    }
  }

  // 2. Build subject sources for broader/fallback chapter supply
  const sources: Array<{
    dataset: string
    config: string
    split: string
    maxRows: number
    defaultYear?: number
    whereClause?: string
    isCrossExamPractice?: boolean
  }> = []

  if (params.examTarget === "JEE_MAIN") {
    sources.push({
      dataset: "soughed/jee-main-questions",
      config: normSub.toLowerCase(),
      split: "train",
      maxRows: 700,
    })
    sources.push({
      dataset: "CK0607/2025-Jee-Mains-Question",
      config: "default",
      split: "train",
      maxRows: 250,
      defaultYear: 2025,
    })
    if (normSub === "Mathematics") {
      sources.push({
        dataset: "PhysicsWallahAI/JEE-Main-2025-Math",
        config: "apr",
        split: "test",
        maxRows: 225,
        defaultYear: 2025,
      })
    }
  } else if (params.examTarget === "JEE_ADVANCED") {
    sources.push({
      dataset: "propar2750/jee-advanced",
      config: "default",
      split: "test",
      maxRows: 800,
      whereClause: `"subject"='${normSub}'`,
    })
    sources.push({
      dataset: "daman1209arora/jeebench",
      config: "default",
      split: "test",
      maxRows: 515,
    })
  } else if (params.examTarget === "NEET" || normSub === "Biology") {
    const isNativeNeet = params.examTarget === "NEET"
    sources.push({
      dataset: "geekyrakshit/indian-entrance-exams-benchmark",
      config: "reneet2026-code50",
      split: "validation",
      maxRows: 180,
      defaultYear: 2026,
      isCrossExamPractice: !isNativeNeet,
    })
    sources.push({
      dataset: "geekyrakshit/indian-entrance-exams-benchmark",
      config: "neet2025-code46",
      split: "validation",
      maxRows: 180,
      defaultYear: 2025,
      isCrossExamPractice: !isNativeNeet,
    })
    sources.push({
      dataset: "geekyrakshit/indian-entrance-exams-benchmark",
      config: "neet2026-code11",
      split: "validation",
      maxRows: 180,
      defaultYear: 2026,
      isCrossExamPractice: !isNativeNeet,
    })
    if (normSub === "Biology") {
      sources.push({
        dataset: "sweatSmile/neet-biology-qa",
        config: "default",
        split: "train",
        maxRows: 800,
        isCrossExamPractice: true,
      })
    }
  } else if (ruhSub && requestedChapters.length === 0) {
    // Full-syllabus Chapter-Wise practice fallback for MHT_CET / CBSE_BOARD PCM
    sources.push({
      dataset: "soughed/jee-main-questions",
      config: normSub.toLowerCase(),
      split: "train",
      maxRows: 400,
      isCrossExamPractice: true,
    })
  }

  for (const src of sources) {
    try {
      const filteredRows = src.whereClause
        ? await tryFilterHfRows({
            dataset: src.dataset,
            config: src.config,
            split: src.split,
            whereClause: src.whereClause,
            length: 100,
            hfToken: params.hfToken,
          })
        : null

      const rows =
        filteredRows && filteredRows.length > 0
          ? filteredRows
          : await fetchAllSplitRowsParallel({
              dataset: src.dataset,
              config: src.config,
              split: src.split,
              maxRows: src.maxRows,
              hfToken: params.hfToken,
            })

      for (const r of rows) {
        const mapped = mapHfRowToBankItem(r, {
          dataset: src.dataset,
          config: src.config,
          split: src.split,
          examTargets: [params.examTarget],
          defaultSubject: normSub,
          defaultPyqYear: src.isCrossExamPractice ? null : (src.defaultYear ?? null),
          isPYQ: !src.isCrossExamPractice,
          skipImageQuestions: true,
        })
        if (!mapped.item) continue
        if (mapped.item.subject !== normSub) continue
        if (src.isCrossExamPractice) {
          mapped.item.isPYQ = false
          mapped.item.pyqYear = null
          mapped.item.pyqReference = "Chapter Practice (HF Pure Text)"
        }
        collected.push(mapped.item)
      }

      const matchCount =
        chapterLowerSet.size === 0
          ? collected.length
          : collected.filter((c) => chapterLowerSet.has(c.chapter.toLowerCase())).length
      if (matchCount >= targetMatchCount) break
    } catch {
      // Ignore transient source error and proceed to next source
    }
  }

  return collected
}
