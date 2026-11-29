import { escapeRegex } from '../../core/utils/escapeRegex.js';
import User from './users.model.js';

export const createUser = (data) => User.create(data);

export const findUserById = (id) => User.findById(id);

// passwordHash is `select: false` on the schema, so it must be requested explicitly.
export const findUserByIdWithPassword = (id) => User.findById(id).select('+passwordHash');

export const findUserByEmail = (email) => User.findOne({ email });

export const findUserByEmailWithPassword = (email) => User.findOne({ email }).select('+passwordHash');

export const updateLastLogin = (id) => {
  const now = new Date();
  return User.updateOne({ _id: id }, { $set: { lastLoginAt: now, lastActiveAt: now } });
};

export const updateLastActive = (id) => User.updateOne({ _id: id }, { $set: { lastActiveAt: new Date() } });

// Returns the updated document.
export const updateUserById = (id, data) =>
  User.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after', runValidators: true });

export const deleteUserById = (id) => User.deleteOne({ _id: id });

// ---- Password reset ----

export const setPasswordResetToken = (id, tokenHash, expiresAt) =>
  User.updateOne({ _id: id }, { $set: { passwordResetTokenHash: tokenHash, passwordResetExpiresAt: expiresAt } });

// Only matches a token that has not expired yet.
export const findUserByValidResetToken = (tokenHash) =>
  User.findOne({ passwordResetTokenHash: tokenHash, passwordResetExpiresAt: { $gt: new Date() } });

// Sets the new password and removes the reset token in one write, so a link works only once.
export const updatePasswordAndClearReset = (id, passwordHash) =>
  User.updateOne(
    { _id: id },
    { $set: { passwordHash }, $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 } }
  );

// ---- Platform admin (read through users/index.js by the admin module) ----

const ADMIN_SORTS = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  name: { name: 1, _id: 1 },
  lastActive: { lastActiveAt: -1, _id: -1 },
};

const ADMIN_FIELDS = 'name email avatar status platformRole createdAt lastLoginAt lastActiveAt';

export const listUsersForAdmin = async ({ q, status, role, sort }, { skip, limit }) => {
  const filter = {
    ...(q && { $or: [{ name: { $regex: escapeRegex(q), $options: 'i' } }, { email: { $regex: escapeRegex(q), $options: 'i' } }] }),
    ...(status && { status }),
    ...(role && { platformRole: role }),
  };
  const [users, total] = await Promise.all([
    User.find(filter).sort(ADMIN_SORTS[sort]).skip(skip).limit(limit).select(ADMIN_FIELDS).lean(),
    User.countDocuments(filter),
  ]);
  return { users, total };
};

export const countUsers = (filter = {}) => User.countDocuments(filter);

// Sign-ups per calendar day (UTC) since `since`: [{ _id: '2026-11-14', count }].
export const signupsPerDay = (since) =>
  User.aggregate([
    { $match: { createdAt: { $gte: since } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } }, count: { $sum: 1 } } },
  ]);

export const setStatus = (id, status) =>
  User.findByIdAndUpdate(id, { $set: { status } }, { returnDocument: 'after' }).select(ADMIN_FIELDS).lean();

export const setPlatformRoleByEmail = (email, platformRole) =>
  User.findOneAndUpdate({ email: email.trim().toLowerCase() }, { $set: { platformRole } }, { returnDocument: 'after' }).lean();
