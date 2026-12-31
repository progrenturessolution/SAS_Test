import mongoose, { Schema, Document } from "mongoose"
import type { ExamTimingMode, TimingGroupConfig } from "@/lib/examTiming"

export interface IQuestion {
  _id?: string
  type: "mcq" | "mcq_multi" | "assertion" | "truefalse" | "descriptive" | "fillblanks" | "diagram" | "coding"
  questionFormat?: string
  assertionText?: string
  reasonText?: string
  questionText: string
  explanation?: string
  chapter?: string
  topic?: string
  subject?: string
  grade?: string
  classLevel?: string
  options?: string[]
  correctAnswer?: string | string[]
  modelAnswer?: string
  rubric?: string[]
  caseInsensitive?: boolean
  pyqReference?: string
  learningObjective?: string
  marks: number
  difficulty?: "easy" | "medium" | "hard"
  wordLimit?: number
  blanks?: { id: number; label: string; answer: string; alsoAccept?: string[] }[]
  codeTemplate?: string
  codeTemplates?: Record<string, string>
  testCases?: { input: string; expectedOutput: string; hidden?: boolean }[]
  constraints?: string[]
  timeLimit?: number
  memoryLimit?: number
  scoringMode?: "all" | "partial"
  negativeMark?: number // Negative marks for this specific question
  driverCode?: Record<string, string>
  languages?: string[]
  questionImage?: string
  optionImages?: string[]
  codeSnippet?: string
  codeLanguage?: string
}

export interface IExam extends Document {
  title: string
  examType: string
  subject: string
  description: string
  instructions: string[]
  duration: number
  minDuration?: number
  totalMarks: number
  passMarks: number
  status: "draft" | "active" | "closed"
  sections: {
    name: string
    title?: string
    subject?: string
    duration?: number
    type: "mcq" | "mcq_multi" | "assertion" | "truefalse" | "descriptive" | "fillblanks" | "diagram" | "coding"
    questionRange: string
    negativeMarking?: boolean
    sectionNegativeMark?: number // Default negative marks for all questions in this section
    questions: IQuestion[]
  }[]
  proctoring: {
    enabled: boolean
    faceDetection: boolean
    tabSwitch: boolean
    fullscreenExit: boolean
    maxWarnings: number
  }
  settings: {
    minDuration?: number
    randomize: boolean
    showResults: boolean
    resultsPublished?: boolean
    allowReview: boolean
    negativeMarking: boolean
    timingMode?: ExamTimingMode
    timingGroups?: TimingGroupConfig[]
    allowCalculator?: boolean
    enableCalculator?: boolean
    startDate?: Date
    startTime?: string
    endDate?: Date
    endTime?: string
    proctoring?: {
      faceDetection: boolean
      tabSwitch: boolean
      fullscreen: boolean
      aiProctoring: boolean
      maxWarnings?: number
    }
    competitiveGenerator?: {
      selectedExam: string
      selectedGrade: string
      selectedSubjects: string[]
      selectedSubject: string
      activeSubjectTab: string
      selectedChapters: string[]
      selectedTopics: string[]
      uploadedSyllabusText: string
      uploadedPdf: { name: string; size: number; wordCount: number } | null
      blueprintFormats: { id: string; label: string; checked: boolean; count: number; marks: number }[]
      subjectDist: Record<string, { questions: number; marksPerQuestion: number; marks: number }>
      class11Weightage: number
      class12Weightage: number
      questionCount: number
      difficulty: string
      pattern: string
      focusPYQ: boolean
      pyqYears?: string[]
      generationMode?: "manual" | "auto" | "bank" | string
      bankFilterMode?: "all" | "pyq_only" | "practice_only"
      subjectTypeDist?: Record<string, unknown[]>
      timingMode?: ExamTimingMode
      timingGroups?: TimingGroupConfig[]
      sectionDurations?: Record<string, number>
    }
  }
  createdBy: string
  createdByName?: string
  createdByRole?: string
  instituteId?: mongoose.Types.ObjectId | string
  departmentId?: mongoose.Types.ObjectId | string
  isStudentPractice?: boolean
  studentOwnerId?: mongoose.Types.ObjectId | string
  quotaConsumed?: number
  editCount?: number
  aiRegeneratedEditCount?: number
  lastChargedEditBatchId?: string
  sharedWith?: string[]
  createdAt: Date
  updatedAt: Date
  class?: string
  questionsPerMin?: number
}

const QuestionSchema = new Schema<IQuestion>({
  type: { type: String, enum: ["mcq", "mcq_multi", "assertion", "truefalse", "descriptive", "fillblanks", "diagram", "coding"], required: true },
  topic: String,
  classLevel: String,
  modelAnswer: String,
  rubric: [String],
  caseInsensitive: { type: Boolean, default: true },
  pyqReference: String,
  learningObjective: String,
  questionFormat: String,
  assertionText: String,
  reasonText: String,
  questionText: { type: String, required: true },
  explanation: String,
  chapter: String,
  subject: String,
  grade: String,
  options: [String],
  correctAnswer: Schema.Types.Mixed,
  marks: { type: Number, required: true, default: 1 },
  difficulty: { type: String, enum: ["easy", "medium", "hard"], default: "medium" },
  wordLimit: Number,
  blanks: [{ id: Number, label: String, answer: String, alsoAccept: [String] }],
  codeTemplate: String,
  codeTemplates: { type: Map, of: String },
  testCases: [{ input: String, expectedOutput: String, hidden: Boolean }],
  constraints: [String],
  timeLimit: Number,
  memoryLimit: Number,
  scoringMode: { type: String, enum: ["all", "partial"], default: "partial" },
  negativeMark: { type: Number, default: 0 },
  driverCode: { type: Map, of: String },
  languages: [String],
  questionImage: String,
  optionImages: [String],
  codeSnippet: String,
  codeLanguage: String,
})

const ExamSchema = new Schema<IExam>(
  {
    title: { type: String, required: true },
    examType: { type: String, default: "CUSTOM" },
    subject: { type: String, default: "" },
    description: { type: String, default: "" },
    instructions: [String],
    duration: { type: Number, required: true },
    minDuration: { type: Number },
    totalMarks: { type: Number, required: true },
    passMarks: { type: Number, required: true },
    status: { type: String, enum: ["draft", "active", "closed"], default: "draft" },
    class: String,
    questionsPerMin: { type: Number },
    sections: [
      {
        name: String,
        title: String,
        subject: String,
        duration: { type: Number, min: 0 },
        type: { type: String, enum: ["mcq", "mcq_multi", "assertion", "truefalse", "descriptive", "fillblanks", "diagram", "coding"] },
        questionRange: String,
        negativeMarking: { type: Boolean, default: false },
        sectionNegativeMark: { type: Number, default: 0 },
        questions: [QuestionSchema],
      },
    ],
    proctoring: {
      enabled: { type: Boolean, default: true },
      faceDetection: { type: Boolean, default: true },
      tabSwitch: { type: Boolean, default: true },
      fullscreenExit: { type: Boolean, default: true },
      maxWarnings: { type: Number, default: 3 },
    },
    settings: {
      minDuration: { type: Number },
      randomize: { type: Boolean, default: false },
      showResults: { type: Boolean, default: true },
      resultsPublished: { type: Boolean, default: false },
      allowReview: { type: Boolean, default: false },
      negativeMarking: { type: Boolean, default: false },
      timingMode: { type: String, enum: ["combined", "section_wise", "grouped"], default: "combined" },
      timingGroups: [
        {
          id: { type: String },
          label: { type: String },
          subjects: [String],
          duration: { type: Number, min: 1 },
        },
      ],
      allowCalculator: { type: Boolean, default: false },
      enableCalculator: { type: Boolean, default: false },
      startDate: { type: Date },
      startTime: { type: String },
      endDate: { type: Date },
      endTime: { type: String },
      proctoring: {
        faceDetection: { type: Boolean, default: true },
        tabSwitch: { type: Boolean, default: true },
        fullscreen: { type: Boolean, default: true },
        aiProctoring: { type: Boolean, default: false },
        maxWarnings: { type: Number, default: 3, min: 1, max: 50 },
      },
      competitiveGenerator: { type: Schema.Types.Mixed },
    },
    createdBy: { type: String, required: true, index: true },
    createdByName: { type: String, trim: true },
    createdByRole: { type: String, trim: true },
    instituteId: { type: Schema.Types.ObjectId, ref: "Institute", index: true },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department", index: true },
    isStudentPractice: { type: Boolean, default: false, index: true },
    studentOwnerId: { type: Schema.Types.ObjectId, ref: "User", index: true },
    quotaConsumed: { type: Number, default: 1, min: 1 },
    editCount: { type: Number, default: 0, min: 0 },
    aiRegeneratedEditCount: { type: Number, default: 0, min: 0 },
    lastChargedEditBatchId: { type: String, default: "" },
    sharedWith: [{ type: String }],
  },
  { timestamps: true }
)

// Safe model registration: reuse an already-registered model to prevent
// OverwriteModelError on hot-reloads and serverless cold-start race conditions.
if (mongoose.models.Exam) {
  mongoose.deleteModel("Exam")
}
const Exam = mongoose.model<IExam>("Exam", ExamSchema)

export default Exam
