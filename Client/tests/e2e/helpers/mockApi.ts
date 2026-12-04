import type { Page, Route } from '@playwright/test';

export interface MockSessionState {
  currentUser: {
    id: string;
    name: string;
    fatherName: string;
    district: string;
    upazila: string;
    institution: string;
    email: string;
    phone: string;
    facebookUrl: string;
    role: 'STUDENT' | 'ADMIN' | 'SUPER_ADMIN';
  } | null;
  enrollments: any[];
  syncCalls: Array<{ examId: string; answers: Record<string, number | null> }>;
  submitCalls: Array<{ examId: string; answers: Record<string, number | null> }>;
  examRemainingSeconds: number;
  examSubmitted: boolean;
  usersList: any[];
  paymentSettings: {
    bkashNumber: string;
    nagadNumber: string;
    bkashQrUrl: string | null;
    nagadQrUrl: string | null;
    updatedBy?: string | null;
    updatedAt?: string;
  };
}

export const defaultStudentUser = {
  id: 'stu_pw_1',
  name: 'তানভীর আহমেদ',
  fatherName: 'রফিক আহমেদ',
  district: 'ঢাকা',
  upazila: 'মিরপুর',
  institution: 'ঢাকা কলেজ',
  email: 'student.pw@geniussquad.com',
  phone: '01711223344',
  facebookUrl: 'https://facebook.com/tanvir.pw',
  role: 'STUDENT' as const,
};

export const defaultAdminUser = {
  id: 'adm_pw_1',
  name: 'সাব অ্যাডমিন',
  fatherName: 'পরিচালক',
  district: 'ঢাকা',
  upazila: 'ধানমন্ডি',
  institution: 'জিনিয়াস স্কোয়াড',
  email: 'subadmin.pw@geniussquad.com',
  phone: '01700000001',
  facebookUrl: 'https://facebook.com/subadmin.pw',
  role: 'ADMIN' as const,
};

export const defaultQuestions = [
  {
    id: 'q_pw_1',
    question: 'নিউটনের দ্বিতীয় সূত্র কোনটি?',
    options: ['F = ma', 'E = mc^2', 'V = IR', 'P = VI'],
    marks: 1,
    orderIndex: 0,
  },
  {
    id: 'q_pw_2',
    question: 'পানির রাসায়নিক সংকেত কী?',
    options: ['CO2', 'H2O', 'NaCl', 'O2'],
    marks: 1,
    orderIndex: 1,
  },
];

function jsonReply(route: Route, status: number, payload: unknown) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(payload),
  });
}

export async function installGeniusSquadApiMock(
  page: Page,
  overrides: Partial<MockSessionState> = {}
): Promise<MockSessionState> {
  const state: MockSessionState = {
    currentUser:
      overrides.currentUser !== undefined ? overrides.currentUser : defaultStudentUser,
    enrollments: overrides.enrollments ?? [],
    syncCalls: [],
    submitCalls: [],
    examRemainingSeconds: overrides.examRemainingSeconds ?? 600,
    examSubmitted: overrides.examSubmitted ?? false,
    usersList: overrides.usersList ?? [
      { ...defaultStudentUser, isSuspended: false, _count: { enrollments: 1 } },
      { ...defaultAdminUser, isSuspended: false, _count: { enrollments: 0 } },
      {
        id: 'super_pw_1',
        name: 'সুপার অ্যাডমিন',
        email: 'admin@geniussquad.com',
        phone: '01700000000',
        district: 'ঢাকা',
        institution: 'HQ',
        role: 'SUPER_ADMIN',
        isSuspended: false,
        _count: { enrollments: 0 },
      },
    ],
    paymentSettings: overrides.paymentSettings ?? {
      bkashNumber: '01700000000',
      nagadNumber: '01700000000',
      bkashQrUrl: null,
      nagadQrUrl: null,
      updatedBy: null,
      updatedAt: new Date().toISOString(),
    },
  };

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    const method = req.method();

    if (pathname === '/api/v1/auth/me' && method === 'GET') {
      if (!state.currentUser) {
        return jsonReply(route, 401, { success: false, message: 'অনুমতি নেই' });
      }
      return jsonReply(route, 200, { success: true, data: { user: state.currentUser } });
    }

    if (pathname === '/api/v1/auth/login' && method === 'POST') {
      const body = req.postDataJSON() || {};
      const matched =
        body.email === defaultAdminUser.email ? defaultAdminUser : defaultStudentUser;
      state.currentUser = matched;
      return jsonReply(route, 200, {
        success: true,
        message: 'লগইন সফল হয়েছে!',
        data: { user: matched },
      });
    }

    if (pathname === '/api/v1/auth/logout' && method === 'POST') {
      state.currentUser = null;
      return jsonReply(route, 200, { success: true, message: 'লগআউট সফল হয়েছে।' });
    }

    if (pathname === '/api/v1/courses' && method === 'GET') {
      return jsonReply(route, 200, {
        success: true,
        data: {
          courses: [
            {
              id: 'ssc-final-revision',
              level: 'SSC',
              title: 'Final Revision Batch',
              subtitle: 'SSC ২০২৫ • বিজ্ঞান বিভাগ',
              subjects: ['পদার্থবিজ্ঞান', 'রসায়ন'],
              services: ['১২০+ লাইভ ক্লাস', 'লাইভ MCQ এক্সাম'],
              price: 2490,
              oldPrice: 4000,
              isActive: true,
            },
          ],
        },
      });
    }

    if (pathname === '/api/v1/enrollments' && method === 'POST') {
      const body = req.postDataJSON() || {};
      const created = {
        id: `enr_pw_${state.enrollments.length + 1}`,
        courseId: body.courseId,
        courseTitle: 'Final Revision Batch',
        courseLevel: 'SSC',
        amount: 2490,
        paymentMethod: body.paymentMethod,
        senderNumber: body.senderNumber,
        transactionId: body.transactionId,
        status: 'PENDING',
        createdAt: new Date().toISOString(),
        privateGroupUrl: null,
      };
      state.enrollments.unshift(created);
      return jsonReply(route, 201, {
        success: true,
        data: { enrollment: created },
      });
    }

    if (pathname === '/api/v1/enrollments/my-courses' && method === 'GET') {
      return jsonReply(route, 200, {
        success: true,
        data: {
          enrollments: state.enrollments.map((e) => ({
            ...e,
            privateGroupUrl: e.status === 'APPROVED' ? e.privateGroupUrl : null,
          })),
        },
      });
    }

    if (pathname === '/api/v1/exams' && method === 'GET') {
      return jsonReply(route, 200, {
        success: true,
        data: {
          exams: [
            {
              id: 'exam_pw_1',
              title: 'ফিজিক্স মডেল টেস্ট ১',
              description: 'নিউটনিয়ান বলবিদ্যা',
              durationMinutes: 10,
              totalMarks: 2,
              passMarks: 1,
              negativeMarking: 0.25,
              isPublic: true,
              isEligible: true,
              requiresLogin: !state.currentUser,
              course: null,
              _count: { questions: 2, submissions: state.examSubmitted ? 1 : 0 },
              mySubmission: state.examSubmitted
                ? {
                    id: 'sub_pw_1',
                    status: 'SUBMITTED',
                    totalScore: 2,
                    correctCount: 2,
                    wrongCount: 0,
                    unattemptedCount: 0,
                    timeTakenSeconds: 4,
                    startedAt: new Date().toISOString(),
                    submittedAt: new Date().toISOString(),
                  }
                : null,
            },
          ],
        },
      });
    }

    if (pathname === '/api/v1/exams/exam_pw_1/start' && method === 'POST') {
      if (state.examSubmitted) {
        return jsonReply(route, 200, {
          success: true,
          data: { alreadySubmitted: true, exam: { id: 'exam_pw_1', title: 'ফিজিক্স মডেল টেস্ট ১' } },
        });
      }
      return jsonReply(route, 200, {
        success: true,
        data: {
          alreadySubmitted: false,
          exam: {
            id: 'exam_pw_1',
            title: 'ফিজিক্স মডেল টেস্ট ১',
            durationMinutes: 10,
            totalMarks: 2,
            passMarks: 1,
            negativeMarking: 0.25,
            questionCount: 2,
            course: null,
          },
          questions: defaultQuestions,
          startedAt: new Date().toISOString(),
          remainingSeconds: state.examRemainingSeconds,
          draftAnswers: { q_pw_2: 1 },
        },
      });
    }

    if (pathname === '/api/v1/exams/exam_pw_1/sync' && method === 'PATCH') {
      const body = req.postDataJSON() || {};
      state.syncCalls.push({ examId: 'exam_pw_1', answers: body.answers || {} });
      return jsonReply(route, 200, { success: true, data: { synced: true } });
    }

    if (pathname === '/api/v1/exams/exam_pw_1/submit' && method === 'POST') {
      const body = req.postDataJSON() || {};
      state.examSubmitted = true;
      state.submitCalls.push({ examId: 'exam_pw_1', answers: body.answers || {} });
      return jsonReply(route, 200, { success: true, data: { exam: { id: 'exam_pw_1' } } });
    }

    if (pathname === '/api/v1/exams/exam_pw_1/result' && method === 'GET') {
      return jsonReply(route, 200, {
        success: true,
        data: {
          exam: {
            id: 'exam_pw_1',
            title: 'ফিজিক্স মডেল টেস্ট ১',
            durationMinutes: 10,
            totalMarks: 2,
            passMarks: 1,
            negativeMarking: 0.25,
            course: null,
          },
          result: {
            totalScore: 2,
            totalQuestions: 2,
            correctCount: 2,
            wrongCount: 0,
            unattemptedCount: 0,
            timeTakenSeconds: 4,
            passed: true,
            accuracy: 100,
            rank: 1,
            totalParticipants: 1,
          },
          answerSheet: [
            {
              ...defaultQuestions[0],
              correctOption: 0,
              selectedOption: 0,
              isCorrect: true,
              explanation: 'বল = ভর × ত্বরণ',
            },
            {
              ...defaultQuestions[1],
              correctOption: 1,
              selectedOption: 1,
              isCorrect: true,
              explanation: null,
            },
          ],
          leaderboard: [
            {
              rank: 1,
              userId: defaultStudentUser.id,
              studentName: defaultStudentUser.name,
              institution: defaultStudentUser.institution,
              district: defaultStudentUser.district,
              totalScore: 2,
              totalQuestions: 2,
              correctCount: 2,
              wrongCount: 0,
              unattemptedCount: 0,
              timeTakenSeconds: 4,
              submittedAt: new Date().toISOString(),
              isCurrentUser: true,
            },
          ],
        },
      });
    }

    if (pathname === '/api/v1/admin/enrollments' && method === 'GET') {
      return jsonReply(route, 200, {
        success: true,
        data: {
          enrollments: [
            {
              id: 'enr_admin_1',
              studentName: defaultStudentUser.name,
              studentEmail: defaultStudentUser.email,
              studentPhone: defaultStudentUser.phone,
              fatherName: defaultStudentUser.fatherName,
              district: defaultStudentUser.district,
              institution: defaultStudentUser.institution,
              facebookUrl: defaultStudentUser.facebookUrl,
              courseTitle: 'Final Revision Batch',
              courseLevel: 'SSC',
              amount: 2490,
              paymentMethod: 'BKASH',
              senderNumber: '01711223344',
              transactionId: 'TRX_ADMIN_01',
              status: 'PENDING',
              createdAt: new Date().toISOString(),
            },
          ],
        },
      });
    }

    if (pathname.startsWith('/api/v1/admin/enrollments/') && pathname.endsWith('/verify')) {
      return jsonReply(route, 200, {
        success: true,
        message: 'এনরোলমেন্ট অনুমোদিত হয়েছে।',
        data: { enrollment: { id: 'enr_admin_1', status: 'APPROVED' } },
      });
    }

    if (pathname === '/api/v1/admin/users' && method === 'GET') {
      return jsonReply(route, 200, {
        success: true,
        data: { users: state.usersList },
      });
    }

    if (pathname.startsWith('/api/v1/admin/users/') && pathname.endsWith('/role')) {
      return jsonReply(route, 403, {
        success: false,
        message: 'অ্যাডমিনকে ডাউনগ্রেড করার অনুমতি শুধুমাত্র সুপার অ্যাডমিনের রয়েছে।',
      });
    }

    if (
      (pathname === '/api/v1/payment-settings' ||
        pathname === '/api/v1/admin/payment-settings') &&
      method === 'GET'
    ) {
      return jsonReply(route, 200, {
        success: true,
        data: { settings: state.paymentSettings },
      });
    }

    if (pathname === '/api/v1/admin/payment-settings' && method === 'PATCH') {
      const body = req.postDataJSON() || {};
      state.paymentSettings = {
        ...state.paymentSettings,
        ...(body.bkashNumber !== undefined ? { bkashNumber: body.bkashNumber } : {}),
        ...(body.nagadNumber !== undefined ? { nagadNumber: body.nagadNumber } : {}),
        ...(body.bkashQrUrl !== undefined ? { bkashQrUrl: body.bkashQrUrl } : {}),
        ...(body.nagadQrUrl !== undefined ? { nagadQrUrl: body.nagadQrUrl } : {}),
        updatedBy: state.currentUser?.name || 'Admin',
        updatedAt: new Date().toISOString(),
      };
      return jsonReply(route, 200, {
        success: true,
        message: 'বিকাশ ও নগদ পেমেন্ট সেটিংস সফলভাবে আপডেট করা হয়েছে।',
        data: { settings: state.paymentSettings },
      });
    }

    if (
      (pathname === '/api/v1/admin/payment-settings/qr/bkash' ||
        pathname === '/api/v1/admin/payment-settings/qr/nagad') &&
      method === 'POST'
    ) {
      const channel = pathname.endsWith('/bkash') ? 'bkash' : 'nagad';
      const urlKey = channel === 'bkash' ? 'bkashQrUrl' : 'nagadQrUrl';
      const qrUrl = `/api/v1/payment-settings/qr/${channel}?v=${Date.now()}`;
      state.paymentSettings = {
        ...state.paymentSettings,
        [urlKey]: qrUrl,
        updatedBy: state.currentUser?.name || 'Admin',
        updatedAt: new Date().toISOString(),
      };
      return jsonReply(route, 200, {
        success: true,
        message: 'QR কোডের ছবি সফলভাবে আপলোড করা হয়েছে।',
        data: {
          url: qrUrl,
          method: channel,
          mimetype: 'image/png',
          size: 128,
          settings: state.paymentSettings,
        },
      });
    }

    if (
      (pathname === '/api/v1/admin/payment-settings/qr/bkash' ||
        pathname === '/api/v1/admin/payment-settings/qr/nagad') &&
      method === 'DELETE'
    ) {
      const channel = pathname.endsWith('/bkash') ? 'bkash' : 'nagad';
      const urlKey = channel === 'bkash' ? 'bkashQrUrl' : 'nagadQrUrl';
      state.paymentSettings = {
        ...state.paymentSettings,
        [urlKey]: null,
        updatedBy: state.currentUser?.name || 'Admin',
        updatedAt: new Date().toISOString(),
      };
      return jsonReply(route, 200, {
        success: true,
        data: { settings: state.paymentSettings },
      });
    }

    return route.continue();
  });

  return state;
}
