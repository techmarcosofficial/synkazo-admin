import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SidebarProvider } from '@/components/ui/sidebar';
import { useGuideStore } from '@/features/guide';

import SchedulerDraftFooter from './SchedulerDraftFooter';
import SchedulerGuide from './SchedulerGuide';

function currentSpot() {
  const { spots } = useGuideStore.getState();
  return spots[spots.length - 1];
}

describe('SchedulerGuide', () => {
  beforeEach(() => {
    useGuideStore.setState({
      status: 'active',
      projectId: 'proj-1',
      currentStep: 'schedule',
      collapsed: {},
      spots: [],
    });
  });

  afterEach(cleanup);

  it('walks composer steps from Job -> Record baseline -> Apply', () => {
    const { rerender } = render(
      <SchedulerGuide
        projectId="proj-1"
        priority
        queuedJobs={0}
        composerOpen
        composerGuide={{
          hasSelectedJob: false,
          baselineTouched: false,
          baselineValid: true,
        }}
        hasChanges
      />,
    );

    expect(currentSpot()).toMatchObject({
      id: 'schedule-queue-job',
      target: ['[data-guide="queue-job"]', '[data-guide="queue-composer"]'],
    });

    rerender(
      <SchedulerGuide
        projectId="proj-1"
        priority
        queuedJobs={0}
        composerOpen
        composerGuide={{
          hasSelectedJob: true,
          baselineTouched: false,
          baselineValid: true,
        }}
        hasChanges
      />,
    );

    expect(currentSpot()).toMatchObject({
      id: 'schedule-queue-baseline',
      target: [
        '[data-guide="queue-baseline"]',
        '[data-guide="queue-composer"]',
      ],
    });

    // Selecting "Custom date and time" before filling the date keeps focus on baseline.
    rerender(
      <SchedulerGuide
        projectId="proj-1"
        priority
        queuedJobs={0}
        composerOpen
        composerGuide={{
          hasSelectedJob: true,
          baselineTouched: true,
          baselineValid: false,
        }}
        hasChanges
      />,
    );

    expect(currentSpot()?.id).toBe(
      'schedule-queue-baseline',
    );

    rerender(
      <SchedulerGuide
        projectId="proj-1"
        priority
        queuedJobs={0}
        composerOpen
        composerGuide={{
          hasSelectedJob: true,
          baselineTouched: true,
          baselineValid: true,
        }}
        hasChanges
      />,
    );

    expect(currentSpot()).toMatchObject({
      id: 'schedule-queue-apply',
      target: [
        '[data-guide="scheduler-apply"]',
        '[data-guide="queue-composer"]',
      ],
    });
  });

  it('dismisses the Cycle start hint on schedule change and points to Save changes', () => {
    const { rerender } = render(
      <SchedulerGuide
        projectId="proj-1"
        priority
        queuedJobs={1}
        composerOpen={false}
        hasChanges
        scheduleEdited={false}
      />,
    );

    expect(currentSpot()).toMatchObject({
      id: 'schedule-queue-configure',
      target: '[data-guide="queue-schedule"]',
    });

    rerender(
      <SchedulerGuide
        projectId="proj-1"
        priority
        queuedJobs={1}
        composerOpen={false}
        hasChanges
        scheduleEdited
      />,
    );

    expect(currentSpot()).toMatchObject({
      id: 'schedule-queue-save',
      target: '[data-guide="scheduler-save"]',
    });
  });
});

describe('SchedulerDraftFooter', () => {
  afterEach(cleanup);

  it('tracks the collapsed sidebar wrapper state for left alignment', () => {
    const { container } = render(
      <SidebarProvider defaultOpen={false}>
        <SchedulerDraftFooter dirty saving={false} onSave={vi.fn()} />
      </SidebarProvider>,
    );

    const wrapper = container.querySelector('[data-slot="sidebar-wrapper"]');
    expect(wrapper).toHaveAttribute('data-state', 'collapsed');
    expect(wrapper?.className).toContain('group/sidebar-wrapper');

    const footer = container.querySelector('.fixed.bottom-0');
    expect(footer?.className).toContain(
      'md:group-data-[state=collapsed]/sidebar-wrapper:left-(--sidebar-width-icon)',
    );
  });
});
