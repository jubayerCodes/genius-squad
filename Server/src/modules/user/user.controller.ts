import { Request, Response } from 'express';
import { catchAsync } from '../../lib/catchAsync.js';
import { sendResponse } from '../../lib/sendResponse.js';
import { UserService } from './user.service.js';
import { AUTH_COOKIE_NAME, getAuthCookieOptions } from '../../lib/auth.js';

const updateProfile = catchAsync(async (req: Request, res: Response) => {
  const { user: updatedUser, rotatedToken } = await UserService.updateUserProfileWithSession(
    req.user!,
    req.body
  );

  if (rotatedToken) {
    res.cookie(AUTH_COOKIE_NAME, rotatedToken, getAuthCookieOptions());
  }

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'প্রোফাইল সফলভাবে আপডেট করা হয়েছে।',
    data: { user: updatedUser },
  });
});

export const UserController = {
  updateProfile,
};
