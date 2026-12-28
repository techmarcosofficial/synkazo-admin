import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

import GuideLayer from './GuideLayer';
import { useGuideStore } from './guideStore';
import { syncGuideToServer } from './guideSync';
import { useGuideSpot } from './useGuideSpot';

import { useSynkazoAuth } from '@/lib/synkazoAuth';
import { useProjectsQuery } from '@/queries/useProjects';

/**
 * Starts the first-run guide for an organisation with no projects, resumes a
 * server-bound Marketplace guide, and owns the Projects sidebar hint.
 */
export default function GuideController() {
  const location = useLocation();
  const { currentUser, hasPermission } = useSynkazoAuth();
  const canCreate = hasPermission('project.create');
  const projectsQuery = useProjectsQuery();
  const projects = projectsQuery.data;

  const status = useGuideStore((s) => s.status);
  const projectId = useGuideStore((s) => s.projectId);
  const bindUser = useGuideStore((s) => s.bindUser);
  const start = useGuideStore((s) => s.start);
  const setProject = useGuideStore((s) => s.setProject);

  useEffect(() => {
    if (currentUser?.id)
      bindUser(currentUser.id, currentUser.onboardingState ?? undefined);
  }, [currentUser?.id, bindUser]);

  useEffect(() => {
    let prev = useGuideStore.getState();
    const unsub = useGuideStore.subscribe((s) => {
      if (
        s.userId &&
        (s.status !== prev.status ||
          s.projectId !== prev.projectId ||
          s.jobId !== prev.jobId)
      ) {
        syncGuideToServer({
          status: s.status,
          projectId: s.projectId,
          jobId: s.jobId,
        });
      }
      prev = s;
    });
    return unsub;
  }, []);

  const isFetching = projectsQuery.isFetching;
  useEffect(() => {
    // Wait for fresh data: right after a project is created the cached list is
    // still empty, and acting on it would un-follow the new project.
    if (!projects || isFetching) return;
    // bindUser runs earlier in this effect cycle. Do not let the stale render
    // start an idle guide over the server's active/done onboarding state.
    const bound = useGuideStore.getState();
    if (
      !currentUser?.id ||
      bound.userId !== currentUser.id ||
      bound.status !== status
    )
      return;
    // A seeded Marketplace project starts from its server-bound state above.
    // The local zero-project path remains for ordinary signups.
    if (status === 'idle') {
      if (projects.length === 0 && canCreate) start();
      return;
    }
    if (status !== 'active') return;
    const followed = projectId && projects.some((p) => p.id === projectId);
    if (followed) return;
    // Created somewhere the dialog didn't report (or deleted): follow the
    // first project, or go back to "create one".
    const fallback = projects[0]?.id ?? null;
    if (fallback !== projectId) setProject(fallback);
  }, [
    projects,
    isFetching,
    status,
    projectId,
    canCreate,
    start,
    setProject,
    currentUser?.id,
  ]);

  const onProjectsList = location.pathname === '/projects';
  const search = new URLSearchParams(location.search);
  // Wait while post-checkout return handling (or the first-checkout billing tour) settles.
  const checkoutReturnPending =
    search.get('checkout') === 'success' ||
    search.get('first_checkout') === 'true';
  useGuideSpot(
    status === 'active' &&
      !projectId &&
      !onProjectsList &&
      !checkoutReturnPending && {
        id: 'nav-projects',
        target: '[data-tour="projects"]',
        step: 'project',
        placement: 'right',
        floatWhenMissing: true,
        title: 'Start with your first project',
        body: 'A project connects one source platform to HubSpot. Open Projects to create it. It takes about two minutes.',
      },
  );

  return <GuideLayer />;
}
