import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { PrismaClient, Role } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const dbUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || '';
if (!dbUrl || (dbUrl.includes('neon.tech') && process.env.ALLOW_REMOTE_BENCH !== '1')) {
  throw new Error('Refusing to run API integration tests without isolated TEST_DATABASE_URL.');
}
process.env.DATABASE_URL = dbUrl;
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'phase2_integration_secret_key_at_least_32_chars';

import app from '../../src/app.js';

const prisma = new PrismaClient();
const uploadedFilenames: string[] = [];

function extractAuthCookie(res: request.Response): string {
  const rawCookies = res.headers['set-cookie'];
  const list = Array.isArray(rawCookies) ? rawCookies : rawCookies ? [String(rawCookies)] : [];
  const authCookie = list.find((c) => c.startsWith('genius_token='));
  return authCookie ? authCookie.split(';')[0] : '';
}

const studentBase = {
  fatherName: 'Md. Karim Uddin',
  district: 'ঢাকা',
  upazila: 'মিরপুর',
  institution: 'Mirpur Bangla High School',
  facebookUrl: 'https://facebook.com/genius.student.test',
  password: 'Password123!',
};

async function createStaffUser(params: {
  id: string;
  email: string;
  phone: string;
  role: Role;
  password?: string;
}) {
  const passwordHash = await bcrypt.hash(params.password ?? 'StaffPass123!', 10);
  return prisma.user.create({
    data: {
      id: params.id,
      name: `Staff ${params.role}`,
      fatherName: 'Platform',
      district: 'ঢাকা',
      upazila: 'ধানমন্ডি',
      institution: 'Genius Squad',
      email: params.email,
      phone: params.phone,
      facebookUrl: 'https://facebook.com/geniussquad',
      passwordHash,
      role: params.role,
    },
  });
}

describe('Phase 2: Full End-to-End API Integration, Contract & Security Suite (PostgreSQL)', () => {
  let superAdminCookie = '';
  let superAdminId = '';
  let adminCookie = '';
  let adminId = '';
  let student1Cookie = '';
  let student1Id = '';
  let student2Cookie = '';
  let student2Id = '';

  let paidCourseId = '';
  let emptyCourseId = '';
  let bulkCourseAId = '';
  let bulkCourseBId = '';

  beforeAll(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE exam_submissions, exam_questions, exams, enrollments, courses, users RESTART IDENTITY CASCADE'
    );

    const superAdmin = await createStaffUser({
      id: 'usr_super_admin_1',
      email: 'admin@geniussquad.com',
      phone: '01700000001',
      role: 'SUPER_ADMIN',
    });
    superAdminId = superAdmin.id;

    const standardAdmin = await createStaffUser({
      id: 'usr_admin_1',
      email: 'mod@geniussquad.com',
      phone: '01700000002',
      role: 'ADMIN',
    });
    adminId = standardAdmin.id;

    const saLogin = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', '10.20.0.1')
      .send({ email: 'admin@geniussquad.com', password: 'StaffPass123!' });
    expect(saLogin.status).toBe(200);
    expect(saLogin.body.data).not.toHaveProperty('token');
    superAdminCookie = extractAuthCookie(saLogin);
    expect(superAdminCookie).toContain('genius_token=');

    const adLogin = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', '10.20.0.2')
      .send({ email: 'mod@geniussquad.com', password: 'StaffPass123!' });
    expect(adLogin.status).toBe(200);
    expect(adLogin.body.data).not.toHaveProperty('token');
    adminCookie = extractAuthCookie(adLogin);
    expect(adminCookie).toContain('genius_token=');
  });

  afterAll(async () => {
    for (const filename of uploadedFilenames) {
      const target = path.join(process.cwd(), 'uploads', 'courses', filename);
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    }
    await prisma.$disconnect();
  });

  it('verifies /api/v1/health DB ping, security headers, CORS strictness, CSRF blocks, and 404 handling', async () => {
    const health = await request(app).get('/api/v1/health').set('X-Forwarded-For', '10.20.0.10');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('healthy');
    expect(health.body.database).toBe('connected');
    expect(health.headers['x-powered-by']).toBeUndefined();
    expect(health.headers['x-content-type-options']).toBe('nosniff');

    const allowedCors = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:3000')
      .set('X-Forwarded-For', '10.20.0.11');
    expect(allowedCors.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(allowedCors.headers['access-control-allow-credentials']).toBe('true');

    const blockedCors = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://evil-attacker.example')
      .set('X-Forwarded-For', '10.20.0.12');
    expect(blockedCors.headers['access-control-allow-origin']).not.toBe(
      'https://evil-attacker.example'
    );

    const csrfMutation = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', 'https://evil-attacker.example')
      .set('X-Forwarded-For', '10.20.0.13');
    expect(csrfMutation.status).toBe(403);

    const formCsrfMutation = await request(app)
      .post('/api/v1/auth/logout')
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .set('X-Forwarded-For', '10.20.0.14')
      .send('evil=1');
    expect(formCsrfMutation.status).toBe(415);

    const notFound = await request(app)
      .get('/api/v1/does-not-exist')
      .set('X-Forwarded-For', '10.20.0.15');
    expect(notFound.status).toBe(404);
    expect(notFound.body.success).toBe(false);
  });

  it('enforces registration role pinning, cookies, IDOR resistance, password verification & token revocation', async () => {
    const reg1 = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Forwarded-For', '10.20.1.1')
      .send({
        ...studentBase,
        name: 'Tamim Iqbal',
        email: '  Tamim.Student@Example.COM  ',
        phone: '01711111111',
        role: 'SUPER_ADMIN',
        id: 'spoofed_student_id',
        isSuspended: false,
      });

    expect(reg1.status).toBe(201);
    expect(reg1.body.success).toBe(true);
    expect(reg1.body.data.user.email).toBe('tamim.student@example.com');
    expect(reg1.body.data.user.role).toBe('STUDENT');
    expect(reg1.body.data.user.id).not.toBe('spoofed_student_id');
    expect(reg1.body.data.user).not.toHaveProperty('passwordHash');
    expect(reg1.body.data).not.toHaveProperty('token');
    expect(reg1.headers['cache-control']).toContain('no-store');

    student1Id = reg1.body.data.user.id;
    student1Cookie = extractAuthCookie(reg1);
    expect(student1Cookie).toContain('genius_token=');

    const dupReg = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Forwarded-For', '10.20.1.2')
      .send({
        ...studentBase,
        name: 'Duplicate User',
        email: 'tamim.student@example.com',
        phone: '01711111112',
      });
    expect(dupReg.status).toBe(409);

    const reg2 = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Forwarded-For', '10.20.1.3')
      .send({
        ...studentBase,
        name: 'Nusrat Jahan',
        email: 'nusrat@example.com',
        phone: '01811111111',
      });
    expect(reg2.status).toBe(201);
    student2Id = reg2.body.data.user.id;
    student2Cookie = extractAuthCookie(reg2);

    const reg3 = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Forwarded-For', '10.20.1.4')
      .send({
        ...studentBase,
        name: 'Temp Student',
        email: 'temp.revoke@example.com',
        phone: '01911111111',
      });
    expect(reg3.status).toBe(201);
    const oldTempCookie = extractAuthCookie(reg3);
    const tempId = reg3.body.data.user.id;

    const meWithCookie = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', oldTempCookie)
      .set('X-Forwarded-For', '10.20.1.5');
    expect(meWithCookie.status).toBe(200);
    expect(meWithCookie.body.data.user.id).toBe(tempId);
    expect(meWithCookie.headers['cache-control']).toContain('no-store');

    // Missing currentPassword -> 422
    const missingCurPw = await request(app)
      .put('/api/v1/users/profile')
      .set('Cookie', oldTempCookie)
      .set('X-Forwarded-For', '10.20.1.6')
      .send({ password: 'NewPassword456!' });
    expect(missingCurPw.status).toBe(422);

    // Wrong currentPassword -> 401
    const wrongCurPw = await request(app)
      .put('/api/v1/users/profile')
      .set('Cookie', oldTempCookie)
      .set('X-Forwarded-For', '10.20.1.7')
      .send({ currentPassword: 'WrongOldPassword!', password: 'NewPassword456!' });
    expect(wrongCurPw.status).toBe(401);

    // Valid password change updates own profile ONLY, ignores spoofed userId/role, & rotates cookie
    const profileRes = await request(app)
      .put('/api/v1/users/profile')
      .set('Cookie', oldTempCookie)
      .set('X-Forwarded-For', '10.20.1.8')
      .send({
        userId: student1Id,
        role: 'ADMIN',
        name: 'Updated Temp Student',
        institution: 'Dhaka Residential Model College',
        currentPassword: studentBase.password,
        password: 'NewPassword456!',
      });
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.data.user.id).toBe(tempId);
    expect(profileRes.body.data.user.role).toBe('STUDENT');
    expect(profileRes.body.data.user.name).toBe('Updated Temp Student');

    const rotatedTempCookie = extractAuthCookie(profileRes);
    expect(rotatedTempCookie).toContain('genius_token=');

    // Pre-password-change cookie is IMMEDIATELY revoked
    const staleAfterPwdChange = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', oldTempCookie)
      .set('X-Forwarded-For', '10.20.1.9');
    expect(staleAfterPwdChange.status).toBe(401);

    // Rotated cookie works cleanly
    const freshAfterPwdChange = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', rotatedTempCookie)
      .set('X-Forwarded-For', '10.20.1.10');
    expect(freshAfterPwdChange.status).toBe(200);

    const student1Check = await prisma.user.findUnique({ where: { id: student1Id } });
    expect(student1Check?.name).toBe('Tamim Iqbal');

    const oldPassLogin = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', '10.20.1.11')
      .send({ email: 'temp.revoke@example.com', password: studentBase.password });
    expect(oldPassLogin.status).toBe(401);

    const newPassLogin = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', '10.20.1.12')
      .send({ email: '  TEMP.REVOKE@example.com ', password: 'NewPassword456!' });
    expect(newPassLogin.status).toBe(200);
    expect(newPassLogin.body.data.user).not.toHaveProperty('passwordHash');
    expect(newPassLogin.body.data).not.toHaveProperty('token');

    await prisma.user.update({ where: { id: tempId }, data: { isSuspended: true } });
    const suspendedMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', rotatedTempCookie)
      .set('X-Forwarded-For', '10.20.1.13');
    expect(suspendedMe.status).toBe(403);

    await prisma.user.delete({ where: { id: tempId } });
    const deletedMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', rotatedTempCookie)
      .set('X-Forwarded-For', '10.20.1.14');
    expect(deletedMe.status).toBe(401);

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('X-Forwarded-For', '10.20.1.15');
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers['set-cookie']?.join(';')).toMatch(/genius_token=;/);
  });

  it('enforces admin RBAC & full Course CRUD lifecycle including URL validation, pause vs hard-delete & bulk-delete', async () => {
    const studentTry = await request(app)
      .get('/api/v1/admin/courses')
      .set('Cookie', student1Cookie)
      .set('X-Forwarded-For', '10.20.2.1');
    expect(studentTry.status).toBe(403);

    // Unsafe URL schemes rejected even by ADMIN -> 422
    const xssCourse = await request(app)
      .post('/api/v1/admin/courses')
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.2.2')
      .send({
        id: 'xss-bad-url',
        level: 'SSC',
        title: 'XSS URL Course',
        subtitle: 'Should reject',
        subjects: ['Physics'],
        services: ['Live'],
        price: 1000,
        oldPrice: 2000,
        privateGroupUrl: 'javascript:alert(1)',
      });
    expect(xssCourse.status).toBe(422);

    const createPaid = await request(app)
      .post('/api/v1/admin/courses')
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.2.3')
      .send({
        id: 'ssc-master-batch',
        level: 'SSC',
        title: 'SSC মাস্টার ব্যাচ ২০২৬',
        subtitle: 'পূর্ণাঙ্গ বিজ্ঞান বিভাগ প্রস্তুতি',
        subjects: ['পদার্থবিজ্ঞান', 'রসায়ন', 'উচ্চতর গণিত'],
        services: ['লাইভ ক্লাস', 'মডেল টেস্ট'],
        price: 3200,
        oldPrice: 5000,
        privateGroupUrl: 'https://facebook.com/groups/ssc-master-secret',
        isActive: true,
      });
    expect(createPaid.status).toBe(201);
    paidCourseId = createPaid.body.data.course.id;
    expect(paidCourseId).toBe('ssc-master-batch');

    const dupCourse = await request(app)
      .post('/api/v1/admin/courses')
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.2.4')
      .send({
        id: 'ssc-master-batch',
        level: 'SSC',
        title: 'Duplicate Batch',
        subtitle: 'Duplicate',
        subjects: ['Physics'],
        services: ['Live'],
        price: 1000,
        oldPrice: 2000,
        privateGroupUrl: 'https://facebook.com/groups/dup',
      });
    expect(dupCourse.status).toBe(409);

    const emptyRes = await request(app)
      .post('/api/v1/admin/courses')
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.2.5')
      .send({
        id: 'hsc-empty-batch',
        level: 'HSC',
        title: 'HSC টেম্পোরারি ব্যাচ',
        subtitle: 'খালি ব্যাচ ডিলিট টেস্ট',
        subjects: ['ICT'],
        services: ['Quiz'],
        price: 1500,
        oldPrice: 2500,
        privateGroupUrl: 'https://facebook.com/groups/hsc-empty',
      });
    expect(emptyRes.status).toBe(201);
    emptyCourseId = emptyRes.body.data.course.id;

    const patchRes = await request(app)
      .patch(`/api/v1/admin/courses/${paidCourseId}`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.2.6')
      .send({ price: 3500 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.course.price).toBe(3500);

    const publicList = await request(app)
      .get('/api/v1/courses?level=SSC')
      .set('X-Forwarded-For', '10.20.2.7');
    expect(publicList.status).toBe(200);
    const listedPaid = publicList.body.data.courses.find((c: any) => c.id === paidCourseId);
    expect(listedPaid).toBeDefined();
    expect(listedPaid.price).toBe(3500);
    expect(listedPaid).not.toHaveProperty('privateGroupUrl');

    const publicSingle = await request(app)
      .get(`/api/v1/courses/${paidCourseId}`)
      .set('X-Forwarded-For', '10.20.2.8');
    expect(publicSingle.status).toBe(200);
    expect(publicSingle.body.data.course).not.toHaveProperty('privateGroupUrl');

    const pauseRes = await request(app)
      .patch(`/api/v1/admin/courses/${emptyCourseId}/status`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.2.9')
      .send({ isActive: false });
    expect(pauseRes.status).toBe(200);
    expect(pauseRes.body.data.course.isActive).toBe(false);

    const hscPublic = await request(app)
      .get('/api/v1/courses?level=HSC')
      .set('X-Forwarded-For', '10.20.2.10');
    expect(hscPublic.body.data.courses.some((c: any) => c.id === emptyCourseId)).toBe(false);

    const deleteEmpty = await request(app)
      .delete(`/api/v1/admin/courses/${emptyCourseId}`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.2.11');
    expect(deleteEmpty.status).toBe(200);
    expect(deleteEmpty.body.data.deleted).toBe(true);
    expect(deleteEmpty.body.data.paused).toBe(false);

    const bulkARes = await request(app)
      .post('/api/v1/admin/courses')
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.2.12')
      .send({
        id: 'bulk-course-a',
        level: 'SSC',
        title: 'Bulk Course A',
        subtitle: 'Deletable bulk target',
        subjects: ['Math'],
        services: ['PDF'],
        price: 900,
        oldPrice: 1200,
        privateGroupUrl: 'https://facebook.com/groups/bulk-a',
      });
    bulkCourseAId = bulkARes.body.data.course.id;

    const bulkBRes = await request(app)
      .post('/api/v1/admin/courses')
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.2.13')
      .send({
        id: 'bulk-course-b',
        level: 'HSC',
        title: 'Bulk Course B',
        subtitle: 'Another batch',
        subjects: ['English'],
        services: ['PDF'],
        price: 1100,
        oldPrice: 1500,
        privateGroupUrl: 'https://facebook.com/groups/bulk-b',
      });
    bulkCourseBId = bulkBRes.body.data.course.id;
  });

  it('enforces server-side pricing, TrxID deduplication, privateGroupUrl gating, and enrolled course pause protection', async () => {
    const enroll1 = await request(app)
      .post('/api/v1/enrollments')
      .set('Cookie', student1Cookie)
      .set('X-Forwarded-For', '10.20.3.1')
      .send({
        courseId: paidCourseId,
        paymentMethod: 'BKASH',
        senderNumber: '01711111111',
        transactionId: 'trx2026alpha',
        amount: 1,
        userId: student2Id,
        status: 'APPROVED',
      });

    expect(enroll1.status).toBe(201);
    const e1 = enroll1.body.data.enrollment;
    expect(e1.userId).toBe(student1Id);
    expect(e1.amount).toBe(3500);
    expect(e1.status).toBe('PENDING');
    expect(e1.transactionId).toBe('TRX2026ALPHA');

    const dupTrx = await request(app)
      .post('/api/v1/enrollments')
      .set('Cookie', student2Cookie)
      .set('X-Forwarded-For', '10.20.3.2')
      .send({
        courseId: paidCourseId,
        paymentMethod: 'NAGAD',
        senderNumber: '01811111111',
        transactionId: '  TrX2026aLpHa  ',
      });
    expect(dupTrx.status).toBe(409);

    const missingCourseEnroll = await request(app)
      .post('/api/v1/enrollments')
      .set('Cookie', student2Cookie)
      .set('X-Forwarded-For', '10.20.3.3')
      .send({
        courseId: 'no-such-course-xyz',
        paymentMethod: 'BKASH',
        senderNumber: '01811111111',
        transactionId: 'TRXMISSING404',
      });
    expect(missingCourseEnroll.status).toBe(404);

    const myPending = await request(app)
      .get('/api/v1/enrollments/my-courses')
      .set('Cookie', student1Cookie)
      .set('X-Forwarded-For', '10.20.3.4');
    expect(myPending.status).toBe(200);
    expect(myPending.body.data.enrollments[0].status).toBe('PENDING');
    expect(myPending.body.data.enrollments[0].privateGroupUrl).toBeNull();

    const enroll2 = await request(app)
      .post('/api/v1/enrollments')
      .set('Cookie', student2Cookie)
      .set('X-Forwarded-For', '10.20.3.5')
      .send({
        courseId: paidCourseId,
        paymentMethod: 'NAGAD',
        senderNumber: '01811111111',
        transactionId: 'TRX2026REJECT',
      });
    expect(enroll2.status).toBe(201);
    const e2Id = enroll2.body.data.enrollment.id;

    const pendingList = await request(app)
      .get('/api/v1/admin/enrollments?status=PENDING')
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.3.6');
    expect(pendingList.status).toBe(200);
    expect(pendingList.body.data.total).toBe(2);

    const approve1 = await request(app)
      .patch(`/api/v1/admin/enrollments/${e1.id}/verify`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.3.7')
      .send({ status: 'APPROVED' });
    expect(approve1.status).toBe(200);
    expect(approve1.body.data.enrollment.status).toBe('APPROVED');

    const reject2 = await request(app)
      .patch(`/api/v1/admin/enrollments/${e2Id}/verify`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.3.8')
      .send({ status: 'REJECTED', rejectionReason: 'ভুয়া ট্রানজেকশন আইডি' });
    expect(reject2.status).toBe(200);
    expect(reject2.body.data.enrollment.status).toBe('REJECTED');
    expect(reject2.body.data.enrollment.rejectionReason).toBe('ভুয়া ট্রানজেকশন আইডি');

    const myApproved = await request(app)
      .get('/api/v1/enrollments/my-courses')
      .set('Cookie', student1Cookie)
      .set('X-Forwarded-For', '10.20.3.9');
    expect(myApproved.body.data.enrollments[0].privateGroupUrl).toBe(
      'https://facebook.com/groups/ssc-master-secret'
    );

    const myRejected = await request(app)
      .get('/api/v1/enrollments/my-courses')
      .set('Cookie', student2Cookie)
      .set('X-Forwarded-For', '10.20.3.10');
    expect(myRejected.body.data.enrollments[0].privateGroupUrl).toBeNull();

    const pauseProtected = await request(app)
      .delete(`/api/v1/admin/courses/${paidCourseId}`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.3.11');
    expect(pauseProtected.status).toBe(200);
    expect(pauseProtected.body.data.deleted).toBe(false);
    expect(pauseProtected.body.data.paused).toBe(true);

    await request(app)
      .patch(`/api/v1/admin/courses/${paidCourseId}/status`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.3.12')
      .send({ isActive: true });

    const bulkDelete = await request(app)
      .post('/api/v1/admin/courses/bulk-delete')
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.3.13')
      .send({ courseIds: [bulkCourseAId, bulkCourseBId] });
    expect(bulkDelete.status).toBe(200);
    expect(bulkDelete.body.data.deletedCount).toBe(2);
    expect(bulkDelete.body.data.pausedCount).toBe(0);
  });

  it('verifies full Exam & Question CRUD, eligibility gating, answer-sheet stripping, timer-bypass protection & auto-finalization', async () => {
    const examRes = await request(app)
      .post('/api/v1/admin/exams')
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.4.1')
      .send({
        courseId: paidCourseId,
        title: 'SSC পদার্থবিজ্ঞান লাইভ টেস্ট',
        description: 'গতি ও বল অধ্যায়ভিত্তিক পরীক্ষা',
        durationMinutes: 10,
        passMarks: 2,
        negativeMarking: 0.25,
        isPublic: false,
        isActive: true,
      });
    expect(examRes.status).toBe(201);
    const examId = examRes.body.data.exam.id;

    const q1Res = await request(app)
      .post(`/api/v1/admin/exams/${examId}/questions`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.4.2')
      .send({
        question: 'ত্বরণের একক কোনটি?',
        options: ['m/s', 'm/s²', 'kg·m/s', 'N·m'],
        correctOption: 1,
        explanation: 'সময়ের সাথে বেগের পরিবর্তনের হার',
        marks: 2,
      });
    expect(q1Res.status).toBe(201);
    const q1Id = q1Res.body.data.question.id;

    const bulkQ = await request(app)
      .post(`/api/v1/admin/exams/${examId}/questions/bulk`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.4.3')
      .send({
        questions: [
          {
            question: 'বলের এসআই একক কী?',
            options: ['জুল', 'নিউটন', 'ওয়াট', 'প্যাসকেল'],
            correctOption: 1,
            marks: 1,
          },
          {
            question: 'অপ্রয়োজনীয় প্রশ্ন (মুছে ফেলা হবে)',
            options: ['ক', 'খ'],
            correctOption: 0,
            marks: 5,
          },
        ],
      });
    expect(bulkQ.status).toBe(201);
    expect(bulkQ.body.data.addedCount).toBe(2);

    const adminExamView = await request(app)
      .get(`/api/v1/admin/exams/${examId}`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.4.4');
    expect(adminExamView.status).toBe(200);
    expect(adminExamView.body.data.exam.totalMarks).toBe(8);
    const thirdQuestionId = adminExamView.body.data.exam.questions[2].id;
    const q2Id = adminExamView.body.data.exam.questions[1].id;

    const patchQ = await request(app)
      .patch(`/api/v1/admin/exams/${examId}/questions/${q1Id}`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.4.5')
      .send({ marks: 3 });
    expect(patchQ.status).toBe(200);

    const delQ = await request(app)
      .delete(`/api/v1/admin/exams/${examId}/questions/${thirdQuestionId}`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.4.6');
    expect(delQ.status).toBe(200);

    const afterPatchExam = await request(app)
      .patch(`/api/v1/admin/exams/${examId}`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.4.7')
      .send({ passMarks: 1 });
    expect(afterPatchExam.status).toBe(200);
    expect(afterPatchExam.body.data.exam.totalMarks).toBe(4);

    const anonExams = await request(app)
      .get('/api/v1/exams')
      .set('X-Forwarded-For', '10.20.4.8');
    expect(anonExams.status).toBe(200);
    const anonItem = anonExams.body.data.exams.find((e: any) => e.id === examId);
    expect(anonItem.requiresLogin).toBe(true);
    expect(anonItem.isEligible).toBe(false);

    const s2Start = await request(app)
      .post(`/api/v1/exams/${examId}/start`)
      .set('Cookie', student2Cookie)
      .set('X-Forwarded-For', '10.20.4.9');
    expect(s2Start.status).toBe(403);

    const s1Start = await request(app)
      .post(`/api/v1/exams/${examId}/start`)
      .set('Cookie', student1Cookie)
      .set('X-Forwarded-For', '10.20.4.10');
    expect(s1Start.status).toBe(200);
    expect(s1Start.body.data.alreadySubmitted).toBe(false);
    expect(s1Start.body.data.questions).toHaveLength(2);
    for (const q of s1Start.body.data.questions) {
      expect(q).not.toHaveProperty('correctOption');
      expect(q).not.toHaveProperty('explanation');
    }

    const preResult = await request(app)
      .get(`/api/v1/exams/${examId}/result`)
      .set('Cookie', student1Cookie)
      .set('X-Forwarded-For', '10.20.4.11');
    expect(preResult.status).toBe(403);

    const preLbStudent = await request(app)
      .get(`/api/v1/exams/${examId}/leaderboard`)
      .set('Cookie', student1Cookie)
      .set('X-Forwarded-For', '10.20.4.12');
    expect(preLbStudent.status).toBe(403);

    const preLbAdmin = await request(app)
      .get(`/api/v1/exams/${examId}/leaderboard`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.4.13');
    expect(preLbAdmin.status).toBe(200);
    expect(preLbAdmin.body.data).toHaveProperty('entries');
    expect(preLbAdmin.body.data).toHaveProperty('totalParticipants');

    const syncOk = await request(app)
      .patch(`/api/v1/exams/${examId}/sync`)
      .set('Cookie', student1Cookie)
      .set('X-Forwarded-For', '10.20.4.14')
      .send({ answers: { [q1Id]: 1, [q2Id]: 0 } });
    expect(syncOk.status).toBe(200);
    expect(syncOk.body.data.synced).toBe(true);

    await prisma.examSubmission.update({
      where: { examId_userId: { examId, userId: student1Id } },
      data: { startedAt: new Date(Date.now() - (10 * 60 + 120) * 1000) },
    });

    const syncExpired = await request(app)
      .patch(`/api/v1/exams/${examId}/sync`)
      .set('Cookie', student1Cookie)
      .set('X-Forwarded-For', '10.20.4.15')
      .send({ answers: { [q1Id]: 1, [q2Id]: 1 } });
    expect(syncExpired.status).toBe(200);
    expect(syncExpired.body.data.synced).toBe(false);
    expect(syncExpired.body.data.expired).toBe(true);

    const lateSubmit = await request(app)
      .post(`/api/v1/exams/${examId}/submit`)
      .set('Cookie', student1Cookie)
      .set('X-Forwarded-For', '10.20.4.16')
      .send({ answers: { [q1Id]: 1, [q2Id]: 1 } });
    expect(lateSubmit.status).toBe(200);
    expect(lateSubmit.body.data.result.totalScore).toBe(2.75);
    expect(lateSubmit.body.data.result.correctCount).toBe(1);
    expect(lateSubmit.body.data.result.wrongCount).toBe(1);
    expect(lateSubmit.body.data.result.rank).toBe(1);
    expect(lateSubmit.body.data.answerSheet).toHaveLength(2);
    expect(Array.isArray(lateSubmit.body.data.leaderboard)).toBe(true);
    expect(lateSubmit.body.data.leaderboard[0].userId).toBe(student1Id);

    const postLb = await request(app)
      .get(`/api/v1/exams/${examId}/leaderboard`)
      .set('Cookie', student1Cookie)
      .set('X-Forwarded-For', '10.20.4.17');
    expect(postLb.status).toBe(200);
    expect(postLb.body.data.myRank).toBe(1);
    expect(postLb.body.data.entries[0].studentName).toBe('Tamim Iqbal');

    const publicExamRes = await request(app)
      .post('/api/v1/admin/exams')
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.4.18')
      .send({
        title: 'Public Auto-Finalize Test',
        durationMinutes: 5,
        negativeMarking: 0,
        isPublic: true,
      });
    const publicExamId = publicExamRes.body.data.exam.id;
    const pqRes = await request(app)
      .post(`/api/v1/admin/exams/${publicExamId}/questions`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.4.19')
      .send({
        question: 'পানির রাসায়নিক সংকেত কী?',
        options: ['H2O', 'CO2'],
        correctOption: 0,
        marks: 1,
      });
    const pqId = pqRes.body.data.question.id;

    await request(app)
      .post(`/api/v1/exams/${publicExamId}/start`)
      .set('Cookie', student2Cookie)
      .set('X-Forwarded-For', '10.20.4.20');
    await request(app)
      .patch(`/api/v1/exams/${publicExamId}/sync`)
      .set('Cookie', student2Cookie)
      .set('X-Forwarded-For', '10.20.4.21')
      .send({ answers: { [pqId]: 0 } });
    await prisma.examSubmission.update({
      where: { examId_userId: { examId: publicExamId, userId: student2Id } },
      data: { startedAt: new Date(Date.now() - (5 * 60 + 120) * 1000) },
    });

    const autoFinalizedResult = await request(app)
      .get(`/api/v1/exams/${publicExamId}/result`)
      .set('Cookie', student2Cookie)
      .set('X-Forwarded-For', '10.20.4.22');
    expect(autoFinalizedResult.status).toBe(200);
    expect(autoFinalizedResult.body.data.result.totalScore).toBe(1);

    const delPublicExam = await request(app)
      .delete(`/api/v1/admin/exams/${publicExamId}`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.4.23');
    expect(delPublicExam.status).toBe(200);
  });

  it('enforces SUPER_ADMIN governance rules, user search/delete semantics, upload magic-bytes & auth rate limit', async () => {
    const regClean = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Forwarded-For', '10.20.5.1')
      .send({
        ...studentBase,
        name: 'Clean Candidate',
        email: 'clean.candidate@example.com',
        phone: '01611111111',
      });
    expect(regClean.status).toBe(201);
    const cleanId = regClean.body.data.user.id;

    const promote = await request(app)
      .patch(`/api/v1/admin/users/${cleanId}/role`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.5.2')
      .send({ role: 'ADMIN' });
    expect(promote.status).toBe(200);
    expect(promote.body.data.user.role).toBe('ADMIN');

    const adminDowngradeAdmin = await request(app)
      .patch(`/api/v1/admin/users/${cleanId}/role`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.5.3')
      .send({ role: 'STUDENT' });
    expect(adminDowngradeAdmin.status).toBe(403);

    const adminSuspendAdmin = await request(app)
      .patch(`/api/v1/admin/users/${cleanId}/status`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.5.4')
      .send({ isSuspended: true });
    expect(adminSuspendAdmin.status).toBe(403);

    const adminDeleteAdmin = await request(app)
      .delete(`/api/v1/admin/users/${cleanId}`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.5.5');
    expect(adminDeleteAdmin.status).toBe(403);

    const adminTouchSuper = await request(app)
      .patch(`/api/v1/admin/users/${superAdminId}/role`)
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.5.6')
      .send({ role: 'STUDENT' });
    expect(adminTouchSuper.status).toBe(403);

    const superDowngrade = await request(app)
      .patch(`/api/v1/admin/users/${cleanId}/role`)
      .set('Cookie', superAdminCookie)
      .set('X-Forwarded-For', '10.20.5.7')
      .send({ role: 'STUDENT' });
    expect(superDowngrade.status).toBe(200);
    expect(superDowngrade.body.data.user.role).toBe('STUDENT');

    const deleteCleanUser = await request(app)
      .delete(`/api/v1/admin/users/${cleanId}`)
      .set('Cookie', superAdminCookie)
      .set('X-Forwarded-For', '10.20.5.8');
    expect(deleteCleanUser.status).toBe(200);
    expect(deleteCleanUser.body.data.deleted).toBe(true);
    expect(deleteCleanUser.body.data.suspended).toBe(false);

    const deleteEnrolledUser = await request(app)
      .delete(`/api/v1/admin/users/${student1Id}`)
      .set('Cookie', superAdminCookie)
      .set('X-Forwarded-For', '10.20.5.9');
    expect(deleteEnrolledUser.status).toBe(200);
    expect(deleteEnrolledUser.body.data.deleted).toBe(false);
    expect(deleteEnrolledUser.body.data.suspended).toBe(true);

    const searchUsers = await request(app)
      .get('/api/v1/admin/users?search=Tamim&isSuspended=true')
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.5.10');
    expect(searchUsers.status).toBe(200);
    expect(searchUsers.body.data.users.some((u: any) => u.id === student1Id)).toBe(true);
    expect(searchUsers.body.data.users[0]).not.toHaveProperty('passwordHash');

    const spoofedPng = await request(app)
      .post('/api/v1/admin/upload')
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.5.11')
      .attach('image', Buffer.from('<script>alert(1)</script>'), {
        filename: 'evil.png',
        contentType: 'image/png',
      });
    expect(spoofedPng.status).toBe(400);

    const validPngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const validPng = await request(app)
      .post('/api/v1/admin/upload')
      .set('Cookie', adminCookie)
      .set('X-Forwarded-For', '10.20.5.12')
      .attach('image', validPngBytes, {
        filename: 'valid-thumb.png',
        contentType: 'image/png',
      });
    expect(validPng.status).toBe(200);
    expect(validPng.body.data.url).toMatch(/^\/uploads\/courses\/.+\.png$/);
    uploadedFilenames.push(validPng.body.data.filename);

    const rateIp = '10.20.99.99';
    for (let i = 0; i < 12; i += 1) {
      const attempt = await request(app)
        .post('/api/v1/auth/login')
        .set('X-Forwarded-For', rateIp)
        .send({ email: 'mod@geniussquad.com', password: 'WrongPassword!' });
      expect(attempt.status).toBe(401);
    }
    const blocked13 = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', rateIp)
      .send({ email: 'mod@geniussquad.com', password: 'WrongPassword!' });
    expect(blocked13.status).toBe(429);
    expect(blocked13.body.statusCode).toBe(429);

    expect(adminId).toBe('usr_admin_1');
  });
});
