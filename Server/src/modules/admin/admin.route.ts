import { Router } from 'express';
import { AdminController } from './admin.controller.js';
import { CourseController } from '../course/course.controller.js';
import { ExamController } from '../exam/exam.controller.js';
import { PaymentSettingsController } from '../paymentSettings/paymentSettings.controller.js';
import { validateRequest } from '../../middlewares/validateRequest.js';
import { authGuard } from '../../middlewares/authGuard.js';
import {
  courseImageUpload,
  persistValidatedCourseImage,
  validateUploadedImage,
} from '../../middlewares/upload.js';
import {
  verifyEnrollmentValidationSchema,
  updateUserRoleValidationSchema,
  updateUserStatusValidationSchema,
} from './admin.validation.js';
import { updatePaymentSettingsValidationSchema } from '../paymentSettings/paymentSettings.validation.js';
import {
  createCourseValidationSchema,
  updateCourseValidationSchema,
  toggleCourseStatusValidationSchema,
  bulkDeleteCoursesValidationSchema,
} from '../course/course.validation.js';
import {
  createExamValidationSchema,
  updateExamValidationSchema,
  createQuestionValidationSchema,
  bulkCreateQuestionsValidationSchema,
  updateQuestionValidationSchema,
} from '../exam/exam.validation.js';

const router = Router();

// ========================
// Enrollment Management
// ========================
router.get('/enrollments', authGuard('ADMIN'), AdminController.getEnrollments);
router.patch(
  '/enrollments/:id/verify',
  authGuard('ADMIN'),
  validateRequest(verifyEnrollmentValidationSchema),
  AdminController.verifyEnrollment
);

// ========================
// Media / Image Upload
// ========================
router.post(
  '/upload',
  authGuard('ADMIN'),
  courseImageUpload.single('image'),
  persistValidatedCourseImage,
  AdminController.uploadCourseImage
);

// ========================
// Course Management (CRUD)
// ========================
router.get('/courses', authGuard('ADMIN'), CourseController.getAllAdminCourses);

router.post(
  '/courses',
  authGuard('ADMIN'),
  validateRequest(createCourseValidationSchema),
  CourseController.createCourse
);

router.patch(
  '/courses/:id',
  authGuard('ADMIN'),
  validateRequest(updateCourseValidationSchema),
  CourseController.updateCourse
);

router.patch(
  '/courses/:id/status',
  authGuard('ADMIN'),
  validateRequest(toggleCourseStatusValidationSchema),
  CourseController.toggleCourseStatus
);

router.delete('/courses/:id', authGuard('ADMIN'), CourseController.deleteCourse);

router.post(
  '/courses/bulk-delete',
  authGuard('ADMIN'),
  validateRequest(bulkDeleteCoursesValidationSchema),
  CourseController.bulkDeleteCourses
);

// ========================
// User Management
// ========================
router.get('/users', authGuard('ADMIN'), AdminController.getUsers);

router.patch(
  '/users/:id/role',
  authGuard('ADMIN'),
  validateRequest(updateUserRoleValidationSchema),
  AdminController.updateUserRole
);

router.patch(
  '/users/:id/status',
  authGuard('ADMIN'),
  validateRequest(updateUserStatusValidationSchema),
  AdminController.updateUserStatus
);

router.delete('/users/:id', authGuard('ADMIN'), AdminController.deleteUser);

// ========================
// Exam & Question Management
// ========================
router.get('/exams', authGuard('ADMIN'), ExamController.getAllAdminExams);
router.get('/exams/:id', authGuard('ADMIN'), ExamController.getAdminExamById);

router.post(
  '/exams',
  authGuard('ADMIN'),
  validateRequest(createExamValidationSchema),
  ExamController.createExam
);

router.patch(
  '/exams/:id',
  authGuard('ADMIN'),
  validateRequest(updateExamValidationSchema),
  ExamController.updateExam
);

router.delete('/exams/:id', authGuard('ADMIN'), ExamController.deleteExam);

router.post(
  '/exams/:id/questions',
  authGuard('ADMIN'),
  validateRequest(createQuestionValidationSchema),
  ExamController.addQuestion
);

router.post(
  '/exams/:id/questions/bulk',
  authGuard('ADMIN'),
  validateRequest(bulkCreateQuestionsValidationSchema),
  ExamController.bulkAddQuestions
);

router.patch(
  '/exams/:id/questions/:questionId',
  authGuard('ADMIN'),
  validateRequest(updateQuestionValidationSchema),
  ExamController.updateQuestion
);

router.delete(
  '/exams/:id/questions/:questionId',
  authGuard('ADMIN'),
  ExamController.deleteQuestion
);

// ========================
// Payment Settings (bKash & Nagad Numbers & QR Codes)
// ========================
router.get(
  '/payment-settings',
  authGuard('ADMIN'),
  PaymentSettingsController.getPaymentSettings
);

router.patch(
  '/payment-settings',
  authGuard('ADMIN'),
  validateRequest(updatePaymentSettingsValidationSchema),
  PaymentSettingsController.updatePaymentSettings
);

router.post(
  '/payment-settings/qr/:method',
  authGuard('ADMIN'),
  courseImageUpload.single('image'),
  validateUploadedImage,
  PaymentSettingsController.uploadQrImage
);

router.delete(
  '/payment-settings/qr/:method',
  authGuard('ADMIN'),
  PaymentSettingsController.deleteQrImage
);

export const AdminRoutes = router;
