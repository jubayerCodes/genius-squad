# Graph Report - GeniusSquad  (2026-12-04)

## Corpus Check
- 149 files · ~116,515 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 864 nodes · 1622 edges · 76 communities (56 shown, 20 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 52 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `e16ec928`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- mockData.ts
- toBengaliNumber
- admin.route.ts
- compilerOptions
- enrollment.service.ts
- devDependencies
- sendResponse
- dependencies
- layout.tsx
- compilerOptions
- HomeClientSections.tsx
- Genius Squad — Vercel Production Deployment Guide
- seed.ts
- next.config.mjs
- next-env.d.ts
- payment-settings/page.tsx
- exam.service.ts
- courses/page.tsx
- Genius Squad - Workspace Rules & Guidelines
- scripts
- Genius Squad - Workspace Rules & Guidelines
- Project Initiation Document (PID): Genius Squad EdTech Platform
- Product Requirements Document (PRD): Genius Squad EdTech Platform
- Genius Squad - Backend (`Server/`) Agent Rules
- vercel.json
- 3-Day Sprint Development Plan: Genius Squad EdTech Platform
- Genius Squad - Frontend (`Client/`) Agent Rules
- cookie.ts
- Rule: Prohibition of Unnecessary Console Logs in Production
- rules/graphify.md
- workflows/graphify.md
- admin.model.ts
- auth.model.ts
- course.model.ts
- enrollment.model.ts
- user.model.ts
- client_src_assets_course_study
- client_src_assets_teachers
- auth.ts
- upload.ts
- user.service.ts
- auth.service.ts
- scripts
- api.integration.test.ts
- Client/package.json
- lighthouse
- @testing-library/react
- @testing-library/user-event
- @types/node
- @types/react
- @vitejs/plugin-react
- paymentSettings.service.ts
- admin.service.ts
- AppError
- useAuth
- apiClient.ts
- exam.interface.ts
- signToken
- devDependencies
- app.ts
- DistrictSelect.tsx
- mockApi.ts
- run-lighthouse.mjs
- public-and-a11y.spec.ts
- proxyAndServerless.test.mjs
- exam-spike.k6.js
- seed.integration.test.ts

## God Nodes (most connected - your core abstractions)
1. `AppError` - 62 edges
2. `sendResponse()` - 50 edges
3. `useAuth()` - 29 edges
4. `toBengaliNumber()` - 28 edges
5. `apiClient` - 18 edges
6. `assertDbConfigured()` - 17 edges
7. `compilerOptions` - 16 edges
8. `scripts` - 16 edges
9. `formatBengaliNumberDecimal()` - 14 edges
10. `signToken()` - 14 edges

## Surprising Connections (you probably didn't know these)
- `AdminCourseData` --inherits--> `Course`  [EXTRACTED]
  Client/src/app/admin/courses/page.tsx → Client/src/data/mockData.ts
- `ExamRedirectPage()` --calls--> `useAuth()`  [EXTRACTED]
  Client/src/app/exams/[id]/page.tsx → Client/src/context/AuthContext.tsx
- `fileFilter()` --calls--> `AppError`  [EXTRACTED]
  Server/src/middlewares/upload.ts → Server/src/lib/AppError.ts
- `deleteUser()` --calls--> `AppError`  [EXTRACTED]
  Server/src/modules/admin/admin.service.ts → Server/src/lib/AppError.ts
- `updateUserRole()` --calls--> `AppError`  [EXTRACTED]
  Server/src/modules/admin/admin.service.ts → Server/src/lib/AppError.ts

## Import Cycles
- None detected.

## Communities (76 total, 20 thin omitted)

### Community 0 - "mockData.ts"
Cohesion: 0.16
Nodes (15): AdminUserRecord, ProfileContent(), Auth(), AuthProps, AuthContext, AuthContextType, AuthProvider(), DEFAULT_ADMIN (+7 more)

### Community 1 - "toBengaliNumber"
Cohesion: 0.15
Nodes (21): AdminExamDetail, AdminExamDetailContent(), ExamQuestionItem, LeaderboardRow, AdminExamsContent(), DashboardContent(), AnswerSheetItem, ExamResultContent() (+13 more)

### Community 2 - "admin.route.ts"
Cohesion: 0.05
Nodes (56): ref_zod, apiRateLimiter, authRateLimiter, enrollmentRateLimiter, validateRequest(), AdminRoutes, router, updateUserRoleValidationSchema (+48 more)

### Community 3 - "compilerOptions"
Cohesion: 0.07
Nodes (27): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+19 more)

### Community 4 - "enrollment.service.ts"
Cohesion: 0.13
Nodes (14): CourseData, INITIAL_COURSES, EnrollmentEntity, globalForStore, isDbConfigured, MemoryStore, PaymentSettingsEntity, UserEntity (+6 more)

### Community 5 - "devDependencies"
Cohesion: 0.07
Nodes (29): autocannon, devDependencies, autocannon, supertest, tsx, @types/autocannon, @types/bcryptjs, @types/cookie-parser (+21 more)

### Community 6 - "sendResponse"
Cohesion: 0.07
Nodes (53): getAuthCookieOptions(), AsyncRequestHandler, catchAsync(), ApiResponse, sendResponse(), AdminController, deleteUser, getEnrollments (+45 more)

### Community 7 - "dependencies"
Cohesion: 0.15
Nodes (13): dependencies, lucide-react, next, postcss, react, react-dom, @tailwindcss/postcss, next (+5 more)

### Community 8 - "layout.tsx"
Cohesion: 0.17
Nodes (8): client_src_app_globals, metadata, Footer(), Header(), CourseCardSkeleton(), DashboardEnrollmentSkeleton(), HeaderAuthSkeleton(), Skeleton()

### Community 9 - "compilerOptions"
Cohesion: 0.15
Nodes (12): src/**/*, compilerOptions, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, outDir, rootDir (+4 more)

### Community 10 - "HomeClientSections.tsx"
Cohesion: 0.26
Nodes (8): CourseDetailsPage(), CourseCard(), CoursesCatalogSection(), HeroCtaButtons(), HeroStoryButton(), Icon(), Course, INITIAL_COURSES

### Community 11 - "Genius Squad — Vercel Production Deployment Guide"
Cohesion: 0.12
Nodes (16): 1. Create a New Project on Vercel, 1. Create a Second Project on Vercel, 2. Configure Project Settings, 2. Configure Project Settings, 3. Add Environment Variables, 3. Add Environment Variables, 4. Deploy and Verify, 4. Deploy and Verify (+8 more)

### Community 13 - "next.config.mjs"
Cohesion: 0.50
Nodes (3): backendUrl, cspDirectives, nextConfig

### Community 14 - "next-env.d.ts"
Cohesion: 0.50
Nodes (3): NOTE: This file should not be edited, client_next_types_root_params_d, client_next_types_routes_d

### Community 15 - "payment-settings/page.tsx"
Cohesion: 0.15
Nodes (21): AdminPaymentSettingsContent(), AdminPaymentSettingsPage(), ALLOWED_QR_TYPES, buildDraftFromSettings(), CHANNEL_CONFIGS, ChannelDraft, ChannelKey, isExternalUrl() (+13 more)

### Community 16 - "exam.service.ts"
Cohesion: 0.19
Nodes (24): addQuestion(), assertDbConfigured(), assertStudentEligibility(), buildLeaderboardData(), bulkAddQuestions(), createExam(), deleteExam(), deleteQuestion() (+16 more)

### Community 17 - "courses/page.tsx"
Cohesion: 0.22
Nodes (8): AdminCourseData, AdminCoursesContent(), CourseFormData, initialFormState, AdminContent(), AdminNav(), parseBengaliPrice(), updateEnrollmentStatus()

### Community 18 - "Genius Squad - Workspace Rules & Guidelines"
Cohesion: 0.22
Nodes (8): 1. Production Security: No Unnecessary Console Logs, 2. Security Architecture & Implementation Cautions, 3. Architecture & Code Quality Standards, 4. Codebase Intelligence & Graph Navigation with Graphify, Genius Squad - Workspace Rules & Guidelines, Practical Enforcement, Rules & Workflow, Security Rationale & Risks

### Community 19 - "scripts"
Cohesion: 0.04
Nodes (45): bcryptjs, cookie-parser, cors, dotenv, express, express-rate-limit, helmet, jsonwebtoken (+37 more)

### Community 21 - "Genius Squad - Workspace Rules & Guidelines"
Cohesion: 0.22
Nodes (8): 1. Production Security: No Unnecessary Console Logs, 2. Security Architecture & Implementation Cautions, 3. Architecture & Code Quality Standards, 4. Codebase Intelligence & Graph Navigation with Graphify, Genius Squad - Workspace Rules & Guidelines, Practical Enforcement, Rules & Workflow, Security Rationale & Risks

### Community 22 - "Project Initiation Document (PID): Genius Squad EdTech Platform"
Cohesion: 0.07
Nodes (29): 10. Cost Breakdown & Budget Projections, 11. Approval & Sign-Off, 1.1 Project Overview, 1.2 Core Objectives, 1. Executive Summary & Project Purpose, 2.1 In-Scope (MVP Phase), 2.2 Out-of-Scope (Deferred to Phase 2), 2. Project Scope & Boundary (+21 more)

### Community 23 - "Product Requirements Document (PRD): Genius Squad EdTech Platform"
Cohesion: 0.08
Nodes (23): 1.1 Product Vision, 1.2 Core MVP Strategy: Lean & Zero-Cost Operations, 1. Product Vision & Operational Strategy, 1. Standardized API Response Helper: `sendResponse`, 2.1 Complete Technology Matrix, 2.2 Client Handover & Private Repository Deployment, 2. Generic Authentication & Role Guard Helper, 2. Technology Stack & Infrastructure Specifications (+15 more)

### Community 24 - "Genius Squad - Backend (`Server/`) Agent Rules"
Cohesion: 0.40
Nodes (4): 1. Production Security: Zero Unnecessary Console Logs, 2. Modular MVC & Service Layer, 3. Codebase Intelligence with Graphify, Genius Squad - Backend (`Server/`) Agent Rules

### Community 26 - "3-Day Sprint Development Plan: Genius Squad EdTech Platform"
Cohesion: 0.22
Nodes (8): 3-Day Sprint Development Plan: Genius Squad EdTech Platform, Day 1: Next.js Frontend & Express Server Separation (Completed), Day 2: Course Catalog, Checkout, Manual MFS Payment & Student Dashboard (Completed), Day 3: Admin Verification Portal, Vercel Deployment & Handover QA (In Progress), Objectives:, Objectives:, Objectives:, Sprint Overview & Daily Milestones

### Community 27 - "Genius Squad - Frontend (`Client/`) Agent Rules"
Cohesion: 0.33
Nodes (5): 1. Production Security: Zero Unnecessary Console Logs, 2. Architecture & Conventions, 3. Codebase Intelligence with Graphify, Genius Squad - Frontend (`Client/`) Agent Rules, This is NOT the Next.js you know

### Community 29 - "Rule: Prohibition of Unnecessary Console Logs in Production"
Cohesion: 0.50
Nodes (3): Description, Guidelines, Rule: Prohibition of Unnecessary Console Logs in Production

### Community 44 - "auth.ts"
Cohesion: 0.26
Nodes (10): AUTH_COOKIE_NAME, getJwtSecret(), TokenPayload, verifyToken(), authGuard(), Express, Request, globalErrorHandler() (+2 more)

### Community 45 - "upload.ts"
Cohesion: 0.19
Nodes (12): ref_fs, ref_os, ALLOWED_EXTENSIONS, ALLOWED_MIME_TYPES, courseImageUpload, detectImageTypeFromMagicBytes(), fileFilter(), MAX_COURSE_IMAGE_BYTES (+4 more)

### Community 46 - "user.service.ts"
Cohesion: 0.23
Nodes (7): globalForPrisma, prisma, IUpdateProfile, executeProfileUpdate(), updateUserProfile(), USER_PROFILE_SELECT, server

### Community 47 - "auth.service.ts"
Cohesion: 0.27
Nodes (9): computePasswordVersion(), assertPasswordVersionValid(), IAuthResponse, ILoginUser, IRegisterUser, AuthService, getMe(), loginUser() (+1 more)

### Community 48 - "scripts"
Cohesion: 0.22
Nodes (9): scripts, build, dev, start, test, test:e2e, test:ops, test:perf (+1 more)

### Community 49 - "api.integration.test.ts"
Cohesion: 0.33
Nodes (3): prisma, studentBase, uploadedFilenames

### Community 50 - "Client/package.json"
Cohesion: 0.40
Nodes (4): name, private, type, version

### Community 57 - "paymentSettings.service.ts"
Cohesion: 0.15
Nodes (18): IPaymentSettingsResponse, IQrImageResult, IUpdatePaymentSettingsPayload, PaymentChannelMethod, applyChannelQrUpdate(), CHANNEL_FIELDS, defaultPublicSettings(), deleteQrImage() (+10 more)

### Community 58 - "admin.service.ts"
Cohesion: 0.13
Nodes (13): IAdminEnrollmentResponse, IVerifyEnrollment, AdminService, deleteUser(), updateUserRole(), updateUserStatus(), verifyEnrollment(), UserService (+5 more)

### Community 59 - "AppError"
Cohesion: 0.20
Nodes (13): AppError, IAdminCourseResponse, ICourseFilter, ICourseResponse, ICreateCoursePayload, IUpdateCoursePayload, bulkDeleteCourses(), createCourse() (+5 more)

### Community 60 - "useAuth"
Cohesion: 0.18
Nodes (9): AdminUsersContent(), CourseEnrollPage(), ProtectedRoute(), ProtectedRouteProps, useAuth(), mockApiClient, TestConsumer(), mockAuthState (+1 more)

### Community 61 - "apiClient.ts"
Cohesion: 0.18
Nodes (8): AdminExamRecord, CourseOption, ExamFormState, initialExamForm, ExamRedirectPage(), apiClient, ApiResponse, PaymentSettings

### Community 62 - "exam.interface.ts"
Cohesion: 0.29
Nodes (6): AnswersMap, ICreateExamPayload, ICreateQuestionPayload, ILeaderboardEntry, IUpdateExamPayload, IUpdateQuestionPayload

### Community 65 - "signToken"
Cohesion: 0.33
Nodes (10): signToken(), createLoadBalancer(), getWindowsProcessRssKb(), killTree(), main(), runAutocannon(), seedLoadDatabase(), Upstream (+2 more)

### Community 74 - "devDependencies"
Cohesion: 0.12
Nodes (17): @axe-core/playwright, devDependencies, @axe-core/playwright, jsdom, @playwright/test, tailwindcss, @testing-library/jest-dom, @types/react-dom (+9 more)

### Community 77 - "app.ts"
Cohesion: 0.13
Nodes (12): ref_path, app, enforceCsrfOriginAndContentType(), isAllowedOrigin(), STATE_CHANGING_METHODS, staticUploadOptions, mockPrisma, pngBytes (+4 more)

### Community 82 - "DistrictSelect.tsx"
Cohesion: 0.31
Nodes (5): DistrictSelect(), DistrictSelectProps, BD_DISTRICTS, BD_DISTRICTS_DATA, DistrictItem

### Community 89 - "mockApi.ts"
Cohesion: 0.39
Nodes (6): defaultAdminUser, defaultQuestions, defaultStudentUser, installGeniusSquadApiMock(), jsonReply(), MockSessionState

### Community 90 - "run-lighthouse.mjs"
Cohesion: 0.36
Nodes (8): chromeLauncher, isServerUp(), lighthouseDir, main(), require, startNextServer(), summarizeLhr(), waitForServer()

### Community 128 - "proxyAndServerless.test.mjs"
Cohesion: 0.83
Nodes (3): killTree(), main(), waitForHttp()

### Community 129 - "exam-spike.k6.js"
Cohesion: 0.50
Nodes (3): errorRate, options, TOKENS

## Knowledge Gaps
- **298 isolated node(s):** `backendUrl`, `cspDirectives`, `nextConfig`, `name`, `private` (+293 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **20 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `AppError` connect `AppError` to `enrollment.service.ts`, `sendResponse`, `auth.ts`, `upload.ts`, `app.ts`, `auth.service.ts`, `exam.service.ts`, `user.service.ts`, `paymentSettings.service.ts`, `admin.service.ts`?**
  _High betweenness centrality (0.038) - this node is a cross-community bridge._
- **Why does `sendResponse()` connect `sendResponse` to `auth.ts`?**
  _High betweenness centrality (0.018) - this node is a cross-community bridge._
- **Why does `useAuth()` connect `useAuth` to `mockData.ts`, `toBengaliNumber`, `layout.tsx`, `HomeClientSections.tsx`, `payment-settings/page.tsx`, `courses/page.tsx`, `apiClient.ts`?**
  _High betweenness centrality (0.005) - this node is a cross-community bridge._
- **What connects `backendUrl`, `cspDirectives`, `nextConfig` to the rest of the system?**
  _298 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `admin.route.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05220288781932617 - nodes in this community are weakly interconnected._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.07142857142857142 - nodes in this community are weakly interconnected._
- **Should `enrollment.service.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12987012987012986 - nodes in this community are weakly interconnected._