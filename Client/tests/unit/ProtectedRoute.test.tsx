import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import ProtectedRoute from '../../src/components/ProtectedRoute';

const mockReplace = vi.fn();
let mockPathname = '/admin/courses';
let mockAuthState: {
  user: { id: string; role: 'STUDENT' | 'ADMIN' | 'SUPER_ADMIN' } | null;
  isLoading: boolean;
} = {
  user: null,
  isLoading: false,
};

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => mockPathname,
}));

vi.mock('../../src/context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

describe('ProtectedRoute role & auth guard', () => {
  beforeEach(() => {
    mockReplace.mockClear();
    mockPathname = '/admin/courses';
  });

  it('renders loading skeleton while auth state is loading', () => {
    mockAuthState = { user: null, isLoading: true };
    const { container } = render(
      <ProtectedRoute allowedRoles={['STUDENT']}>
        <div>Secret Content</div>
      </ProtectedRoute>
    );

    expect(screen.queryByText('Secret Content')).not.toBeInTheDocument();
    expect(container.querySelector('.animate-pulse')).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('redirects unauthenticated users to /login with encoded return path', async () => {
    mockAuthState = { user: null, isLoading: false };
    render(
      <ProtectedRoute allowedRoles={['ADMIN']}>
        <div>Admin Panel</div>
      </ProtectedRoute>
    );

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/login?redirect=%2Fadmin%2Fcourses');
    });
    expect(screen.queryByText('Admin Panel')).not.toBeInTheDocument();
  });

  it('redirects STUDENT away from ADMIN routes to /dashboard', async () => {
    mockAuthState = { user: { id: 'u1', role: 'STUDENT' }, isLoading: false };
    render(
      <ProtectedRoute allowedRoles={['ADMIN']}>
        <div>Admin Panel</div>
      </ProtectedRoute>
    );

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/dashboard');
    });
    expect(screen.queryByText('Admin Panel')).not.toBeInTheDocument();
  });

  it('redirects ADMIN away from STUDENT-only routes to /admin', async () => {
    mockPathname = '/exams/123/take';
    mockAuthState = { user: { id: 'a1', role: 'ADMIN' }, isLoading: false };
    render(
      <ProtectedRoute allowedRoles={['STUDENT']}>
        <div>Take Exam</div>
      </ProtectedRoute>
    );

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/admin');
    });
    expect(screen.queryByText('Take Exam')).not.toBeInTheDocument();
  });

  it('grants SUPER_ADMIN access to ADMIN-protected routes', () => {
    mockAuthState = { user: { id: 'sa1', role: 'SUPER_ADMIN' }, isLoading: false };
    render(
      <ProtectedRoute allowedRoles={['ADMIN']}>
        <div>Admin Panel</div>
      </ProtectedRoute>
    );

    expect(screen.getByText('Admin Panel')).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
