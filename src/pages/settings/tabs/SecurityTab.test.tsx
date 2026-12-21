import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import SecurityTab from './SecurityTab';

const mocks = vi.hoisted(() => ({
  hasPassword: false,
  changePassword: vi.fn().mockResolvedValue(undefined),
  refreshUser: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/synkazoAuth', () => ({
  useSynkazoAuth: () => ({
    currentUser: {
      id: 'user-1',
      role: 'org_admin',
      hasPassword: mocks.hasPassword,
    },
    refreshUser: mocks.refreshUser,
    logout: vi.fn(),
  }),
}));
vi.mock('@/queries/useUsers', () => ({
  useChangePasswordMutation: () => ({
    mutateAsync: mocks.changePassword,
    isPending: false,
  }),
  useDeactivateMeMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/hooks/useConfirmDialog', () => ({
  useConfirmDialog: () => ({ confirm: vi.fn() }),
}));
vi.mock('@/lib/toast', () => ({
  showToast: { success: vi.fn(), error: vi.fn() },
}));

describe('SecurityTab password setup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.hasPassword = false;
  });
  afterEach(cleanup);

  it('sets an initial password without asking for a current one and refreshes the user', async () => {
    const view = render(<SecurityTab />);
    expect(screen.queryByText('Current Password')).not.toBeInTheDocument();
    expect(screen.getByText('Password', { exact: true })).toBeInTheDocument();
    fireEvent.change(document.getElementById('new-pw')!, {
      target: { value: 'StrongPass123!' },
    });
    fireEvent.change(document.getElementById('confirm-pw')!, {
      target: { value: 'StrongPass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Set Password' }));
    await waitFor(() =>
      expect(mocks.changePassword).toHaveBeenCalledWith({
        newPassword: 'StrongPass123!',
      }),
    );
    expect(mocks.refreshUser).toHaveBeenCalledTimes(1);
    mocks.hasPassword = true;
    view.rerender(<SecurityTab />);
    expect(screen.getByText('Current Password')).toBeInTheDocument();
  });

  it('requires the current password when one is already set', async () => {
    mocks.hasPassword = true;
    render(<SecurityTab />);
    expect(screen.getByText('New Password')).toBeInTheDocument();
    expect(screen.getByText('Confirm New Password')).toBeInTheDocument();
    fireEvent.change(document.getElementById('current-pw')!, {
      target: { value: 'old-password' },
    });
    fireEvent.change(document.getElementById('new-pw')!, {
      target: { value: 'StrongPass123!' },
    });
    fireEvent.change(document.getElementById('confirm-pw')!, {
      target: { value: 'StrongPass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Change Password' }));
    await waitFor(() =>
      expect(mocks.changePassword).toHaveBeenCalledWith({
        currentPassword: 'old-password',
        newPassword: 'StrongPass123!',
      }),
    );
  });
});
