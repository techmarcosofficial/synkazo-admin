import { useGuideSpot, useGuideStore, useIsGuideStep, type GuideSpot } from '@/features/guide';

import type { QueueComposerGuideState } from './QueueJobInlineEditor';

const DEFAULT_COMPOSER_GUIDE: QueueComposerGuideState = {
  hasSelectedJob: false,
  baselineTouched: false,
  baselineValid: true,
};

/**
 * First-run guide on the project scheduler (the last setup step). It first
 * shows both ways to schedule side by side, then walks whichever one the
 * user picks through to Save. Renders nothing.
 */
export default function SchedulerGuide({
  projectId,
  priority,
  queuedJobs,
  composerOpen,
  composerGuide = DEFAULT_COMPOSER_GUIDE,
  hasChanges,
  scheduleEdited = false,
}: {
  projectId: string;
  /** Priority scheduler switched on (saved or drafted). */
  priority: boolean;
  /** Jobs in the queue, saved or staged. */
  queuedJobs: number;
  composerOpen: boolean;
  composerGuide?: QueueComposerGuideState;
  hasChanges: boolean;
  /** True once the user edits Cycle start settings and the schedule is valid. */
  scheduleEdited?: boolean;
}) {
  const guiding = useIsGuideStep(projectId, 'schedule');
  const scheduleCollapsed = useGuideStore(
    (s) => s.collapsed['schedule-queue-configure'] === true,
  );
  const baselineCollapsed = useGuideStore(
    (s) => s.collapsed['schedule-queue-baseline'] === true,
  );
  const scheduleConfigured = scheduleEdited || scheduleCollapsed;
  const baselineReady =
    (composerGuide.baselineTouched || baselineCollapsed) &&
    composerGuide.baselineValid;

  let spot: GuideSpot | null = null;
  if (guiding) {
    if (!priority && !hasChanges) {
      spot = {
        id: 'schedule-choose',
        target: '[data-guide="priority-toggle"]',
        targetMode: 'control',
        extras: [
          { target: '[data-guide="priority-card-header"]', mode: 'area' },
          { target: '[data-guide="scheduler-configure"]', mode: 'control', all: true },
        ],
        placement: 'bottom',
        title: 'Two ways to schedule',
        body: 'Priority scheduler: switch on to run several jobs in a set order on one shared timer, best for bulk. Configure: give a single job its own schedule.',
      };
    } else if (!priority) {
      spot = {
        id: 'schedule-save-individual',
        target: '[data-guide="scheduler-save"]',
        placement: 'top',
        title: 'Save your schedule',
        body: 'Your job’s schedule is ready. Save to turn it on.',
      };
    } else if (queuedJobs === 0) {
      spot = composerOpen
        ? !composerGuide.hasSelectedJob
          ? {
              id: 'schedule-queue-job',
              target: ['[data-guide="queue-job"]', '[data-guide="queue-composer"]'],
              placement: 'bottom',
              title: 'Pick your sync job',
              body: 'Choose the job to add to the priority queue. Jobs in the queue run top to bottom each cycle.',
            }
          : !baselineReady
            ? {
                id: 'schedule-queue-baseline',
                target: [
                  '[data-guide="queue-baseline"]',
                  '[data-guide="queue-composer"]',
                ],
                placement: 'bottom',
                title: 'Set your record baseline',
                body: 'Choose where syncing starts for this job, or keep the default last synced time.',
              }
            : {
                id: 'schedule-queue-apply',
                target: [
                  '[data-guide="scheduler-apply"]',
                  '[data-guide="queue-composer"]',
                ],
                placement: 'bottom',
                title: 'Apply your queue job',
                body: 'Click Apply to add this job to the priority queue.',
              }
        : {
            id: 'schedule-queue-add',
            target: '[data-guide="scheduler-add-job"]',
            placement: 'bottom',
            title: 'Add your sync job to the queue',
            body: 'The priority scheduler runs queued jobs in order on one shared schedule.',
          };
    } else if (hasChanges && !scheduleConfigured) {
      spot = {
        id: 'schedule-queue-configure',
        target: '[data-guide="queue-schedule"]',
        placement: 'bottom',
        title: 'Set your schedule type & timing',
        body: 'Choose how often your priority queue runs (e.g. Once per day or Repeat interval) and set your preferred start time.',
      };
    } else if (hasChanges) {
      spot = {
        id: 'schedule-queue-save',
        target: '[data-guide="scheduler-save"]',
        placement: 'top',
        title: 'Save to start your schedule',
        body: 'Click Save changes to activate your priority schedule and complete your setup.',
      };
    }
  }
  useGuideSpot(spot && { ...spot, step: 'schedule' });
  return null;
}
