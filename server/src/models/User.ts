import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { USERNAME_MAX, USERNAME_MIN, usernameKey } from '@ipl/shared';

export const USER_ROLES = ['user', 'admin'] as const;

const userSchema = new Schema(
  {
    /** Display name exactly as the user typed it, e.g. "Rahul". */
    username: {
      type: String,
      required: true,
      trim: true,
      minlength: USERNAME_MIN,
      maxlength: USERNAME_MAX,
      match: /^[A-Za-z0-9_]+$/,
    },
    /**
     * Lowercased username: the unique login key. "Rahul", "rahul" and "RAHUL" are one account,
     * which also prevents look-alike impersonation accounts.
     */
    usernameKey: { type: String, required: true, unique: true },
    // Excluded from queries by default; must be requested explicitly with .select('+passwordHash').
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: USER_ROLES, default: 'user', required: true },
    /** When the user's last open app connection closed: drives the "N updates while you were away" banner. */
    lastActiveAt: { type: Date },
  },
  { timestamps: true },
);

// Derive the key from the display name, so the two can never drift apart.
userSchema.pre('validate', function () {
  if (this.username) this.usernameKey = usernameKey(this.username);
});

export type User = InferSchemaType<typeof userSchema>;
export type UserDoc = HydratedDocument<User>;
export const UserModel = model('User', userSchema);
