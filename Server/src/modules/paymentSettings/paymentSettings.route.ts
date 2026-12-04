import { Router } from 'express';
import { PaymentSettingsController } from './paymentSettings.controller.js';

const router = Router();

router.get('/', PaymentSettingsController.getPaymentSettings);
router.get('/qr/:method', PaymentSettingsController.getQrImage);

export const PaymentSettingsRoutes = router;
