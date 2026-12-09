import mongoose, { Schema, Document, Types } from "mongoose"

export interface IDepartmentLimits {
  maxStudents?: number
  maxExams?: number
}

export interface IDepartment extends Document {
  name: string
  code: string
  description?: string
  instituteId: Types.ObjectId
  adminUserId?: Types.ObjectId
  hodName?: string
  hodEmail?: string
  hodPassword?: string
  status: "active" | "suspended"
  limits?: IDepartmentLimits
  createdAt: Date
  updatedAt: Date
}

const DepartmentSchema = new Schema<IDepartment>(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    description: { type: String, default: "", trim: true },
    instituteId: { type: Schema.Types.ObjectId, ref: "Institute", required: true, index: true },
    adminUserId: { type: Schema.Types.ObjectId, ref: "User" },
    hodName: { type: String, default: "", trim: true },
    hodEmail: { type: String, lowercase: true, trim: true, default: "" },
    hodPassword: { type: String, default: "", trim: true },
    status: {
      type: String,
      enum: ["active", "suspended"],
      default: "active",
    },
    limits: {
      maxStudents: { type: Number },
      maxExams: { type: Number },
    },
  },
  { timestamps: true }
)

DepartmentSchema.index({ instituteId: 1, code: 1 }, { unique: true })
DepartmentSchema.index({ instituteId: 1, status: 1 })

const existingDept = mongoose.models.Department as mongoose.Model<IDepartment> | undefined
if (existingDept && !existingDept.schema?.paths?.hodPassword) {
  mongoose.deleteModel("Department")
}
const Department =
  (mongoose.models.Department as mongoose.Model<IDepartment>) ||
  mongoose.model<IDepartment>("Department", DepartmentSchema)

export default Department

