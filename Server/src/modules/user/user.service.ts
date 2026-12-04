import bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { memoryStore, isDbConfigured } from '../../lib/dbStore.js';
import { AppError } from '../../lib/AppError.js';
import { TokenPayload, signToken, computePasswordVersion } from '../../lib/auth.js';
import { IUpdateProfile } from './user.interface.js';

const USER_PROFILE_SELECT = {
  id: true,
  name: true,
  fatherName: true,
  district: true,
  upazila: true,
  institution: true,
  email: true,
  phone: true,
  facebookUrl: true,
  role: true,
  updatedAt: true,
} as const;

async function executeProfileUpdate(
  userPayload: TokenPayload,
  payload: IUpdateProfile
): Promise<{ user: any; rotatedToken?: string }> {
  const updateData: any = {};
  if (payload.name) updateData.name = payload.name;
  if (payload.fatherName) updateData.fatherName = payload.fatherName;
  if (payload.district) updateData.district = payload.district;
  if (payload.upazila) updateData.upazila = payload.upazila;
  if (payload.institution) updateData.institution = payload.institution;
  if (payload.phone) updateData.phone = payload.phone;
  if (payload.facebookUrl) updateData.facebookUrl = payload.facebookUrl;

  const isChangingPassword = Boolean(payload.password && payload.password.length >= 6);
  let newHash: string | undefined;

  if (isDbConfigured) {
    if (isChangingPassword) {
      const existing = await prisma.user.findUnique({
        where: { id: userPayload.userId },
        select: { id: true, passwordHash: true },
      });

      if (!existing) {
        throw new AppError(404, 'ব্যবহারকারী খুঁজে পাওয়া যায়নি।');
      }

      const validCurrent =
        Boolean(payload.currentPassword) &&
        (await bcrypt.compare(payload.currentPassword!, existing.passwordHash));
      if (!validCurrent) {
        throw new AppError(401, 'বর্তমান পাসওয়ার্ড সঠিক নয়।');
      }

      newHash = await bcrypt.hash(payload.password!, 10);
      updateData.passwordHash = newHash;
    }

    const updatedUser = await prisma.user.update({
      where: { id: userPayload.userId },
      data: updateData,
      select: USER_PROFILE_SELECT,
    });

    const rotatedToken = newHash
      ? signToken({
          userId: updatedUser.id,
          email: updatedUser.email,
          role: updatedUser.role,
          name: updatedUser.name,
          pwdVer: computePasswordVersion(newHash),
        })
      : undefined;

    return { user: updatedUser, rotatedToken };
  }

  const existing = memoryStore.users.get(userPayload.userId);
  newHash = existing?.passwordHash;

  if (isChangingPassword) {
    if (!existing) {
      throw new AppError(404, 'ব্যবহারকারী খুঁজে পাওয়া যায়নি।');
    }

    const validCurrent =
      Boolean(payload.currentPassword) &&
      (await bcrypt.compare(payload.currentPassword!, existing.passwordHash));
    if (!validCurrent) {
      throw new AppError(401, 'বর্তমান পাসওয়ার্ড সঠিক নয়।');
    }

    newHash = await bcrypt.hash(payload.password!, 10);
  }

  const updatedRecord = {
    ...(existing || {
      id: userPayload.userId,
      email: userPayload.email,
      role: userPayload.role as 'STUDENT' | 'ADMIN',
      createdAt: new Date(),
    }),
    ...updateData,
    passwordHash: newHash || '',
    updatedAt: new Date(),
  };

  memoryStore.users.set(userPayload.userId, updatedRecord);
  const { passwordHash: _, ...safeUser } = updatedRecord;

  const rotatedToken =
    isChangingPassword && newHash
      ? signToken({
          userId: safeUser.id,
          email: safeUser.email,
          role: safeUser.role as Role,
          name: safeUser.name,
          pwdVer: computePasswordVersion(newHash),
        })
      : undefined;

  return { user: safeUser, rotatedToken };
}

const updateUserProfile = async (userPayload: TokenPayload, payload: IUpdateProfile) => {
  const { user } = await executeProfileUpdate(userPayload, payload);
  return user;
};

const updateUserProfileWithSession = executeProfileUpdate;

export const UserService = {
  updateUserProfile,
  updateUserProfileWithSession,
};
