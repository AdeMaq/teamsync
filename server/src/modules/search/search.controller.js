import asyncHandler from '../../core/utils/asyncHandler.js';
import { sendSuccess } from '../../core/utils/apiResponse.js';
import * as searchService from './search.service.js';

// req.workspace is set by requireWorkspacePermission.
export const search = asyncHandler(async (req, res) => {
  sendSuccess(res, await searchService.searchWorkspace(req.workspace.id, req.user.id, req.valid.query.q));
});
