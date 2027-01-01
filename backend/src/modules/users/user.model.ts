import { type HydratedDocument, model, Schema, type Types } from 'mongoose';

export const ROLES = ['ADMIN', 'EMPLOYEE'] as const;
export type Role = (typeof ROLES)[number];

export const USER_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

/** Index names are part of the code contract: src/db/errors.ts maps them to API error codes. */
export const USER_INDEX = {
  email: 'uniq_email',
  employeeCode: 'uniq_employee_code',
  statusRole: 'status_role',
} as const;

/** A user is both a login identity and an employee profile (ADR-002). */
export interface UserAttrs {
  employeeCode: string;
  email: string;
  passwordHash: string;
  fullName: string;
  role: Role;
  status: UserStatus;
  department: string | null;
  designation: string | null;
  phone: string | null;
  joinedOn: Date | null;
  tokenVersion: number;
  /**
   * Set when an admin sets the password (create, reset); cleared when the user changes it. While set,
   * the API only allows /auth/me and changing the password (authenticate middleware).
   */
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
  deactivatedAt: Date | null;
  deactivatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<UserAttrs>;

/** Strips fields that must never leave the data layer, as a second line of defence behind the DTO mapper. */
function hideSecrets(_doc: unknown, ret: Record<string, unknown>): Record<string, unknown> {
  delete ret.passwordHash;
  delete ret.tokenVersion;
  return ret;
}

const userSchema = new Schema<UserAttrs>(
  {
    employeeCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      match: /^[A-Z0-9-]{3,20}$/,
      immutable: true,
    },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    role: { type: String, enum: ROLES, required: true, default: 'EMPLOYEE' },
    status: { type: String, enum: USER_STATUSES, required: true, default: 'ACTIVE' },
    department: { type: String, trim: true, maxlength: 100, default: null },
    designation: { type: String, trim: true, maxlength: 100, default: null },
    phone: { type: String, trim: true, maxlength: 20, match: /^[0-9+\-() ]+$/, default: null },
    joinedOn: { type: Date, default: null },
    tokenVersion: { type: Number, required: true, min: 0, default: 0 },
    mustChangePassword: { type: Boolean, required: true, default: false },
    lastLoginAt: { type: Date, default: null },
    deactivatedAt: { type: Date, default: null },
    deactivatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'users',
    timestamps: true,
    strict: 'throw',
    toJSON: { transform: hideSecrets },
    toObject: { transform: hideSecrets },
  },
);

// Uniqueness is declared here only (not with `unique: true` on the fields) so each index has a stable name.
userSchema.index({ email: 1 }, { unique: true, name: USER_INDEX.email });
userSchema.index({ employeeCode: 1 }, { unique: true, name: USER_INDEX.employeeCode });
userSchema.index({ status: 1, role: 1 }, { name: USER_INDEX.statusRole });

export const User = model<UserAttrs>('User', userSchema);
