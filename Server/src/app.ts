import express, { Application, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import dotenv from 'dotenv';
import path from 'path';
import os from 'os';
import applicationRoutes from './routes/index.js';
import { globalErrorHandler } from './middlewares/globalErrorHandler.js';
import { apiRateLimiter } from './middlewares/rateLimiter.js';
import { AppError } from './lib/AppError.js';
import { prisma } from './lib/prisma.js';
import { isDbConfigured } from './lib/dbStore.js';

dotenv.config();

export const app: Application = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

function isAllowedOrigin(origin?: string): boolean {
  if (!origin) return true;

  const normalized = origin.replace(/\/+$/, '');
  const configured = (process.env.CLIENT_URL || '')
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  const devOrigins =
    process.env.NODE_ENV !== 'production'
      ? [
          'http://localhost:3000',
          'http://127.0.0.1:3000',
          'http://localhost:3100',
          'http://127.0.0.1:3100',
          'http://localhost:3111',
          'http://127.0.0.1:3111',
        ]
      : [];

  if (configured.includes(normalized) || devOrigins.includes(normalized)) {
    return true;
  }

  const previewPattern = process.env.ALLOWED_ORIGIN_REGEX?.trim();
  if (previewPattern) {
    try {
      return new RegExp(previewPattern).test(normalized);
    } catch {
      return false;
    }
  }

  return false;
}

app.use(
  cors({
    origin: (origin, callback) => {
      callback(null, isAllowedOrigin(origin));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  })
);

// Defend cookie-authenticated mutations against cross-site request forgery (CSRF)
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function enforceCsrfOriginAndContentType(req: Request, _res: Response, next: NextFunction): void {
  if (!STATE_CHANGING_METHODS.has(req.method)) {
    return next();
  }

  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const referer = typeof req.headers.referer === 'string' ? req.headers.referer : undefined;
  const secFetchSite =
    typeof req.headers['sec-fetch-site'] === 'string' ? req.headers['sec-fetch-site'] : undefined;
  const contentType =
    typeof req.headers['content-type'] === 'string' ? req.headers['content-type'].toLowerCase() : '';

  if (contentType.includes('application/x-www-form-urlencoded') || contentType.startsWith('text/plain')) {
    return next(new AppError(415, 'অসমর্থিত অনুরোধ ফরম্যাট। শুধুমাত্র JSON অথবা ফাইল আপলোড সমর্থিত।'));
  }

  if (origin) {
    if (!isAllowedOrigin(origin)) {
      return next(new AppError(403, 'ক্রস-অরিজিন (CSRF) অনুরোধ অনুমোদিত নয়।'));
    }
    return next();
  }

  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (!isAllowedOrigin(refOrigin)) {
        return next(new AppError(403, 'ক্রস-অরিজিন রেফারার অনুমোদিত নয়।'));
      }
      return next();
    } catch {
      return next(new AppError(403, 'অবৈধ রেফারার হেডার।'));
    }
  }

  const hasBearerAuth =
    typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ');
  if (secFetchSite === 'cross-site' && !hasBearerAuth) {
    return next(new AppError(403, 'ক্রস-সাইট অনুরোধ নিরাপত্তা নীতিমালার কারণে ব্লক করা হয়েছে।'));
  }

  next();
}

app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));

// Static file serving for validated course images (supports local disk and serverless /tmp)
const staticUploadOptions = {
  setHeaders: (res: Response) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
  },
};
app.use('/uploads', express.static(path.join(process.cwd(), 'uploads'), staticUploadOptions));
app.use('/uploads', express.static(path.join(os.tmpdir(), 'uploads'), staticUploadOptions));

// Prevent shared proxy/CDN caching of user-specific or authenticated routes
const setPrivateNoStore = (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  next();
};
app.use(
  ['/api/v1/auth', '/api/v1/users', '/api/v1/enrollments', '/api/v1/exams', '/api/v1/admin'],
  setPrivateNoStore
);

// Root Endpoint - Operational confirmation
app.get('/', (_req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'Genius Squad API Server is live and operational.',
    healthCheck: '/api/v1/health',
    timestamp: new Date().toISOString(),
  });
});

// Deep Health Check (verifies DB readiness when configured)
app.get('/api/v1/health', async (_req: Request, res: Response) => {
  if (!isDbConfigured) {
    if (process.env.NODE_ENV === 'production') {
      res.status(503).json({
        status: 'degraded',
        database: 'unconfigured',
        message: 'Database configuration is missing in production.',
        timestamp: new Date().toISOString(),
      });
      return;
    }

    res.json({
      status: 'healthy',
      database: 'memory_fallback',
      message: 'Genius Squad Modular API Server (v1) is up and running!',
      timestamp: new Date().toISOString(),
    });
    return;
  }

  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      status: 'healthy',
      database: 'connected',
      message: 'Genius Squad Modular API Server (v1) is up and running!',
      timestamp: new Date().toISOString(),
    });
  } catch {
    res.status(503).json({
      status: 'degraded',
      database: 'disconnected',
      message: 'Database health check failed.',
      timestamp: new Date().toISOString(),
    });
  }
});

// Dynamic Application Routes Mounted at /api/v1
app.use('/api/v1', apiRateLimiter, enforceCsrfOriginAndContentType, applicationRoutes);

// 404 Handler
app.use((req: Request, _res: Response, next) => {
  next(new AppError(404, `রাউট ${req.originalUrl} খুঁজে পাওয়া যায়নি (Not Found)`));
});

// Global Error Handler
app.use(globalErrorHandler);

export default app;
