import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthProvider, useAuth } from '../../src/context/AuthContext';

const mockApiClient = vi.hoisted(() => ({
  getMe: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
}));

vi.mock('../../src/lib/apiClient', () => ({
  apiClient: mockApiClient,
  default: mockApiClient,
}));

function TestConsumer() {
  const { user, token, isLoading, login, logout } = useAuth();
  return (
    <div>
      <span data-testid="loading">{String(isLoading)}</span>
      <span data-testid="token">{String(token)}</span>
      <span data-testid="user-name">{user?.name || 'anon'}</span>
      <span data-testid="father-name">{user?.father_name || ''}</span>
      <button onClick={() => login({ email: 'a@b.com', password: 'pw' })}>Login</button>
      <button onClick={() => logout()}>Logout</button>
    </div>
  );
}

describe('AuthContext & AuthProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('throws descriptive error when useAuth is used outside AuthProvider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<TestConsumer />)).toThrowError(
      'useAuth must be used within an AuthProvider'
    );
  });

  it('purges legacy token, verifies cookie via getMe(), and maps backend fields', async () => {
    localStorage.setItem('genius_token', 'legacy_jwt_value');
    mockApiClient.getMe.mockResolvedValue({
      success: true,
      data: {
        user: {
          id: 'u1',
          name: 'আব্দুল করিম',
          fatherName: 'রফিকুল ইসলাম',
          district: 'ঢাকা',
          upazila: 'মিরপুর',
          institution: 'ক্যান্টনমেন্ট কলেজ',
          email: 'student@geniussquad.com',
          phone: '01711223344',
          facebookUrl: 'https://facebook.com/abdul',
          role: 'STUDENT',
        },
      },
    });

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });

    expect(localStorage.getItem('genius_token')).toBeNull();
    expect(screen.getByTestId('token')).toHaveTextContent('null');
    expect(screen.getByTestId('user-name')).toHaveTextContent('আব্দুল করিম');
    expect(screen.getByTestId('father-name')).toHaveTextContent('রফিকুল ইসলাম');
    expect(localStorage.getItem('gs_current_user')).toContain('আব্দুল করিম');
  });

  it('clears cached user when session verification fails and supports login/logout', async () => {
    const user = userEvent.setup();
    localStorage.setItem(
      'gs_current_user',
      JSON.stringify({ id: 'old', name: 'Stale', email: 'stale@test.com', role: 'STUDENT' })
    );
    mockApiClient.getMe.mockRejectedValue(new Error('Unauthorized'));
    mockApiClient.login.mockResolvedValue({
      success: true,
      data: {
        user: {
          id: 'u2',
          name: 'নতুন শিক্ষার্থী',
          fatherName: 'পিতা',
          district: 'কুমিল্লা',
          upazila: 'সদর',
          institution: 'ভিক্টোরিয়া কলেজ',
          email: 'new@test.com',
          phone: '01811223344',
          facebookUrl: 'https://facebook.com/new',
          role: 'STUDENT',
        },
      },
    });
    mockApiClient.logout.mockRejectedValue(new Error('Network down'));

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });
    expect(screen.getByTestId('user-name')).toHaveTextContent('anon');
    expect(localStorage.getItem('gs_current_user')).toBeNull();

    await user.click(screen.getByText('Login'));
    await waitFor(() => {
      expect(screen.getByTestId('user-name')).toHaveTextContent('নতুন শিক্ষার্থী');
    });

    await user.click(screen.getByText('Logout'));
    await waitFor(() => {
      expect(screen.getByTestId('user-name')).toHaveTextContent('anon');
    });
    expect(localStorage.getItem('gs_current_user')).toBeNull();
  });
});
