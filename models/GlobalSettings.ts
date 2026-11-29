import mongoose, { Schema, Document } from "mongoose"

export interface IGlobalSettings extends Document {
  platformName: string
  supportEmail: string
  supportPhone: string
  proctoring: {
    faceDetection: boolean
    tabSwitch: boolean
    fullscreen: boolean
    mobileFaceDetection: boolean
    maxWarnings: number
  }
  supportAutoReply?: {
    enabled: boolean
    soundEnabled: boolean
    customMessage?: string
  }
  updatedAt: Date
}

const GlobalSettingsSchema = new Schema<IGlobalSettings>(
  {
    platformName: { type: String, default: "Progrentures Exam Platform" },
    supportEmail: { type: String, default: "support@progrentures.com" },
    supportPhone: { type: String, default: "+91 93094 70958" },
    proctoring: {
      faceDetection: { type: Boolean, default: true },
      tabSwitch: { type: Boolean, default: true },
      fullscreen: { type: Boolean, default: true },
      mobileFaceDetection: { type: Boolean, default: false },
      maxWarnings: { type: Number, default: 3 },
    },
    supportAutoReply: {
      enabled: { type: Boolean, default: true },
      soundEnabled: { type: Boolean, default: true },
      customMessage: { type: String, default: "", trim: true },
    },
  },
  { timestamps: true }
)

if (mongoose.models.GlobalSettings) {
  const paths = (mongoose.models.GlobalSettings as any).schema?.paths || {}
  if (!paths["supportAutoReply.enabled"]) {
    delete (mongoose.models as any).GlobalSettings
  }
}

const GlobalSettings =
  (mongoose.models.GlobalSettings as mongoose.Model<IGlobalSettings>) ||
  mongoose.model<IGlobalSettings>("GlobalSettings", GlobalSettingsSchema)

export default GlobalSettings
