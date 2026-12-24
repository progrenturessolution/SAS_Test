import mongoose, { Schema, Document } from "mongoose"
import type { CanonicalDbType, CanonicalDifficulty, CanonicalFormat } from "@/lib/ai/canonicalSchema"

export interface IQuestionBankItem extends Document {
  questionNumber?: number
  examTargets: string[]
  subject: string
  classLevel: string
  chapter: string
  topic?: string
  isPYQ: boolean
  pyqYear?: number | null
  pyqReference?: string
  questionFormat: CanonicalFormat | string
  type: CanonicalDbType | string
  difficulty: CanonicalDifficulty | string
  questionText: string
  questionImage?: string
  options?: string[]
  optionImages?: string[]
  correctAnswer: string | string[]
  assertionText?: string
  reasonText?: string
  blanks?: { id: number; label?: string; answer: string; alsoAccept?: string[]; caseInsensitive?: boolean }[]
  caseInsensitive?: boolean
  modelAnswer?: string
  rubric?: string[]
  wordLimit?: number
  explanation?: string
  marks: number
  negativeMark: number
  stemHash: string
  sourceFile?: string
  uploadedBy?: string
  isActive: boolean
  createdAt: Date
  updatedAt: Date
}

const QuestionBankItemSchema = new Schema<IQuestionBankItem>(
  {
    questionNumber: {
      type: Number,
      index: true,
    },
    examTargets: {
      type: [String],
      required: true,
      default: ["NEET"],
      index: true,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    classLevel: {
      type: String,
      default: "12",
      trim: true,
      index: true,
    },
    chapter: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    topic: {
      type: String,
      trim: true,
    },
    isPYQ: {
      type: Boolean,
      default: true,
      index: true,
    },
    pyqYear: {
      type: Number,
      min: 1990,
      max: 2035,
      default: null,
      index: true,
    },
    pyqReference: {
      type: String,
      trim: true,
      default: "",
    },
    questionFormat: {
      type: String,
      default: "mcq_single",
      index: true,
    },
    type: {
      type: String,
      enum: ["mcq", "mcq_multi", "assertion", "truefalse", "fillblanks", "descriptive", "diagram", "coding"],
      default: "mcq",
      index: true,
    },
    difficulty: {
      type: String,
      enum: ["easy", "medium", "hard"],
      default: "medium",
      index: true,
    },
    questionText: {
      type: String,
      required: true,
      trim: true,
    },
    questionImage: {
      type: String,
      trim: true,
    },
    options: {
      type: [String],
      default: [],
    },
    optionImages: {
      type: [String],
      default: [],
    },
    correctAnswer: {
      type: Schema.Types.Mixed,
      required: true,
    },
    assertionText: {
      type: String,
      trim: true,
    },
    reasonText: {
      type: String,
      trim: true,
    },
    blanks: [
      {
        id: Number,
        label: String,
        answer: String,
        alsoAccept: [String],
        caseInsensitive: { type: Boolean, default: true },
      },
    ],
    caseInsensitive: {
      type: Boolean,
      default: true,
    },
    modelAnswer: {
      type: String,
      trim: true,
    },
    rubric: {
      type: [String],
      default: [],
    },
    wordLimit: {
      type: Number,
    },
    explanation: {
      type: String,
      default: "",
    },
    marks: {
      type: Number,
      default: 4,
      min: 1,
    },
    negativeMark: {
      type: Number,
      default: 1,
      min: 0,
    },
    stemHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    sourceFile: {
      type: String,
      trim: true,
    },
    uploadedBy: {
      type: String,
      trim: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  { timestamps: true }
)

QuestionBankItemSchema.index({ isActive: 1, examTargets: 1, subject: 1, classLevel: 1, chapter: 1 })
QuestionBankItemSchema.index({ isActive: 1, examTargets: 1, subject: 1, isPYQ: 1, pyqYear: 1 })

if (
  mongoose.models.QuestionBankItem &&
  (!(mongoose.models.QuestionBankItem as any).schema?.paths?.optionImages ||
    !(mongoose.models.QuestionBankItem as any).schema?.paths?.questionNumber)
) {
  mongoose.deleteModel("QuestionBankItem")
}
const QuestionBankItem =
  (mongoose.models.QuestionBankItem as mongoose.Model<IQuestionBankItem>) ||
  mongoose.model<IQuestionBankItem>("QuestionBankItem", QuestionBankItemSchema)

export default QuestionBankItem

