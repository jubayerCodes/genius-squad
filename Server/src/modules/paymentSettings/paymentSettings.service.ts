import { prisma } from '../../lib/prisma.js';
import { isDbConfigured, memoryStore } from '../../lib/dbStore.js';
import { AppError } from '../../lib/AppError.js';
import { TokenPayload } from '../../lib/auth.js';
import {
  IPaymentSettingsResponse,
  IQrImageResult,
  IUpdatePaymentSettingsPayload,
  PaymentChannelMethod,
} from './paymentSettings.interface.js';

const DEFAULT_SETTINGS_ID = 'default';
const DEFAULT_PHONE = '01700000000';

const PUBLIC_SELECT = {
  bkashNumber: true,
  nagadNumber: true,
  bkashQrUrl: true,
  nagadQrUrl: true,
  updatedBy: true,
  updatedAt: true,
} as const;

const CHANNEL_FIELDS = {
  bkash: {
    qrUrlKey: 'bkashQrUrl',
    qrDataKey: 'bkashQrImageData',
    qrMimeKey: 'bkashQrImageMime',
  },
  nagad: {
    qrUrlKey: 'nagadQrUrl',
    qrDataKey: 'nagadQrImageData',
    qrMimeKey: 'nagadQrImageMime',
  },
} as const;

function toPublicResponse(record: {
  bkashNumber: string;
  nagadNumber: string;
  bkashQrUrl: string | null;
  nagadQrUrl: string | null;
  updatedBy: string | null;
  updatedAt: Date | string;
}): IPaymentSettingsResponse {
  return {
    bkashNumber: record.bkashNumber,
    nagadNumber: record.nagadNumber,
    bkashQrUrl: record.bkashQrUrl,
    nagadQrUrl: record.nagadQrUrl,
    updatedBy: record.updatedBy,
    updatedAt: record.updatedAt,
  };
}

function defaultPublicSettings(): IPaymentSettingsResponse {
  return {
    bkashNumber: DEFAULT_PHONE,
    nagadNumber: DEFAULT_PHONE,
    bkashQrUrl: null,
    nagadQrUrl: null,
    updatedBy: null,
    updatedAt: new Date(0).toISOString(),
  };
}

function isStoredDbQrPath(url: string, method: PaymentChannelMethod): boolean {
  return url.startsWith(`/api/v1/payment-settings/qr/${method}`);
}

const getPaymentSettings = async (): Promise<IPaymentSettingsResponse> => {
  if (isDbConfigured) {
    const existing = await prisma.paymentSettings.findUnique({
      where: { id: DEFAULT_SETTINGS_ID },
      select: PUBLIC_SELECT,
    });
    return existing ? toPublicResponse(existing) : defaultPublicSettings();
  }

  return toPublicResponse(memoryStore.paymentSettings);
};

const getQrImage = async (method: PaymentChannelMethod): Promise<IQrImageResult> => {
  const { qrDataKey, qrMimeKey } = CHANNEL_FIELDS[method];

  let encoded: string | null = null;
  let mimetype: string | null = null;

  if (isDbConfigured) {
    const row = await prisma.paymentSettings.findUnique({
      where: { id: DEFAULT_SETTINGS_ID },
      select: {
        [qrDataKey]: true,
        [qrMimeKey]: true,
      },
    });
    if (row) {
      encoded = (row as Record<string, string | null>)[qrDataKey] ?? null;
      mimetype = (row as Record<string, string | null>)[qrMimeKey] ?? null;
    }
  } else {
    encoded = memoryStore.paymentSettings[qrDataKey];
    mimetype = memoryStore.paymentSettings[qrMimeKey];
  }

  if (!encoded || !mimetype) {
    throw new AppError(404, 'QR কোডের ছবি পাওয়া যায়নি।');
  }

  return {
    buffer: Buffer.from(encoded, 'base64'),
    mimetype,
  };
};

function applyChannelQrUpdate(
  method: PaymentChannelMethod,
  incomingUrl: string | null | undefined,
  target: Record<string, any>
): void {
  if (incomingUrl === undefined) return;
  const { qrUrlKey, qrDataKey, qrMimeKey } = CHANNEL_FIELDS[method];

  if (incomingUrl === null) {
    target[qrUrlKey] = null;
    target[qrDataKey] = null;
    target[qrMimeKey] = null;
    return;
  }

  target[qrUrlKey] = incomingUrl;
  // Clear stored binary data when switching to an external or file-path URL
  if (!isStoredDbQrPath(incomingUrl, method)) {
    target[qrDataKey] = null;
    target[qrMimeKey] = null;
  }
}

const updatePaymentSettings = async (
  adminPayload: TokenPayload,
  payload: IUpdatePaymentSettingsPayload
): Promise<IPaymentSettingsResponse> => {
  const actor = adminPayload.name || adminPayload.email;
  const updateData: Record<string, any> = {
    updatedBy: actor,
  };

  if (payload.bkashNumber !== undefined) {
    updateData.bkashNumber = payload.bkashNumber;
  }
  if (payload.nagadNumber !== undefined) {
    updateData.nagadNumber = payload.nagadNumber;
  }

  applyChannelQrUpdate('bkash', payload.bkashQrUrl, updateData);
  applyChannelQrUpdate('nagad', payload.nagadQrUrl, updateData);

  if (isDbConfigured) {
    const saved = await prisma.paymentSettings.upsert({
      where: { id: DEFAULT_SETTINGS_ID },
      update: updateData,
      create: {
        id: DEFAULT_SETTINGS_ID,
        bkashNumber: payload.bkashNumber ?? DEFAULT_PHONE,
        nagadNumber: payload.nagadNumber ?? DEFAULT_PHONE,
        ...updateData,
      },
      select: PUBLIC_SELECT,
    });
    return toPublicResponse(saved);
  }

  memoryStore.paymentSettings = {
    ...memoryStore.paymentSettings,
    ...updateData,
    updatedAt: new Date(),
  };

  return toPublicResponse(memoryStore.paymentSettings);
};

const uploadQrImage = async (
  adminPayload: TokenPayload,
  method: PaymentChannelMethod,
  file: Express.Multer.File
): Promise<{
  url: string;
  method: PaymentChannelMethod;
  mimetype: string;
  size: number;
  settings: IPaymentSettingsResponse;
}> => {
  const actor = adminPayload.name || adminPayload.email;
  const { qrUrlKey, qrDataKey, qrMimeKey } = CHANNEL_FIELDS[method];
  const qrUrl = `/api/v1/payment-settings/qr/${method}?v=${Date.now()}`;
  const base64Data = file.buffer.toString('base64');

  const updateData = {
    [qrUrlKey]: qrUrl,
    [qrDataKey]: base64Data,
    [qrMimeKey]: file.mimetype,
    updatedBy: actor,
  };

  let settings: IPaymentSettingsResponse;
  if (isDbConfigured) {
    const saved = await prisma.paymentSettings.upsert({
      where: { id: DEFAULT_SETTINGS_ID },
      update: updateData,
      create: {
        id: DEFAULT_SETTINGS_ID,
        bkashNumber: DEFAULT_PHONE,
        nagadNumber: DEFAULT_PHONE,
        ...updateData,
      },
      select: PUBLIC_SELECT,
    });
    settings = toPublicResponse(saved);
  } else {
    memoryStore.paymentSettings = {
      ...memoryStore.paymentSettings,
      ...updateData,
      updatedAt: new Date(),
    };
    settings = toPublicResponse(memoryStore.paymentSettings);
  }

  return {
    url: qrUrl,
    method,
    mimetype: file.mimetype,
    size: file.size,
    settings,
  };
};

const deleteQrImage = async (
  adminPayload: TokenPayload,
  method: PaymentChannelMethod
): Promise<IPaymentSettingsResponse> => {
  const actor = adminPayload.name || adminPayload.email;
  const { qrUrlKey, qrDataKey, qrMimeKey } = CHANNEL_FIELDS[method];

  const clearData = {
    [qrUrlKey]: null,
    [qrDataKey]: null,
    [qrMimeKey]: null,
    updatedBy: actor,
  };

  if (isDbConfigured) {
    const saved = await prisma.paymentSettings.upsert({
      where: { id: DEFAULT_SETTINGS_ID },
      update: clearData,
      create: {
        id: DEFAULT_SETTINGS_ID,
        bkashNumber: DEFAULT_PHONE,
        nagadNumber: DEFAULT_PHONE,
        ...clearData,
      },
      select: PUBLIC_SELECT,
    });
    return toPublicResponse(saved);
  }

  memoryStore.paymentSettings = {
    ...memoryStore.paymentSettings,
    ...clearData,
    updatedAt: new Date(),
  };

  return toPublicResponse(memoryStore.paymentSettings);
};

export const PaymentSettingsService = {
  getPaymentSettings,
  getQrImage,
  updatePaymentSettings,
  uploadQrImage,
  deleteQrImage,
};
