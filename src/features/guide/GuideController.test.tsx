import { cleanup, render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import GuideController from './GuideController';
import { useGuideStore } from './guideStore';

const mocks = vi.hoisted(() => ({
  onboardingState: null as null | {
    status: 'active' | 'done';
    projectId: string | null;
    jobId: string | null;
  },
  projects: [{ id: 'marketplace-project' }],
}));

vi.mock('@/lib/synkazoAuth', () => ({
  useSynkazoAuth: () => ({
    currentUser: { id: 'installer', onboardingState: mocks.onboardingState },
    hasPermission: () => true,
  }),
}));
vi.mock('@/queries/useProjects', () => ({
  useProjectsQuery: () => ({ data: mocks.projects, isFetching: false }),
}));
vi.mock('./GuideLayer', () => ({ default: () => null }));
vi.mock('./useGuideSpot', () => ({ useGuideSpot: () => {} }));
vi.mock('./guideSync', () => ({ syncGuideToServer: vi.fn() }));

describe('GuideController Marketplace onboarding', () => {
  beforeEach(() => {
    mocks.onboardingState = null;
    mocks.projects = [{ id: 'marketplace-project' }];
    useGuideStore.setState({
      userId: null,
      status: 'idle',
      projectId: null,
      jobId: null,
      paused: false,
      sourceSetupOpen: false,
      spots: [],
    });
  });

  afterEach(cleanup);

  function mount() {
    render(
      <MemoryRouter
        initialEntries={['/projects/marketplace-project?tab=connections']}
      >
        <GuideController />
      </MemoryRouter>,
    );
  }

  it('follows the seeded project from a new Marketplace install', async () => {
    mocks.onboardingState = {
      status: 'active',
      projectId: 'marketplace-project',
      jobId: null,
    };
    mount();
    await waitFor(() =>
      expect(useGuideStore.getState()).toMatchObject({
        status: 'active',
        projectId: 'marketplace-project',
      }),
    );
  });

  it('uses the server activation when this browser retained idle state', async () => {
    useGuideStore.setState({ userId: 'installer' });
    mocks.onboardingState = {
      status: 'active',
      projectId: 'marketplace-project',
      jobId: null,
    };
    mount();
    await waitFor(() =>
      expect(useGuideStore.getState().projectId).toBe('marketplace-project'),
    );
  });

  it('does not restart a completed guide even with no projects', async () => {
    mocks.projects = [];
    mocks.onboardingState = { status: 'done', projectId: null, jobId: null };
    mount();
    await waitFor(() =>
      expect(useGuideStore.getState().userId).toBe('installer'),
    );
    expect(useGuideStore.getState().status).toBe('done');
  });

  it('does not start a guide for an existing project without first-run state', async () => {
    mount();
    await waitFor(() =>
      expect(useGuideStore.getState().userId).toBe('installer'),
    );
    expect(useGuideStore.getState().status).toBe('idle');
  });
});
