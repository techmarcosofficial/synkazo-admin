import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TooltipProvider } from '@/components/ui/tooltip';
import SourceSetupDialog from './SourceSetupDialog';
import { useGuideStore, useIsGuidedProject } from '@/features/guide';

vi.stubGlobal(
  'ResizeObserver',
  class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  mutate: vi.fn(),
  pathname: '/dashboard',
  search: '',
}));

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return {
    ...actual,
    useNavigate: () => mocks.navigate,
    useLocation: () => ({ pathname: mocks.pathname, search: mocks.search }),
  };
});

vi.mock('@/lib/synkazoAuth', () => ({
  useSynkazoAuth: () => ({
    hasRole: (role: string) => role === 'org_admin',
  }),
}));

vi.mock('@/queries/useEntitlements', () => ({
  useEntitlements: () => ({
    syncDirection: () => true,
  }),
}));

vi.mock('@/features/projects/hooks', () => ({
  usePlatforms: () => ({
    isLoading: false,
    data: [
      { platformId: 'servicetitan', label: 'ServiceTitan' },
      { platformId: 'dataforma', label: 'Dataforma' },
      { platformId: 'hubspot', label: 'HubSpot' },
    ],
  }),
}));

vi.mock('@/queries/useProjects', () => ({
  useProjectsQuery: () => ({
    data: [
      {
        id: 'proj-123',
        name: 'www.testingexample.com — Synkazo',
        sourcePlatformId: null,
        destPlatformId: 'hubspot',
      },
    ],
  }),
  useUpdateProjectMutation: () => ({
    isPending: false,
    mutate: mocks.mutate,
  }),
}));

vi.mock('@/lib/toast', () => ({
  showToast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('SourceSetupDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pathname = '/dashboard';
    mocks.search = '';
    useGuideStore.setState({ paused: false, sourceSetupOpen: false });
    mocks.mutate.mockImplementation((_payload, opts) => {
      opts?.onSuccess?.();
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('shows green border on pre-connected HubSpot card, selects sync direction on card click, and lands on ?tab=connections on Continue', () => {
    render(
      <TooltipProvider>
        <SourceSetupDialog />
      </TooltipProvider>,
    );

    // Helper trigger '?' appears next to the heading instead of an inline description block.
    expect(
      screen.getByRole('button', {
        name: 'About choosing your source platform',
      }),
    ).toBeInTheDocument();
    expect(
      document.querySelector('[data-slot="dialog-description"]'),
    ).toHaveClass('sr-only');

    const hubspotLabel = screen
      .getAllByText('HubSpot')
      .find((el) => el.closest('.border-success'));
    expect(hubspotLabel).toBeTruthy();

    // Pick ServiceTitan as source platform by clicking its card.
    fireEvent.click(screen.getByText('ServiceTitan'));

    // Clicking the Sync Direction card body (not just the radio circle) selects One Way / Two Way.
    fireEvent.click(screen.getByText('Source ↔ HubSpot'));
    const twoWayRadio = document.getElementById('project-sync-mode-two_way');
    expect(twoWayRadio).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(screen.getByText('Source → HubSpot'));
    const oneWayRadio = document.getElementById('project-sync-mode-one_way');
    expect(oneWayRadio).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(mocks.mutate).toHaveBeenCalledWith(
      {
        id: 'proj-123',
        data: { sourcePlatformId: 'servicetitan', syncMode: 'one_way' },
      },
      expect.any(Object),
    );
    expect(mocks.navigate).toHaveBeenCalledWith(
      '/projects/proj-123?tab=connections',
    );
    // Dialog closes immediately after one Continue click without needing a second press.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('waits for the billing tour to release the guide pause', () => {
    useGuideStore.setState({ paused: true });
    render(
      <TooltipProvider>
        <SourceSetupDialog />
      </TooltipProvider>,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    act(() => useGuideStore.getState().setPaused(false));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('hides the project guide until the required source picker is completed', () => {
    useGuideStore.setState({
      status: 'active',
      projectId: 'proj-123',
      jobId: null,
    });
    const guided = renderHook(() => useIsGuidedProject('proj-123'));
    render(
      <TooltipProvider>
        <SourceSetupDialog />
      </TooltipProvider>,
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(useGuideStore.getState().sourceSetupOpen).toBe(true);
    expect(guided.result.current).toBe(false);

    fireEvent.click(screen.getByText('ServiceTitan'));
    fireEvent.click(screen.getByText('Source → HubSpot'));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(useGuideStore.getState().sourceSetupOpen).toBe(false);
    expect(guided.result.current).toBe(true);
    guided.unmount();
  });

  it('stays hidden on the first checkout return before the tour pause effect runs', () => {
    mocks.pathname = '/organization/billing/overview';
    mocks.search = '?checkout=success&first_checkout=true';
    render(
      <TooltipProvider>
        <SourceSetupDialog />
      </TooltipProvider>,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
