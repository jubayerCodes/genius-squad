import { Request, Response } from 'express';
import { catchAsync } from '../../lib/catchAsync.js';
import { sendResponse } from '../../lib/sendResponse.js';
import { AppError } from '../../lib/AppError.js';
import { PaymentSettingsService } from './paymentSettings.service.js';
import { PaymentChannelMethod } from './paymentSettings.interface.js';

function parsePaymentMethodParam(raw: unknown): PaymentChannelMethod {
  const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (normalized === 'bkash' || normalized === 'nagad') {
    return normalized;
  }
  throw new AppError(400, 'অবৈধ পেমেন্ট মাধ্যম। শুধুমাত্র bkash অথবা nagad গ্রহণযোগ্য।');
}

const getPaymentSettings = catchAsync(async (_req: Request, res: Response) => {
  const settings = await PaymentSettingsService.getPaymentSettings();

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');

  sendResponse(res, {
    statusCode: 200,
    success: true,
    data: { settings },
  });
});

const getQrImage = catchAsync(async (req: Request, res: Response) => {
  const method = parsePaymentMethodParam(req.params.method);
  const { buffer, mimetype } = await PaymentSettingsService.getQrImage(method);

  res.setHeader('Content-Type', mimetype);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'");
  res.setHeader('Cache-Control', 'no-cache');
  res.status(200).send(buffer);
});

const updatePaymentSettings = catchAsync(async (req: Request, res: Response) => {
  const settings = await PaymentSettingsService.updatePaymentSettings(req.user!, req.body);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'বিকাশ ও নগদ পেমেন্ট সেটিংস সফলভাবে আপডেট করা হয়েছে।',
    data: { settings },
  });
});

const uploadQrImage = catchAsync(async (req: Request, res: Response) => {
  const method = parsePaymentMethodParam(req.params.method);

  if (!req.file) {
    throw new AppError(400, 'অনুগ্রহ করে একটি QR কোড ছবি সিলেক্ট করুন।');
  }

  const result = await PaymentSettingsService.uploadQrImage(req.user!, method, req.file);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: `${method === 'bkash' ? 'bKash' : 'Nagad'} QR কোডের ছবি সফলভাবে আপলোড করা হয়েছে।`,
    data: result,
  });
});

const deleteQrImage = catchAsync(async (req: Request, res: Response) => {
  const method = parsePaymentMethodParam(req.params.method);
  const settings = await PaymentSettingsService.deleteQrImage(req.user!, method);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: `${method === 'bkash' ? 'bKash' : 'Nagad'} QR কোড সফলভাবে মুছে ফেলা হয়েছে।`,
    data: { settings },
  });
});

export const PaymentSettingsController = {
  getPaymentSettings,
  getQrImage,
  updatePaymentSettings,
  uploadQrImage,
  deleteQrImage,
};
