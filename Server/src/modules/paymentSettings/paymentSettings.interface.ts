export type PaymentChannelMethod = 'bkash' | 'nagad';

export interface IPaymentSettingsResponse {
  bkashNumber: string;
  nagadNumber: string;
  bkashQrUrl: string | null;
  nagadQrUrl: string | null;
  updatedBy: string | null;
  updatedAt: string | Date;
}

export interface IUpdatePaymentSettingsPayload {
  bkashNumber?: string;
  nagadNumber?: string;
  bkashQrUrl?: string | null;
  nagadQrUrl?: string | null;
}

export interface IQrImageResult {
  buffer: Buffer;
  mimetype: string;
}
