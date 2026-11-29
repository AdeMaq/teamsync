import ApiError from '../../core/errors/ApiError.js';
import { ERROR_CODES } from '../../core/errors/errorTypes.js';
import { HTTP } from '../../core/constants/httpStatusCodes.js';
import logger from '../../config/logger.js';
import { countAllProjects } from '../projects/index.js';
import { taskTotalsForAdmin } from '../tasks/index.js';
import { usersService } from '../users/index.js';
import {
  countWorkspacesPerUser,
  listWorkspacesForAdmin,
  setPlanAsAdmin,
  workspaceStatsForAdmin,
} from '../workspaces/index.js';

// The platform admin area. It owns no data: it reads and acts through the other modules' public APIs.
// Who may call it is checked by admin.middleware.js; the rules about WHOM an admin may act on live here.

const DAY = 24 * 60 * 60 * 1000;
export const SIGNUP_WEEKS = 8;

const idOf = (value) => String(value?._id ?? value);
const dayStart = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
const dayKey = (date) => date.toISOString().slice(0, 10);
const weekStart = (date) => {
  const day = dayStart(date);
  return new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY); // Monday, UTC
};

// ---- Overview ----

export const getStats = async (now = new Date()) => {
  const today = dayStart(now);
  const daysAgo = (n) => new Date(today.getTime() - n * DAY);
  const firstWeek = new Date(weekStart(now).getTime() - (SIGNUP_WEEKS - 1) * 7 * DAY);

  const [total, suspended, admins, newLast7Days, newLast30Days, activeLast7Days, perDay, workspaces, projects, tasks] =
    await Promise.all([
      usersService.countUsers(),
      usersService.countUsers({ status: 'suspended' }),
      usersService.countUsers({ platformRole: 'admin' }),
      usersService.countUsers({ createdAt: { $gte: daysAgo(6) } }),
      usersService.countUsers({ createdAt: { $gte: daysAgo(29) } }),
      usersService.countUsers({ lastActiveAt: { $gte: daysAgo(6) } }),
      usersService.signupsPerDay(firstWeek),
      workspaceStatsForAdmin(),
      countAllProjects(),
      taskTotalsForAdmin(),
    ]);

  const weeks = Array.from({ length: SIGNUP_WEEKS }, (_, i) => ({
    weekStart: dayKey(new Date(firstWeek.getTime() + i * 7 * DAY)),
    value: 0,
  }));
  for (const { _id: day, count } of perDay) {
    const week = weeks.findLast((w) => w.weekStart <= day);
    if (week) week.value += count;
  }

  return {
    users: { total, active: total - suspended, suspended, admins, newLast7Days, newLast30Days, activeLast7Days },
    workspaces,
    projects: { total: projects },
    tasks,
    signupsPerWeek: weeks,
  };
};

// ---- Users ----

const toAdminUser = (u, workspaceCount) => ({
  _id: idOf(u._id),
  name: u.name,
  email: u.email,
  avatar: u.avatar ?? '',
  status: u.status,
  platformRole: u.platformRole ?? 'user',
  workspaceCount: workspaceCount ?? 0,
  createdAt: u.createdAt,
  lastLoginAt: u.lastLoginAt ?? null,
  lastActiveAt: u.lastActiveAt ?? null,
});

export const listUsers = async ({ q, status, role, sort, page, limit }) => {
  const { users, total } = await usersService.listUsersForAdmin(
    { q, status, role, sort },
    { skip: (page - 1) * limit, limit }
  );
  const counts = users.length ? await countWorkspacesPerUser(users.map((u) => u._id)) : {};
  return { users: users.map((u) => toAdminUser(u, counts[idOf(u._id)])), total, page, limit };
};

// An admin cannot act on their own account, and platform admins cannot act on each other: take the role away
// first (from the command line). Missing users are a 404.
const assertActionable = async (admin, targetId) => {
  if (idOf(admin._id) === idOf(targetId)) {
    throw new ApiError(HTTP.FORBIDDEN, ERROR_CODES.FORBIDDEN, 'You cannot do this to your own account');
  }
  const target = await usersService.findById(targetId);
  if (!target) throw new ApiError(HTTP.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'User not found');
  if (target.platformRole === 'admin') {
    throw new ApiError(HTTP.FORBIDDEN, ERROR_CODES.FORBIDDEN, 'Platform admins cannot be suspended or deleted. Remove their admin role first.');
  }
  return target;
};

const withWorkspaceCount = async (user) => toAdminUser(user, (await countWorkspacesPerUser([user._id]))[idOf(user._id)]);

export const suspendUser = async (admin, userId) => {
  await assertActionable(admin, userId);
  const user = await usersService.suspendUser(userId);
  logger.info(`admin ${idOf(admin._id)} suspended user ${userId}`);
  return withWorkspaceCount(user);
};

export const reactivateUser = async (admin, userId) => {
  await assertActionable(admin, userId);
  const user = await usersService.reactivateUser(userId);
  logger.info(`admin ${idOf(admin._id)} reactivated user ${userId}`);
  return withWorkspaceCount(user);
};

// The same clean-up as deleting your own account: owned workspaces pass to the next most senior member.
export const deleteUser = async (admin, userId) => {
  await assertActionable(admin, userId);
  await usersService.deleteUserAsAdmin(userId);
  logger.info(`admin ${idOf(admin._id)} deleted user ${userId}`);
};

// ---- Workspaces and plans ----

export const listWorkspaces = ({ q, plan, sort, page, limit }) => listWorkspacesForAdmin({ q, plan, sort }, { page, limit });

export const changePlan = async (admin, workspaceId, plan) => {
  const workspace = await setPlanAsAdmin(workspaceId, plan);
  logger.info(`admin ${idOf(admin._id)} moved workspace ${workspaceId} to the ${plan} plan`);
  return workspace;
};
