import { PrismaClient, Level, PaymentMethod, EnrollmentStatus, ExamSubmissionStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';

const dbUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || '';
if (!dbUrl || (dbUrl.includes('neon.tech') && process.env.ALLOW_REMOTE_BENCH !== '1')) {
  throw new Error(
    'Refusing to run heavy Phase 5 DB benchmark without an isolated local TEST_DATABASE_URL.'
  );
}

process.env.DATABASE_URL = dbUrl;

async function main() {
  const queryEvents: Array<{ query: string; duration: number }> = [];
  const prisma = new PrismaClient({
    log: [{ emit: 'event', level: 'query' }],
  });

  prisma.$on('query', (e) => {
    queryEvents.push({ query: e.query, duration: e.duration });
  });

  try {
    // 1. Reset & Seed Scale Dataset
    const tSeed0 = performance.now();
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE exam_submissions, exam_questions, exams, enrollments, courses, users RESTART IDENTITY CASCADE'
    );

    const passwordHash = await bcrypt.hash('bench123', 10);

    const USER_COUNT = 5000;
    const ENROLLMENT_COUNT = 8000;
    const SUBMISSION_COUNT = 5000;

    const districts = ['ঢাকা', 'চট্টগ্রাম', 'কুমিল্লা', 'রাজশাহী', 'সিলেট', 'খুলনা'];
    const usersData = Array.from({ length: USER_COUNT }, (_, i) => ({
      id: `bench_u_${i}`,
      name: `Student ${i} ${i % 5 === 0 ? 'Dhaka' : 'Region'}`,
      fatherName: `Father ${i}`,
      district: districts[i % districts.length],
      upazila: 'সদর',
      institution: i % 3 === 0 ? 'Dhaka College' : 'Zilla School',
      email: `bench_user_${i}@test.local`,
      phone: `017${String(10000000 + i).slice(0, 8)}`,
      facebookUrl: `https://facebook.com/bench.${i}`,
      passwordHash,
      role: i === 0 ? ('SUPER_ADMIN' as const) : ('STUDENT' as const),
    }));

    for (let i = 0; i < usersData.length; i += 1000) {
      await prisma.user.createMany({ data: usersData.slice(i, i + 1000) });
    }

    const coursesData = [
      {
        id: 'ssc-final-revision',
        level: Level.SSC,
        title: 'Final Revision Batch',
        subtitle: 'SSC ২০২৫',
        subjects: ['Physics', 'Chemistry'],
        services: ['Live Class', 'MCQ'],
        price: 2490,
        oldPrice: 4000,
        privateGroupUrl: 'https://facebook.com/groups/bench-1',
        isActive: true,
      },
      {
        id: 'hsc-academic',
        level: Level.HSC,
        title: 'Academic Batch',
        subtitle: 'HSC ২০২৬',
        subjects: ['Physics', 'Math'],
        services: ['Live Class', 'MCQ'],
        price: 3990,
        oldPrice: 6000,
        privateGroupUrl: 'https://facebook.com/groups/bench-2',
        isActive: true,
      },
    ];
    await prisma.course.createMany({ data: coursesData });

    const enrollmentsData = Array.from({ length: ENROLLMENT_COUNT }, (_, i) => ({
      id: `bench_enr_${i}`,
      userId: `bench_u_${(i % (USER_COUNT - 1)) + 1}`,
      courseId: i % 2 === 0 ? 'ssc-final-revision' : 'hsc-academic',
      paymentMethod: i % 2 === 0 ? PaymentMethod.BKASH : PaymentMethod.NAGAD,
      senderNumber: '01711223344',
      transactionId: `BENCHTRX${String(i).padStart(8, '0')}`,
      amount: i % 2 === 0 ? 2490 : 3990,
      status:
        i % 5 === 0
          ? EnrollmentStatus.PENDING
          : i % 11 === 0
          ? EnrollmentStatus.REJECTED
          : EnrollmentStatus.APPROVED,
    }));

    for (let i = 0; i < enrollmentsData.length; i += 1000) {
      await prisma.enrollment.createMany({ data: enrollmentsData.slice(i, i + 1000) });
    }

    // Create 1 main scale exam + 8 expired-session exams to test getStudentExams N+1
    const examsData = [
      {
        id: 'bench_exam_main',
        courseId: 'ssc-final-revision',
        title: 'Main Benchmark Exam',
        durationMinutes: 30,
        totalMarks: 50,
        passMarks: 20,
        negativeMarking: 0.25,
        isPublic: true,
        isActive: true,
      },
      ...Array.from({ length: 8 }, (_, idx) => ({
        id: `bench_exam_exp_${idx}`,
        courseId: null,
        title: `Expired Check Exam ${idx}`,
        durationMinutes: 10,
        totalMarks: 5,
        passMarks: 2,
        negativeMarking: 0.25,
        isPublic: true,
        isActive: true,
      })),
    ];
    await prisma.exam.createMany({ data: examsData });

    const questionsData: any[] = [];
    for (let q = 0; q < 50; q++) {
      questionsData.push({
        id: `bench_q_main_${q}`,
        examId: 'bench_exam_main',
        question: `Benchmark Question ${q + 1}`,
        options: ['Opt A', 'Opt B', 'Opt C', 'Opt D'],
        correctOption: q % 4,
        marks: 1,
        orderIndex: q,
      });
    }
    for (let idx = 0; idx < 8; idx++) {
      questionsData.push({
        id: `bench_q_exp_${idx}`,
        examId: `bench_exam_exp_${idx}`,
        question: `Expired Exam Q`,
        options: ['A', 'B'],
        correctOption: 0,
        marks: 5,
        orderIndex: 0,
      });
    }
    await prisma.examQuestion.createMany({ data: questionsData });

    const submissionsData = Array.from({ length: SUBMISSION_COUNT }, (_, i) => ({
      id: `bench_sub_${i}`,
      examId: 'bench_exam_main',
      userId: `bench_u_${i}`,
      status: ExamSubmissionStatus.SUBMITTED,
      answers: { bench_q_main_0: 0 },
      totalScore: Number(((i % 50) - (i % 4) * 0.25).toFixed(2)),
      totalQuestions: 50,
      correctCount: i % 50,
      wrongCount: i % 4,
      unattemptedCount: 50 - (i % 50) - (i % 4),
      timeTakenSeconds: 300 + (i % 1200),
      startedAt: new Date(Date.now() - 3_600_000),
      submittedAt: new Date(Date.now() - 1_800_000 + i),
    }));
    for (let i = 0; i < submissionsData.length; i += 1000) {
      await prisma.examSubmission.createMany({ data: submissionsData.slice(i, i + 1000) });
    }

    // Seed 8 expired IN_PROGRESS submissions for bench_u_1 to observe N+1 behavior
    await prisma.examSubmission.createMany({
      data: Array.from({ length: 8 }, (_, idx) => ({
        id: `bench_sub_exp_${idx}`,
        examId: `bench_exam_exp_${idx}`,
        userId: 'bench_u_1',
        status: ExamSubmissionStatus.IN_PROGRESS,
        answers: {},
        totalQuestions: 1,
        startedAt: new Date(Date.now() - 3_600_000), // expired 1h ago
      })),
    });

    const seedMs = Math.round(performance.now() - tSeed0);

    // Refresh planner statistics
    await prisma.$executeRawUnsafe('ANALYZE');

    // 2. EXPLAIN (ANALYZE, BUFFERS) on Hot Queries
    const explain = async (sql: string) => {
      const rows = (await prisma.$queryRawUnsafe(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`)) as any[];
      const planObj = rows[0]['QUERY PLAN'][0];
      return {
        executionTimeMs: Number(planObj['Execution Time'].toFixed(2)),
        planningTimeMs: Number(planObj['Planning Time'].toFixed(2)),
        rootNode: planObj.Plan['Node Type'],
        actualRows: planObj.Plan['Actual Rows'],
        sharedHitBlocks: planObj.Plan['Shared Hit Blocks'],
        sharedReadBlocks: planObj.Plan['Shared Read Blocks'],
        planTree: summarizePlan(planObj.Plan),
      };
    };

    const explainPlans = {
      leaderboardQuery: await explain(
        `SELECT es.id, es.user_id, es.total_score, es.time_taken_seconds, u.name, u.institution, u.district
         FROM exam_submissions es
         JOIN users u ON u.id = es.user_id
         WHERE es.exam_id = 'bench_exam_main' AND es.status = 'SUBMITTED'
         ORDER BY es.total_score DESC, es.time_taken_seconds ASC, es.submitted_at ASC`
      ),
      adminUserSearch5FieldIlike: await explain(
        `SELECT id, name, email, phone, district, institution, role, is_suspended
         FROM users
         WHERE name ILIKE '%dhaka%' OR email ILIKE '%dhaka%' OR phone ILIKE '%dhaka%' OR district ILIKE '%dhaka%' OR institution ILIKE '%dhaka%'
         ORDER BY created_at DESC`
      ),
      studentEligibilityCheck: await explain(
        `SELECT id FROM enrollments
         WHERE user_id = 'bench_u_1' AND course_id = 'ssc-final-revision' AND status = 'APPROVED'
         LIMIT 1`
      ),
      myCoursesQuery: await explain(
        `SELECT e.id, e.status, c.title
         FROM enrollments e
         JOIN courses c ON c.id = e.course_id
         WHERE e.user_id = 'bench_u_1'
         ORDER BY e.created_at DESC`
      ),
    };

    // 3. Service-Level Latency & Query Count (N+1) Audit
    const { ExamService } = await import('../../src/modules/exam/exam.service.js');
    const { AdminService } = await import('../../src/modules/admin/admin.service.js');

    const measureService = async <T>(fn: () => Promise<T>) => {
      const startIdx = queryEvents.length;
      const t0 = performance.now();
      const result = await fn();
      const durationMs = Number((performance.now() - t0).toFixed(2));
      const queriesExecuted = queryEvents.slice(startIdx).length;
      const payloadBytes = Buffer.byteLength(JSON.stringify(result), 'utf8');
      return { durationMs, queriesExecuted, payloadBytes };
    };

    const serviceBenchmarks = {
      getExamLeaderboard5k: await measureService(() =>
        ExamService.getExamLeaderboard('bench_exam_main', {
          userId: 'bench_u_1',
          email: 'bench_user_1@test.local',
          role: 'STUDENT',
          name: 'Student 1',
        })
      ),
      getExamResult5k: await measureService(() =>
        ExamService.getExamResult('bench_exam_main', 'bench_u_1')
      ),
      getStudentExamsWith8Expired: await measureService(() =>
        ExamService.getStudentExams(
          {
            userId: 'bench_u_1',
            email: 'bench_user_1@test.local',
            role: 'STUDENT',
            name: 'Student 1',
          }
        )
      ),
      getAllUsersSearch5k: await measureService(() =>
        AdminService.getAllUsers({ search: 'dhaka' })
      ),
      getAdminEnrollments8k: await measureService(() => AdminService.getAdminEnrollments()),
    };

    process.stdout.write(
      `${JSON.stringify(
        {
          dataset: { USER_COUNT, ENROLLMENT_COUNT, SUBMISSION_COUNT, seedMs },
          explainPlans,
          serviceBenchmarks,
        },
        null,
        2
      )}\n`
    );
  } finally {
    await prisma.$disconnect();
  }
}

function summarizePlan(node: any): any {
  return {
    nodeType: node['Node Type'],
    relation: node['Relation Name'] || undefined,
    indexName: node['Index Name'] || undefined,
    actualTimeMs: node['Actual Total Time'],
    actualRows: node['Actual Rows'],
    plans: Array.isArray(node.Plans) ? node.Plans.map(summarizePlan) : undefined,
  };
}

main().catch((err) => {
  process.stderr.write(`${err?.stack || err}\n`);
  process.exit(1);
});
