import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import BillingSectionShell from './BillingSectionShell';
import { useGuideStore } from '@/features/guide';

function CurrentPath() {
  const location = useLocation();
  return <span data-testid="current-path">{location.pathname}</span>;
}

const mocks = vi.hoisted(() => ({
  refresh: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/synkazoAuth', () => ({
  useSynkazoAuth: () => ({ currentUser: { id: 'user-1', role: 'org_admin' } }),
}));
vi.mock('@/queries/useBilling', () => ({
  useRefreshPlanMutation: () => ({ mutateAsync: mocks.refresh }),
}));
vi.mock('@/components/billing/BillingGuidedTour', () => ({
  default: ({ active, onDone }: { active: boolean; onDone: () => void }) =>
    active ? (
      <div data-testid="billing-guided-tour">
        <button type="button" onClick={onDone}>
          Finish billing tour
        </button>
      </div>
    ) : null,
}));

describe('BillingSectionShell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useGuideStore.setState({ paused: false });
  });

  afterEach(() => {
    cleanup();
  });

  it('pauses the project guide immediately on first checkout return until the billing tour finishes', () => {
    render(
      <MemoryRouter
        initialEntries={[
          '/organization/billing/overview?checkout=success&first_checkout=true&redirect=%2Fdashboard',
        ]}
      >
        <BillingSectionShell>
          <div>Billing content</div>
          <CurrentPath />
        </BillingSectionShell>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('billing-guided-tour')).toBeInTheDocument();
    expect(useGuideStore.getState().paused).toBe(true);

    fireEvent.click(
      screen.getByRole('button', { name: 'Finish billing tour' }),
    );

    expect(screen.queryByTestId('billing-guided-tour')).not.toBeInTheDocument();
    expect(useGuideStore.getState().paused).toBe(false);
    expect(screen.getByTestId('current-path')).toHaveTextContent('/dashboard');
  });
});
