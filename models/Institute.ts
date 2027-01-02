import mongoose, { Schema, Document, Types } from "mongoose"

export type OrganizationType = "coaching" | "college"

export interface IInstituteLimits {
  maxStudents: number
  maxExams: number
  maxDepartments?: number
  examTypes: string[]
  customQuestionTypes: ("mcq" | "assertion" | "truefalse" | "descriptive" | "fillblanks" | "coding")[]
  features: {
    neetJeeGenerator: boolean
    aiProctoring: boolean
    pdfImport: boolean
    departmentalExams?: boolean
    aspirantsManagement?: boolean
    teamManagement?: boolean
    customLogo?: boolean
    customThemeColor?: boolean
  }
}

export interface IInstituteSmsGateway {
  enabled: boolean
  provider: "textbee"
  apiKey?: string
  deviceId?: string
  simSlotIndex?: number | null
}

export interface IInstitute extends Document {
  name: string
  organizationType: OrganizationType

  code: string
  email: string
  adminPassword?: string
  phone?: string
  address?: string
  city?: string
  contactPerson?: string
  logo?: string
  themeColor?: string
  smsGateway?: IInstituteSmsGateway
  limits: IInstituteLimits
  validUntil?: Date
  status: "active" | "suspended" | "expired"
  adminUserId?: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const InstituteSchema = new Schema<IInstitute>(
  {
    name: { type: String, required: true, trim: true },
    organizationType: {
      type: String,
      enum: ["coaching", "college"],
      default: "coaching",
    },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    adminPassword: { type: String, trim: true },
    phone: { type: String, trim: true },
    address: { type: String, trim: true },
    city: { type: String, trim: true },
    contactPerson: { type: String, trim: true },
    logo: { type: String },
    themeColor: { type: String, default: "#2D3A4A" },
    smsGateway: {
      enabled: { type: Boolean, default: false },
      provider: { type: String, enum: ["textbee"], default: "textbee" },
      apiKey: { type: String, trim: true, default: "" },
      deviceId: { type: String, trim: true, default: "" },
      simSlotIndex: { type: Number, default: null },
    },
    limits: {
      maxStudents: { type: Number, default: 100 },
      maxExams: { type: Number, default: 20 },
      maxDepartments: { type: Number, default: 10 },
      examTypes: {
        type: [String],
        default: ["NEET", "JEE_MAIN", "JEE_ADVANCED", "MHT_CET", "MHT_CET_PCB", "CBSE_BOARD", "CUSTOM"],
      },
      customQuestionTypes: {
        type: [String],
        default: ["mcq", "assertion", "truefalse", "descriptive", "fillblanks", "coding"],
      },
      features: {
        neetJeeGenerator: { type: Boolean, default: true },
        aiProctoring: { type: Boolean, default: true },
        pdfImport: { type: Boolean, default: true },
        departmentalExams: { type: Boolean, default: true },
        aspirantsManagement: { type: Boolean, default: true },
        teamManagement: { type: Boolean, default: true },
        customLogo: { type: Boolean, default: true },
        customThemeColor: { type: Boolean, default: true },
      },
    },
    validUntil: { type: Date },
    status: {
      type: String,
      enum: ["active", "suspended", "expired"],
      default: "active",
    },
    adminUserId: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
)

const existingInstitute = mongoose.models.Institute as mongoose.Model<IInstitute> | undefined
if (
  existingInstitute &&
  (!existingInstitute.schema?.paths?.organizationType ||
    !existingInstitute.schema?.paths?.["smsGateway.apiKey"])
) {
  mongoose.deleteModel("Institute")
}
const Institute =
  (mongoose.models.Institute as mongoose.Model<IInstitute>) ||
  mongoose.model<IInstitute>("Institute", InstituteSchema)

export default Institute
