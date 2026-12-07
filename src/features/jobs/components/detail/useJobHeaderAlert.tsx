import { AlertTriangle, Bookmark, Check, SkipForward } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { useJobDetailContext } from './context';

import { projectsApi } from '@/api/projects';
import type { AlertVariant } from '@/components/shared/PageContextAlert';
import { Button } from '@/components/ui/button';
import { pickHighestPriority } from '@/lib/alertPriority';
import type { ProjectStatus } from '@/types';

interface JobHeaderAlertCandidate {
  key: string;
  variant: AlertVariant;
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  icon?: typeof AlertTriangle;
}

export interface ResolvedJobHeaderAlert extends JobHeaderAlertCandidate {
  id: string;
}

/** Computes the job header's candidate state alerts and resolves the single highest-priority one to show. */
export function useJobHeaderAlert(): ResolvedJobHeaderAlert | undefined {
  const {
    jobId,
    job,
    project,
    runLogs,
    jobFieldMappings,
    hasConnection,
    isSyncing,
    toggling,
    handleToggle,
    handleTabChange,
    refetch,
    activeTab,
  } = useJobDetailContext();

  const [activatingProject, setActivatingProject] = useState(false);

  const isActive = !!job.isEnabled;
  const hasMatchField = jobFieldMappings.some((m) => m.matchDestKey);
  const isProjectActive = project?.status === 'active';
  const canActivate =
    jobFieldMappings.length > 0 &&
    hasMatchField &&
    hasConnection &&
    isProjectActive;
  const onboardingComplete =
    Boolean(job.lastSyncedAt) ||
    runLogs.some(
      (run) => run.status === 'success' || run.status === 'completed',
    );

  const candidates: JobHeaderAlertCandidate[] = [];

  // The old copy sent users to project settings to "change its status" — there is no such
  // field there (see item 23). Activating right from here is both the fix for that dead end
  // and what the user actually wants (item 5/16b): one click instead of a navigation detour.
  const handleActivateProject = async () => {
    if (!project) return;
    setActivatingProject(true);
    try {
      await projectsApi.updateProject(project.id, {
        status: 'active' as ProjectStatus,
      });
      toast.success('Project activated!');
      refetch();
    } catch {
      toast.error('Could not activate project — check connections first.');
    } finally {
      setActivatingProject(false);
    }
  };

  if (!isProjectActive && activeTab !== 'field-mapping') {
    candidates.push({
      key: 'project-inactive',
      variant: 'warning',
      icon: AlertTriangle,
      title: 'Project must be Active to sync',
      description: `This project is currently ${project?.status ?? 'inactive'}. Activate it to enable synchronization.`,
      actions: (
        <Button
          size="xs"
          onClick={handleActivateProject}
          disabled={activatingProject}
        >
          {activatingProject ? 'Activating…' : 'Activate Project'}
        </Button>
      ),
    });
  }

  if (isProjectActive && !canActivate && onboardingComplete) {
    candidates.push({
      key: 'setup-incomplete',
      variant: 'warning',
      icon: AlertTriangle,
      title: 'Setup incomplete — all buttons disabled until resolved',
      description: (
        <ul className="list-disc space-y-0.5 pl-4">
          {!hasConnection && (
            <li>
              Connect source and destination platforms in the project settings
            </li>
          )}
          {jobFieldMappings.length === 0 && (
            <li>
              Add at least one field mapping in the{' '}
              <button
                onClick={() => handleTabChange('field-mapping')}
                className="hover:text-foreground underline transition-colors"
              >
                Field Mapping
              </button>{' '}
              tab
            </li>
          )}
          {jobFieldMappings.length > 0 && !hasMatchField && (
            <li>
              Mark at least one field as an{' '}
              <button
                onClick={() => handleTabChange('field-mapping')}
                className="hover:text-foreground underline transition-colors"
              >
                Identifier
              </button>{' '}
              — required to match existing records
            </li>
          )}
        </ul>
      ),
    });
  }

  if (canActivate && !isActive) {
    candidates.push({
      key: 'ready-to-activate',
      variant: 'warning',
      icon: AlertTriangle,
      title: 'Job is Inactive — activate it to move data',
      description:
        'This job is fully configured but Inactive, so manual runs, schedules and priority queue cycles are all frozen. Activate it here, or from the Status dropdown in the header.',
      actions: (
        <Button size="xs" onClick={handleToggle} disabled={toggling}>
          {toggling ? 'Activating…' : 'Activate Job'}
        </Button>
      ),
    });
  }

  if (job.checkpointPage != null) {
    candidates.push({
      key: 'checkpoint-resume',
      variant: 'info',
      icon: Bookmark,
      title: `Paused at batch ${job.checkpointPage + 1} — the next run resumes here`,
      description:
        'Run continues from this batch. Sync All restarts the pass from scratch.',
    });
  }

  // A previous Sync All (full resync) was interrupted — paused, budget-capped, or the
  // process restarted — mid-pass. Clicking Sync All again resumes from this page instead
  // of restarting at page 1 (see useJobRunState.handleSyncAll).
  if (job.syncAllPage != null) {
    candidates.push({
      key: 'sync-all-resume',
      variant: 'info',
      icon: Bookmark,
      title: `Sync All paused at page ${job.syncAllPage}`,
      description: `The next Sync All continues from page ${job.syncAllPage} instead of restarting at page 1.`,
    });
  }

  if (
    isActive &&
    !job.lastSyncedAt &&
    runLogs.length === 0 &&
    job.checkpointPage == null &&
    !isSyncing
  ) {
    candidates.push({
      key: 'first-run',
      variant: 'info',
      icon: SkipForward,
      title: 'First run — no historical data loaded yet',
      description:
        'Run Now only syncs records changed from this moment on, so it returns 0 the first time. Use Full Resync to load existing historical records.',
    });
  }

  const resolved = pickHighestPriority(candidates);
  return resolved
    ? { ...resolved, id: `job-detail:${jobId}:${resolved.key}` }
    : undefined;
}
