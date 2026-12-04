import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
  paymentSettings: {
    findUnique: vi.fn(),
    upsert: vi.fn(),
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

import { PaymentSettingsService } from '../../src/modules/paymentSettings/paymentSettings.service.js';
import { AppError } from '../../src/lib/AppError.js';
import type { TokenPayload } from '../../src/lib/auth.js';

const adminPayload: TokenPayload = {
  userId: 'adm_1',
  email: 'admin@geniussquad.com',
  role: 'ADMIN',
  name: 'Platform Admin',
};

describe('PaymentSettingsService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns safe default numbers and null QR URLs when settings row does not exist yet', async () => {
    mockPrisma.paymentSettings.findUnique.mockResolvedValue(null);

    const settings = await PaymentSettingsService.getPaymentSettings();
    expect(settings.bkashNumber).toBe('01700000000');
    expect(settings.nagadNumber).toBe('01700000000');
    expect(settings.bkashQrUrl).toBeNull();
    expect(settings.nagadQrUrl).toBeNull();
  });

  it('updates numbers and external QR URL while attributing updatedBy from verified JWT', async () => {
    const now = new Date();
    mockPrisma.paymentSettings.upsert.mockResolvedValue({
      bkashNumber: '01812345678',
      nagadNumber: '01912345678',
      bkashQrUrl: 'https://cdn.example.com/bkash.png',
      nagadQrUrl: null,
      updatedBy: 'Platform Admin',
      updatedAt: now,
    });

    const result = await PaymentSettingsService.updatePaymentSettings(adminPayload, {
      bkashNumber: '01812345678',
      nagadNumber: '01912345678',
      bkashQrUrl: 'https://cdn.example.com/bkash.png',
      nagadQrUrl: null,
    });

    expect(mockPrisma.paymentSettings.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'default' },
        update: expect.objectContaining({
          bkashNumber: '01812345678',
          nagadNumber: '01912345678',
          bkashQrUrl: 'https://cdn.example.com/bkash.png',
          bkashQrImageData: null,
          bkashQrImageMime: null,
          nagadQrUrl: null,
          nagadQrImageData: null,
          nagadQrImageMime: null,
          updatedBy: 'Platform Admin',
        }),
      })
    );
    expect(result.bkashNumber).toBe('01812345678');
    expect(result.updatedBy).toBe('Platform Admin');
  });

  it('preserves stored QR binary when updating only numbers or referencing stored QR endpoint', async () => {
    mockPrisma.paymentSettings.upsert.mockResolvedValue({
      bkashNumber: '01755555555',
      nagadNumber: '01700000000',
      bkashQrUrl: '/api/v1/payment-settings/qr/bkash?v=100',
      nagadQrUrl: null,
      updatedBy: 'Platform Admin',
      updatedAt: new Date(),
    });

    await PaymentSettingsService.updatePaymentSettings(adminPayload, {
      bkashNumber: '01755555555',
      bkashQrUrl: '/api/v1/payment-settings/qr/bkash?v=100',
    });

    const upsertCall = mockPrisma.paymentSettings.upsert.mock.calls[0][0];
    expect(upsertCall.update.bkashQrImageData).toBeUndefined();
    expect(upsertCall.update.bkashQrImageMime).toBeUndefined();
  });

  it('stores uploaded QR image bytes in DB and serves decoded buffer via getQrImage', async () => {
    const sampleBytes = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const fakeFile = {
      buffer: sampleBytes,
      mimetype: 'image/png',
      size: sampleBytes.length,
    } as Express.Multer.File;

    mockPrisma.paymentSettings.upsert.mockImplementation(async ({ update }: any) => ({
      bkashNumber: '01700000000',
      nagadNumber: '01700000000',
      bkashQrUrl: update.bkashQrUrl,
      nagadQrUrl: null,
      updatedBy: update.updatedBy,
      updatedAt: new Date(),
    }));

    const uploaded = await PaymentSettingsService.uploadQrImage(adminPayload, 'bkash', fakeFile);
    expect(uploaded.url).toMatch(/^\/api\/v1\/payment-settings\/qr\/bkash\?v=\d+$/);
    expect(uploaded.mimetype).toBe('image/png');

    mockPrisma.paymentSettings.findUnique.mockResolvedValue({
      bkashQrImageData: sampleBytes.toString('base64'),
      bkashQrImageMime: 'image/png',
    });

    const fetched = await PaymentSettingsService.getQrImage('bkash');
    expect(fetched.mimetype).toBe('image/png');
    expect(fetched.buffer.equals(sampleBytes)).toBe(true);
  });

  it('throws 404 when QR image is absent and clears fields on deleteQrImage', async () => {
    mockPrisma.paymentSettings.findUnique.mockResolvedValue({
      nagadQrImageData: null,
      nagadQrImageMime: null,
    });

    await expect(PaymentSettingsService.getQrImage('nagad')).rejects.toMatchObject({
      statusCode: 404,
    });

    mockPrisma.paymentSettings.upsert.mockResolvedValue({
      bkashNumber: '01700000000',
      nagadNumber: '01700000000',
      bkashQrUrl: null,
      nagadQrUrl: null,
      updatedBy: 'Platform Admin',
      updatedAt: new Date(),
    });

    const cleared = await PaymentSettingsService.deleteQrImage(adminPayload, 'nagad');
    expect(cleared.nagadQrUrl).toBeNull();
    expect(mockPrisma.paymentSettings.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          nagadQrUrl: null,
          nagadQrImageData: null,
          nagadQrImageMime: null,
        }),
      })
    );
  });
});
