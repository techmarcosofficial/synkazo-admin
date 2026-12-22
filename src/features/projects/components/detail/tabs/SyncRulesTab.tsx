import { useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import {
  ArrowLeftRight,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Database,
  Lock,
  Plus,
  Timer,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import { useProjectDetailContext } from '../context';
import SyncFlowCard from '../SyncFlowCard';
import SyncFlowMetrics, { syncFlowMetricCellClass } from '../SyncFlowMetrics';
import SyncFlowPanel from '../SyncFlowPanel';

import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import { usePlanUpgradePrompt } from '@/components/shared/PlanGate';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { CreateJobDialog } from '@/features/jobs/components/create';
import { useJobDetailQuery, type JobDetailData } from '@/features/jobs/hooks';
import { ActionTooltip } from '@/features/journey';
import { useSynkazoAuth } from '@/lib/synkazoAuth';
import type { JobExt } from '@/features/projects/hooks';
import {
  deriveSyncJobSummary,
  formatDurationMs,
  formatEntityLabel,
  hasAnySyncRun,
} from '@/features/projects/lib/syncJobSummary';
import { formatNum, formatSchedule } from '@/features/projects/utils';
import { cn } from '@/lib/utils';
import { useEntitlements } from '@/queries/useEntitlements';
import { usePriorityQueueQuery } from '@/queries/usePriorityQueue';
import type { PriorityQueueConfig, ProjectQueue } from '@/types';

function formatLastSync(value: string | null): string {
  if (!value) return 'Never';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unavailable';

  return formatDistanceToNow(date, { addSuffix: true }).replace('about ', '');
}

function formatSuccessRate(value: number | null): string {
  if (value == null) return '—';
  return `${value.toFixed(value % 1 === 0 ? 0 : 1)}%`;
}

export interface JobLifecycle {
  statusKey: string;
  scheduleText: string;
  actionLabel: string;
  actionVariant: 'default' | 'outline' | 'ghost';
  /** Setup step of a not-yet-activated flow: rendered in the brand orange to draw focus. */
  highlight?: boolean;
  targetUrl: string;
  isActionable: boolean;
}

export function formatProjectQueueSchedule(
  queue: ProjectQueue | null | undefined,
): string {
  if (!queue) return 'Priority Queue';
  if (queue.scheduleMode === 'interval') {
    const m = queue.intervalMinutes ?? 60;
    if (m >= 60 && m % 60 === 0) return `Every ${m / 60}h (Priority Queue)`;
    return `Every ${m} min (Priority Queue)`;
  }
  if (queue.scheduleMode === 'daily_time') {
    const t = (queue.scheduleTimes || ['02:00'])[0];
    return `Daily at ${t} (Priority Queue)`;
  }
  if (queue.scheduleMode === 'day_specific') {
    const t = (queue.scheduleTimes || ['02:00'])[0];
    const days = (queue.scheduleDays || [])
      .map((d: number) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d])
      .join(',');
    return `${days || 'Selected days'} at ${t} (Priority Queue)`;
  }
  if (queue.scheduleMode === 'one_time') {
    return 'One-time (Priority Queue)';
  }
  return 'Priority Queue';
}

export function resolveJobSchedule(
  job: JobExt,
  priorityQueue?: PriorityQueueConfig | null,
): string | null {
  // Precedence 1: When project priority queue is enabled and has this job enabled
  if (priorityQueue) {
    const isPriorityMode = priorityQueue.schedulerMode === 'priority';
    const queueJob = priorityQueue.queueJobs?.find(
      (q) => q.jobId === job.id && q.enabled,
    );
    if (isPriorityMode && queueJob) {
      return formatProjectQueueSchedule(priorityQueue.queue);
    }
  }

  // Precedence 2: When not in project scheduler, but job-level schedule is set
  if (job.syncDirection === 'two_way') {
    return 'Automatic sync';
  }
  const jobSchedule = formatSchedule(job);
  if (jobSchedule !== 'No schedule') {
    return jobSchedule;
  }

  return null;
}

export function getJobLifecycle(
  job: JobExt,
  detail?: JobDetailData | null,
  projectId?: string,
  priorityQueue?: PriorityQueueConfig | null,
): JobLifecycle {
  const mappings = detail?.jobFieldMappings ?? job.fieldMappings ?? [];
  const mappingCount = mappings.length;
  const isDraftOrUnmapped = job.status === 'draft' || mappingCount === 0;
  const resolvedSchedule = resolveJobSchedule(job, priorityQueue);

  if (isDraftOrUnmapped) {
    return {
      statusKey: 'needs_mapping',
      scheduleText: resolvedSchedule ?? 'Setup required',
      actionLabel: 'Configure Mapping',
      actionVariant: 'default',
      highlight: true,
      targetUrl: `/projects/${projectId}/jobs/${job.id}?tab=field-mapping`,
      isActionable: true,
    };
  }

  if (!job.lastSyncedAt && !job.isEnabled) {
    return {
      statusKey: 'ready_to_test',
      scheduleText: resolvedSchedule ?? 'Test pending',
      actionLabel: 'Test & Activate',
      actionVariant: 'default',
      highlight: true,
      targetUrl: `/projects/${projectId}/jobs/${job.id}`,
      isActionable: true,
    };
  }

  if (job.scheduleState === 'held') {
    return {
      statusKey: 'held',
      scheduleText: 'Held by Support',
      actionLabel: 'View Details',
      actionVariant: 'outline',
      targetUrl: `/projects/${projectId}/jobs/${job.id}`,
      isActionable: false,
    };
  }

  if (job.status === 'error') {
    return {
      statusKey: 'error',
      scheduleText: 'Error detected',
      actionLabel: 'Review Error',
      actionVariant: 'outline',
      targetUrl: `/projects/${projectId}/jobs/${job.id}`,
      isActionable: true,
    };
  }

  if (job.isRunning) {
    return {
      statusKey: 'running',
      scheduleText: resolvedSchedule ?? 'Setup required',
      actionLabel: 'View Details',
      actionVariant: 'outline',
      targetUrl: `/projects/${projectId}/jobs/${job.id}`,
      isActionable: false,
    };
  }

  if (!job.isEnabled) {
    return {
      statusKey: 'inactive',
      scheduleText: resolvedSchedule ? `${resolvedSchedule} (Paused)` : 'Paused',
      actionLabel: 'View Details',
      actionVariant: 'outline',
      targetUrl: `/projects/${projectId}/jobs/${job.id}`,
      isActionable: false,
    };
  }

  return {
    statusKey: job.status || 'active',
    scheduleText: resolvedSchedule ?? 'Setup required',
    actionLabel: 'View Details',
    actionVariant: 'outline',
    targetUrl: `/projects/${projectId}/jobs/${job.id}`,
    isActionable: false,
  };
}

function SyncJobCard({
  job,
  projectId,
  priorityQueue,
  defaultOpen = false,
}: {
  job: JobExt;
  projectId: string;
  priorityQueue?: PriorityQueueConfig | null;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const detailQuery = useJobDetailQuery(projectId, job.id, open);
  const runs = detailQuery.data?.runLogs ?? [];
  const summary = deriveSyncJobSummary(job, runs);
  const hasAnyRun = hasAnySyncRun(job, runs);
  const twoWay = job.syncDirection === 'two_way';
  const DirectionIcon = twoWay ? ArrowLeftRight : ArrowRight;
  const lifecycle = getJobLifecycle(
    job,
    detailQuery.data,
    projectId,
    priorityQueue,
  );
  const isNeedsMapping = lifecycle.statusKey === 'needs_mapping';
  const backTo = '/projects/' + projectId + '?tab=sync-rules';
  const linkState = { jobBackTo: backTo, jobBackLabel: 'Back to Sync Flows' };

  const metrics = [
    {
      label: 'Records synced',
      value: formatNum(job.recordsSynced),
      description: 'Total records synced',
      icon: Database,
    },
    {
      label: 'Avg duration',
      value: formatDurationMs(summary.averageDurationMs),
      description: 'Average time per recent run',
      icon: Timer,
    },
    {
      label: 'Last sync',
      value: formatLastSync(summary.lastSyncAt),
      description: 'Most recent run',
      icon: CalendarClock,
    },
    {
      label: 'Success rate',
      value: formatSuccessRate(summary.successRate),
      description: 'Successful recent runs',
      icon: CheckCircle2,
    },
  ];

  let guidanceMessage: React.ReactNode;
  if (isNeedsMapping) {
    guidanceMessage = (
      <>
        Choose which information moves between platforms so it arrives in the
        right place. Select{' '}
        <span className="text-foreground font-semibold">Configure Mapping</span>{' '}
        above to begin.
      </>
    );
  } else if (
    detailQuery.data?.pipelineRequired &&
    !detailQuery.data.pipelineConfigured
  ) {
    guidanceMessage =
      'Choose where this flow should place data in the destination. Open the flow to finish setup before syncing.';
  } else if (lifecycle.statusKey === 'ready_to_test') {
    guidanceMessage = (
      <>
        Everything is set for a first test. Select{' '}
        <span className="text-foreground font-semibold">
          Test &amp; Activate
        </span>{' '}
        above to check the result.
      </>
    );
  } else {
    guidanceMessage = 'Open this flow to finish setup and run a first test.';
  }

  const details = !hasAnyRun ? (
    <p className="text-muted-foreground text-xs leading-normal">
      {guidanceMessage}
    </p>
  ) : detailQuery.isLoading ? (
    <div className="grid grid-cols-2 md:grid-cols-4">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className={syncFlowMetricCellClass(index)}>
          <Skeleton className="size-10 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>
      ))}
    </div>
  ) : detailQuery.isError || !detailQuery.data ? (
    <p className="text-muted-foreground px-4 text-sm" role="status">
      Job setup details are temporarily unavailable.
    </p>
  ) : (
    <SyncFlowMetrics metrics={metrics} />
  );

  return (
    <SyncFlowCard
      name={job.name}
      twoWay={twoWay}
      scheduleText={lifecycle.scheduleText}
      status={lifecycle.statusKey}
      open={open}
      onOpenChange={setOpen}
      hasMetrics={hasAnyRun}
      titleLink={
        <span className="flex min-w-0 items-center gap-1.5">
          <Link
            to={lifecycle.targetUrl}
            state={linkState}
            className="hover:text-primary text-foreground block truncate text-sm font-semibold transition-colors hover:underline"
          >
            {job.name}
          </Link>
          {job.isEnabled && (
            <CheckCircle2
              className="text-success size-4 shrink-0"
              role="img"
              aria-label="Flow activated"
            >
              <title>Flow activated</title>
            </CheckCircle2>
          )}
        </span>
      }
      subtitle={
        <>
          <span className="truncate">
            {formatEntityLabel(job.sourceObject)}
          </span>
          <DirectionIcon className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{formatEntityLabel(job.destObject)}</span>
        </>
      }
      action={
        <Button
          asChild
          variant={lifecycle.actionVariant}
          size="sm"
          data-flow-next-action={lifecycle.isActionable ? 'true' : undefined}
          data-guide={`job-action-${job.id}`}
          data-attention={lifecycle.highlight ? 'true' : undefined}
          className={cn(
            lifecycle.actionVariant === 'default' && 'font-medium shadow-xs',
            lifecycle.highlight &&
              'bg-primary text-primary-foreground hover:bg-primary/90',
            lifecycle.actionVariant === 'outline' &&
              lifecycle.isActionable &&
              'border-primary/30 text-primary hover:bg-primary/5 font-medium',
            lifecycle.actionVariant === 'outline' &&
              !lifecycle.isActionable &&
              'border-border/80 text-foreground hover:bg-muted/50 font-medium',
          )}
        >
          <Link to={lifecycle.targetUrl} state={linkState}>
            {lifecycle.actionLabel}
            <ArrowRight data-icon="inline-end" />
          </Link>
        </Button>
      }
      details={details}
    />
  );
}

export default function SyncRulesTab() {
  const navigate = useNavigate();
  const { project, jobs, showCreateJob, setShowCreateJob, refetch } =
    useProjectDetailContext();
  const priorityQueueQuery = usePriorityQueueQuery(project.id);
  const { hasPermission } = useSynkazoAuth();
  const canViewJobs = hasPermission('job.view');
  const canCreateJob = hasPermission('job.create');
  const { canAddJob } = useEntitlements();
  const { prompt, dialog: upgradeDialog } = usePlanUpgradePrompt();

  const isBlockedByPermission = !canCreateJob;
  const isBlockedByPlan = canCreateJob && !canAddJob;

  const tooltipExplanation = isBlockedByPermission
    ? "You don't have permission to create sync flows. Contact your administrator."
    : isBlockedByPlan
      ? "You've reached your plan's sync flow limit. Upgrade to add more."
      : undefined;

  const startCreateJob = () => {
    if (isBlockedByPermission) return;
    if (isBlockedByPlan) {
      prompt(
        "You've reached the number of sync jobs your plan allows. Upgrade to add more.",
      );
      return;
    }
    setShowCreateJob(true);
  };

  const hasIncompleteJobs = jobs.some(
    (job) =>
      job.status === 'draft' ||
      !job.fieldMappings ||
      job.fieldMappings.length === 0,
  );

  return (
    <div className="space-y-6">
      {upgradeDialog}
      {showCreateJob && canCreateJob && canAddJob && (
        <CreateJobDialog
          projectId={project.id}
          open={showCreateJob}
          onClose={() => setShowCreateJob(false)}
          onCreated={() => {
            setShowCreateJob(false);
            refetch();
            navigate(`/projects/${project.id}?tab=sync-rules`);
          }}
        />
      )}

      <SyncFlowPanel
        asCard={false}
        hasFlows={jobs.length > 0}
        action={
          <ActionTooltip
            tooltip={tooltipExplanation}
            disabled={isBlockedByPermission || isBlockedByPlan}
          >
            <Button
              variant={hasIncompleteJobs ? 'outline' : 'default'}
              className="shrink-0 self-start sm:self-auto"
              disabled={isBlockedByPermission}
              onClick={startCreateJob}
              data-flow-next-action={jobs.length === 0 ? 'true' : undefined}
              data-guide="create-sync-job"
            >
              {canCreateJob && canAddJob ? <Plus /> : <Lock />}
              Create Sync Flow
            </Button>
          </ActionTooltip>
        }
      >
        {!canViewJobs ? (
          <ErrorState
            error={{ response: { status: 403 } }}
            description="You don't have permission to view sync flows. Contact your account admin."
          />
        ) : jobs.length === 0 ? (
          <EmptyState
            icon={ArrowLeftRight}
            title="No sync flows configured yet"
            description="Create your first sync flow to automatically sync data between your connected platforms."
            // action={{
            //   label: 'Create Sync Flow',
            //   onClick: startCreateJob,
            //   disabled: isBlockedByPermission,
            //   tooltip: tooltipExplanation,
            //   timeEstimate: 'Takes ~2 mins',
            //   icon: Plus,
            //   dataFlowNextAction: true,
            // }}
          />
        ) : (
          jobs.map((job) => {
            const isNeedsMapping =
              job.status === 'draft' ||
              !job.fieldMappings ||
              job.fieldMappings.length === 0;
            const shouldDefaultOpen = jobs.length === 1 || isNeedsMapping;
            return (
              <SyncJobCard
                key={job.id}
                job={job}
                projectId={project.id}
                priorityQueue={priorityQueueQuery.data}
                defaultOpen={shouldDefaultOpen}
              />
            );
          })
        )}
      </SyncFlowPanel>
    </div>
  );
}
