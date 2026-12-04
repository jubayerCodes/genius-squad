import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import AdminPaymentSettingsPage from '../../src/app/admin/payment-settings/page';
import CoursePaymentPage from '../../src/app/courses/[id]/payment/page';
import { Suspense } from 'react';

const mockPush = vi.fn();
const mockReplace = vi.fn();

const mockApiClient = vi.hoisted(() => ({
  getPaymentSettings: vi.fn(),
  getAdminPaymentSettings: vi.fn(),
  updatePaymentSettings: vi.fn(),
  uploadPaymentQr: vi.fn(),
  deletePaymentQr: vi.fn(),
  getCourse: vi.fn(),
  createEnrollment: vi.fn(),
}));

let mockAuthState = {
  user: {
    id: 'adm_1',
    name: 'Admin',
    email: 'admin@geniussquad.com',
    phone: '01700000000',
    role: 'ADMIN' as const,
  },
  isLoading: false,
  pendingEnrollmentData: null,
  setEnrollments: vi.fn(),
};

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  usePathname: () => '/admin/payment-settings',
}));

vi.mock('../../src/context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../../src/lib/apiClient', () => ({
  apiClient: mockApiClient,
  default: mockApiClient,
}));

describe('Payment Settings Admin UI & Live Checkout Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiClient.getCourse.mockResolvedValue({ success: false });
  });

  it('allows admin to view and update bKash & Nagad numbers and QR URLs', async () => {
    mockApiClient.getAdminPaymentSettings.mockResolvedValue({
      success: true,
      data: {
        settings: {
          bkashNumber: '01700000000',
          nagadNumber: '01700000000',
          bkashQrUrl: null,
          nagadQrUrl: null,
          updatedBy: null,
          updatedAt: new Date().toISOString(),
        },
      },
    });

    mockApiClient.updatePaymentSettings.mockResolvedValue({
      success: true,
      message: 'বিকাশ ও নগদ পেমেন্ট সেটিংস সফলভাবে আপডেট করা হয়েছে।',
      data: {
        settings: {
          bkashNumber: '01812345678',
          nagadNumber: '01987654321',
          bkashQrUrl: 'https://cdn.example.com/bkash-qr.png',
          nagadQrUrl: null,
          updatedBy: 'Admin',
          updatedAt: new Date().toISOString(),
        },
      },
    });

    render(<AdminPaymentSettingsPage />);

    const bkashInput = await screen.findByLabelText(/bKash Send Money নম্বর/i);
    const nagadInput = await screen.findByLabelText(/Nagad Send Money নম্বর/i);

    await waitFor(() => {
      expect((bkashInput as HTMLInputElement).value).toBe('01700000000');
    });
    expect(screen.getAllByText('QR কোড সেট করা নেই')).toHaveLength(2);

    fireEvent.change(bkashInput, { target: { value: '01812345678' } });
    fireEvent.change(nagadInput, { target: { value: '01987654321' } });

    const urlTabs = screen.getAllByRole('button', { name: 'সরাসরি ইমেজ লিংক' });
    fireEvent.click(urlTabs[0]);

    const urlInput = screen.getByLabelText(/bKash QR কোডের ইমেজ URL/i);
    fireEvent.change(urlInput, {
      target: { value: 'https://cdn.example.com/bkash-qr.png' },
    });

    const saveBtn = screen.getByRole('button', { name: /পরিবর্তন সংরক্ষণ করুন/ });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(mockApiClient.updatePaymentSettings).toHaveBeenCalledWith({
        bkashNumber: '01812345678',
        nagadNumber: '01987654321',
        bkashQrUrl: 'https://cdn.example.com/bkash-qr.png',
      });
    });

    expect(
      await screen.findByText('বিকাশ ও নগদ পেমেন্ট সেটিংস সফলভাবে আপডেট করা হয়েছে।')
    ).toBeInTheDocument();
  });

  it('displays live bKash & Nagad numbers and QR codes on student checkout page', async () => {
    mockApiClient.getPaymentSettings.mockResolvedValue({
      success: true,
      data: {
        settings: {
          bkashNumber: '01812345678',
          nagadNumber: '01987654321',
          bkashQrUrl: '/api/v1/payment-settings/qr/bkash?v=123',
          nagadQrUrl: 'https://cdn.example.com/nagad-qr.png',
        },
      },
    });

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    const paramsPromise = Promise.resolve({ id: 'hsc-academic' });
    await act(async () => {
      render(
        <Suspense fallback={<div>loading</div>}>
          <CoursePaymentPage params={paramsPromise} />
        </Suspense>
      );
      await paramsPromise;
    });

    const targetNumberEl = await screen.findByTestId('payment-target-number');
    expect(targetNumberEl).toHaveTextContent('০১৮১২-৩৪৫৬৭৮');
    expect(screen.getAllByText('০১৮১২-৩৪৫৬৭৮')).toHaveLength(2);
    const bkashImg = screen.getByAltText('bKash QR Code') as HTMLImageElement;
    expect(bkashImg.getAttribute('src')).toBe('/api/v1/payment-settings/qr/bkash?v=123');

    fireEvent.click(screen.getByRole('button', { name: 'কপি করুন' }));
    expect(writeText).toHaveBeenCalledWith('01812345678');

    fireEvent.click(screen.getByRole('button', { name: /Nagad/i }));
    await waitFor(() => {
      expect(screen.getByTestId('payment-target-number')).toHaveTextContent('০১৯৮৭-৬৫৪৩২১');
    });
    expect(screen.getAllByText('০১৯৮৭-৬৫৪৩২১')).toHaveLength(2);
    const nagadImg = screen.getByAltText('Nagad QR Code') as HTMLImageElement;
    expect(nagadImg.getAttribute('src')).toBe('https://cdn.example.com/nagad-qr.png');
  });

  it('omits QR code completely on student checkout page when QR is not configured (optional QR)', async () => {
    mockApiClient.getPaymentSettings.mockResolvedValue({
      success: true,
      data: {
        settings: {
          bkashNumber: '01612691268',
          nagadNumber: '01612691268',
          bkashQrUrl: null,
          nagadQrUrl: null,
        },
      },
    });

    const paramsPromise = Promise.resolve({ id: 'hsc-academic' });
    await act(async () => {
      render(
        <Suspense fallback={<div>loading</div>}>
          <CoursePaymentPage params={paramsPromise} />
        </Suspense>
      );
      await paramsPromise;
    });

    const targetNumberEl = await screen.findByTestId('payment-target-number');
    expect(targetNumberEl).toHaveTextContent('০১৬১২-৬৯১২৬৮');
    expect(screen.queryByAltText(/QR Code/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/QR কোড স্ক্যান করুন/i)).not.toBeInTheDocument();
    expect(
      screen.getByText('নিচের নম্বরে Send Money করে ট্রানজেকশন আইডি সাবমিট করুন।')
    ).toBeInTheDocument();
  });
});
