import ApiError from '../../core/errors/ApiError.js';
import { ERROR_CODES } from '../../core/errors/errorTypes.js';
import { HTTP } from '../../core/constants/httpStatusCodes.js';
import { usersService } from '../users/index.js';

// Guards /api/v1/admin. The role is read from the database on every request (not from the token), so revoking it
// works at once. Anyone else gets a 404, so the admin area does not reveal that it exists.
// Run requireAuth first. Sets req.admin (the admin's user document).
export const requirePlatformAdmin = async (req, _res, next) => {
  try {
    const user = await usersService.findById(req.user.id);
    if (!user || user.platformRole !== 'admin' || user.status === 'suspended') {
      throw new ApiError(HTTP.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Not found');
    }
    req.admin = user;
    next();
  } catch (err) {
    next(err);
  }
};
