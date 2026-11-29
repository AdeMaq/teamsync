import asyncHandler from '../../core/utils/asyncHandler.js';
import { sendSuccess } from '../../core/utils/apiResponse.js';
import * as adminService from './admin.service.js';

// req.admin is set by requirePlatformAdmin.

export const stats = asyncHandler(async (_req, res) => {
  sendSuccess(res, await adminService.getStats());
});

export const listUsers = asyncHandler(async (req, res) => {
  sendSuccess(res, await adminService.listUsers(req.valid.query));
});

export const suspendUser = asyncHandler(async (req, res) => {
  sendSuccess(res, { user: await adminService.suspendUser(req.admin, req.params.id) });
});

export const reactivateUser = asyncHandler(async (req, res) => {
  sendSuccess(res, { user: await adminService.reactivateUser(req.admin, req.params.id) });
});

export const deleteUser = asyncHandler(async (req, res) => {
  await adminService.deleteUser(req.admin, req.params.id);
  sendSuccess(res, null);
});

export const listWorkspaces = asyncHandler(async (req, res) => {
  sendSuccess(res, await adminService.listWorkspaces(req.valid.query));
});

export const changePlan = asyncHandler(async (req, res) => {
  sendSuccess(res, { workspace: await adminService.changePlan(req.admin, req.params.id, req.body.plan) });
});
