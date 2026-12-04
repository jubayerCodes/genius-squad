import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  course: {
    findUnique: vi.fn(),
  },
  enrollment: {
    findUnique: vi.fn(),
    create: vi.fn(),
  },
}));

vi.mock('../../src/lib/prisma.js', () => ({
  prisma: mockPrisma,
  default: mockPrisma,
}));

vi.mock('../../src/lib/dbStore.js', () => ({
  isDbConfigured: true,
  memoryStore: {
    users: new Map(),
    enrollments: new Map(),
  },
}));

import { AdminService } from '../../src/modules/admin/admin.service.js';
import { EnrollmentService } from '../../src/modules/enrollment/enrollment.service.js';
import { UserService } from '../../src/modules/user/user.service.js';
import { AppError } from '../../src/lib/AppError.js';
import type { TokenPayload } from '../../src/lib/auth.js';

const regularAdmin: TokenPayload = {
  userId: 'adm_1',
  email: 'subadmin@geniussquad.com',
  role: 'ADMIN',
  name: 'Sub Admin',
};

const superAdmin: TokenPayload = {
  userId: 'adm_super',
  email: 'admin@geniussquad.com',
  role: 'SUPER_ADMIN',
  name: 'Super Admin',
};

describe('AdminService Role Governance Policy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows regular ADMIN to promote a STUDENT to ADMIN', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'u1', role: 'STUDENT' });
    mockPrisma.user.update.mockResolvedValue({ id: 'u1', role: 'ADMIN' });

    const result = await AdminService.updateUserRole(regularAdmin, 'u1', 'ADMIN');
    expect(result.role).toBe('ADMIN');
    expect(mockPrisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'u1' }, data: { role: 'ADMIN' } })
    );
  });

  it('forbids regular ADMIN from downgrading another ADMIN (403) while allowing SUPER_ADMIN', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'adm_2', role: 'ADMIN' });

    await expect(
      AdminService.updateUserRole(regularAdmin, 'adm_2', 'STUDENT')
    ).rejects.toMatchObject({ statusCode: 403 });

    mockPrisma.user.update.mockResolvedValue({ id: 'adm_2', role: 'STUDENT' });
    const downgraded = await AdminService.updateUserRole(superAdmin, 'adm_2', 'STUDENT');
    expect(downgraded.role).toBe('STUDENT');
  });

  it('forbids modifying, suspending, or deleting SUPER_ADMIN even by SUPER_ADMIN', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'adm_super',
      role: 'SUPER_ADMIN',
      _count: { enrollments: 0 },
    });

    await expect(
      AdminService.updateUserRole(superAdmin, 'adm_super', 'STUDENT')
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      AdminService.updateUserStatus(superAdmin, 'adm_super', true)
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(AdminService.deleteUser(superAdmin, 'adm_super')).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it('forbids regular ADMIN from suspending or deleting another ADMIN', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'adm_2',
      role: 'ADMIN',
      _count: { enrollments: 0 },
    });

    await expect(
      AdminService.updateUserStatus(regularAdmin, 'adm_2', true)
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(AdminService.deleteUser(regularAdmin, 'adm_2')).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it('suspends instead of hard-deleting a student who has enrollment records', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'stu_1',
      role: 'STUDENT',
      _count: { enrollments: 2 },
    });
    mockPrisma.user.update.mockResolvedValue({ id: 'stu_1', isSuspended: true });

    const res = await AdminService.deleteUser(regularAdmin, 'stu_1');
    expect(res.deleted).toBe(false);
    expect(res.suspended).toBe(true);
    expect(mockPrisma.user.delete).not.toHaveBeenCalled();
  });
});

describe('Zero-Trust Identity & Server-Side Pricing Authority', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('EnrollmentService assigns price from catalog/DB and userId from JWT, ignoring tampered payload fields', async () => {
    mockPrisma.course.findUnique.mockResolvedValue({
      id: 'ssc-final-revision',
      title: 'Final Revision Batch',
      level: 'SSC',
      price: 2490,
    });
    mockPrisma.enrollment.findUnique.mockResolvedValue(null);
    mockPrisma.enrollment.create.mockImplementation(async ({ data }: any) => ({
      id: 'enr_1',
      ...data,
    }));

    const student: TokenPayload = {
      userId: 'jwt_user_99',
      email: 'student@test.com',
      role: 'STUDENT',
      name: 'Student',
    };

    const maliciousPayload: any = {
      courseId: 'ssc-final-revision',
      paymentMethod: 'BKASH',
      senderNumber: '01711223344',
      transactionId: 'TRX778899',
      userId: 'spoofed_other_user',
      amount: 1,
      status: 'APPROVED',
    };

    const created = await EnrollmentService.createEnrollment(student, maliciousPayload);
    expect(created.userId).toBe('jwt_user_99');
    expect(created.amount).toBe(2490);
    expect(created.status).toBe('PENDING');
  });

  it('EnrollmentService rejects duplicate TrxID with AppError(409)', async () => {
    mockPrisma.course.findUnique.mockResolvedValue({ id: 'c1', price: 1000 });
    mockPrisma.enrollment.findUnique.mockResolvedValue({ id: 'existing_enr' });

    await expect(
      EnrollmentService.createEnrollment(
        { userId: 'u1', email: 'a@b.com', role: 'STUDENT', name: 'A' },
        {
          courseId: 'c1',
          paymentMethod: 'NAGAD',
          senderNumber: '01711223344',
          transactionId: 'DUPTRX123',
        }
      )
    ).rejects.toThrowError(AppError);
  });

  it('UserService.updateUserProfile always targets JWT userId', async () => {
    mockPrisma.user.update.mockResolvedValue({ id: 'jwt_user_1', name: 'Updated' });

    await UserService.updateUserProfile(
      { userId: 'jwt_user_1', email: 'a@b.com', role: 'STUDENT', name: 'A' },
      { name: 'Updated', userId: 'attacker_id' } as any
    );

    expect(mockPrisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'jwt_user_1' },
      })
    );
  });
});
