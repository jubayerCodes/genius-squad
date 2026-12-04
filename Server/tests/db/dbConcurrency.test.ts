import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { PrismaClient, Level } from '@prisma/client';
import bcrypt from 'bcryptjs';

const dbUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || '';
if (!dbUrl || (dbUrl.includes('neon.tech') && process.env.ALLOW_REMOTE_BENCH !== '1')) {
  throw new Error('Refusing to run DB concurrency tests without isolated TEST_DATABASE_URL.');
}
process.env.DATABASE_URL = dbUrl;

import { EnrollmentService } from '../../src/modules/enrollment/enrollment.service.js';
import { ExamService } from '../../src/modules/exam/exam.service.js';

const prisma = new PrismaClient();

describe('Phase 5: Database Concurrency, Atomicity & Unique Constraint Races', () => {
  beforeAll(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE exam_submissions, exam_questions, exams, enrollments, courses, users RESTART IDENTITY CASCADE'
    );

    const passwordHash = await bcrypt.hash('pass123', 10);
    await prisma.course.create({
      data: {
        id: 'race-course-1',
        level: Level.SSC,
        title: 'Race Course',
        subtitle: 'Concurrency Test',
        subjects: ['Physics'],
        services: ['MCQ'],
        price: 2500,
        oldPrice: 4000,
        privateGroupUrl: 'https://facebook.com/groups/race',
        isActive: true,
      },
    });

    await prisma.user.createMany({
      data: Array.from({ length: 20 }, (_, i) => ({
        id: `race_user_${i}`,
        name: `Race User ${i}`,
        fatherName: 'Father',
        district: 'ঢাকা',
        upazila: 'মিরপুর',
        institution: 'Dhaka College',
        email: `race_${i}@test.local`,
        phone: `017112233${String(i).padStart(2, '0')}`,
        facebookUrl: `https://facebook.com/race.${i}`,
        passwordHash,
        role: 'STUDENT',
      })),
    });

    await prisma.exam.create({
      data: {
        id: 'race_exam_1',
        courseId: 'race-course-1',
        title: 'Race Condition Exam',
        durationMinutes: 15,
        totalMarks: 2,
        passMarks: 1,
        negativeMarking: 0.25,
        isPublic: true,
        isActive: true,
      },
    });

    await prisma.examQuestion.createMany({
      data: [
        {
          id: 'race_q1',
          examId: 'race_exam_1',
          question: 'Q1',
          options: ['A', 'B'],
          correctOption: 0,
          marks: 1,
          orderIndex: 0,
        },
        {
          id: 'race_q2',
          examId: 'race_exam_1',
          question: 'Q2',
          options: ['A', 'B'],
          correctOption: 1,
          marks: 1,
          orderIndex: 1,
        },
      ],
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('enforces TrxID uniqueness under 20 parallel enrollment submissions (1 succeeds, 19 fail)', async () => {
    const sharedTrx = 'RACETRX99887766';

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) =>
        EnrollmentService.createEnrollment(
          {
            userId: `race_user_${i}`,
            email: `race_${i}@test.local`,
            role: 'STUDENT',
            name: `Race User ${i}`,
          },
          {
            courseId: 'race-course-1',
            paymentMethod: 'BKASH',
            senderNumber: '01711223344',
            transactionId: sharedTrx,
          }
        )
      )
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(19);

    const dbCount = await prisma.enrollment.count({ where: { transactionId: sharedTrx } });
    expect(dbCount).toBe(1);
  });

  it('prevents duplicate rows under 10 simultaneous exam submissions for the same student', async () => {
    // Pre-create IN_PROGRESS submission sequentially first
    await ExamService.startOrResumeExam('race_exam_1', {
      userId: 'race_user_0',
      email: 'race_0@test.local',
      role: 'STUDENT',
      name: 'Race User 0',
    });

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        ExamService.submitExam('race_exam_1', 'race_user_0', {
          race_q1: 0,
          race_q2: 1,
        })
      )
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    expect(fulfilled.length).toBeGreaterThanOrEqual(1);

    const subCount = await prisma.examSubmission.count({
      where: { examId: 'race_exam_1', userId: 'race_user_0' },
    });
    expect(subCount).toBe(1);
  });

  it('handles 5 simultaneous startOrResumeExam double-clicks cleanly without failing with P2002', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        ExamService.startOrResumeExam('race_exam_1', {
          userId: 'race_user_1',
          email: 'race_1@test.local',
          role: 'STUDENT',
          name: 'Race User 1',
        })
      )
    );

    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(
      rejected.map((r) => r.reason?.code || r.reason?.message),
      'Concurrent startOrResumeExam calls leaked raw P2002 / rejected instead of idempotently resuming'
    ).toEqual([]);

    const subCount = await prisma.examSubmission.count({
      where: { examId: 'race_exam_1', userId: 'race_user_1' },
    });
    expect(subCount).toBe(1);
  });
});
