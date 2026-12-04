import { spawnSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const dbUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || '';
if (!dbUrl || (dbUrl.includes('neon.tech') && process.env.ALLOW_REMOTE_BENCH !== '1')) {
  throw new Error('Refusing to run DB seed integration test without isolated TEST_DATABASE_URL.');
}
process.env.DATABASE_URL = dbUrl;

const prisma = new PrismaClient();

function runSeedScript() {
  if (process.platform === 'win32') {
    return spawnSync('cmd', ['/c', 'npx', 'tsx', 'prisma/seed.ts'], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: dbUrl, DIRECT_URL: dbUrl },
      encoding: 'utf8',
    });
  }

  return spawnSync('npx', ['tsx', 'prisma/seed.ts'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: dbUrl, DIRECT_URL: dbUrl },
    encoding: 'utf8',
  });
}

describe('Phase 2: Prisma Seed Idempotency against PostgreSQL', () => {
  beforeAll(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE exam_submissions, exam_questions, exams, enrollments, courses, users RESTART IDENTITY CASCADE'
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('seeds courses, SUPER_ADMIN, and demo exam idempotently across repeated executions', async () => {
    const firstRun = runSeedScript();
    expect(firstRun.status, `First seed failed: ${firstRun.stderr || firstRun.stdout}`).toBe(0);

    const secondRun = runSeedScript();
    expect(secondRun.status, `Second seed failed: ${secondRun.stderr || secondRun.stdout}`).toBe(0);

    const [courses, admins, exams, questions] = await Promise.all([
      prisma.course.findMany({ orderBy: { id: 'asc' } }),
      prisma.user.findMany({ where: { email: 'admin@geniussquad.com' } }),
      prisma.exam.findMany({ where: { id: 'ssc-physics-demo-test' } }),
      prisma.examQuestion.findMany({
        where: { examId: 'ssc-physics-demo-test' },
        orderBy: { orderIndex: 'asc' },
      }),
    ]);

    expect(courses.map((c) => c.id)).toEqual([
      'english-ict',
      'hsc-academic',
      'ssc-final-revision',
    ]);
    expect(courses.every((c) => c.isActive)).toBe(true);

    expect(admins).toHaveLength(1);
    expect(admins[0].role).toBe('SUPER_ADMIN');
    expect(await bcrypt.compare('admin123', admins[0].passwordHash)).toBe(true);

    expect(exams).toHaveLength(1);
    expect(exams[0].courseId).toBe('ssc-final-revision');
    expect(exams[0].isPublic).toBe(true);
    expect(exams[0].negativeMarking).toBe(0.25);

    expect(questions.map((q) => q.id)).toEqual([
      'q-demo-phy-1',
      'q-demo-phy-2',
      'q-demo-phy-3',
      'q-demo-phy-4',
      'q-demo-phy-5',
    ]);
  });
});
