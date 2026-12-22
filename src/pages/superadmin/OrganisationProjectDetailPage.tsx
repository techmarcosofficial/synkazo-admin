import { useQuery } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Database,
  FolderOpen,
  Plus,
  Timer,
} from 'lucide-react';
import { useState, lazy, Suspense, type ReactNode } from 'react';
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { toast } from 'sonner';

import LifecycleConfirmDialog from './lifecycle/LifecycleConfirmDialog';
import OrganisationCreateJobDialog from './OrganisationCreateJobDialog';
import OrganisationProjectSettings from './OrganisationProjectSettings';
import OrganisationProjectConnections from './projects/OrganisationProjectConnections';

import {
  superAdminPriorityQueueApi,
  type SuperAdminPriorityQueueConfig,
} from '@/api/superAdminPriorityQueue';
import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import SkeletonList from '@/components/shared/skeletons/SkeletonList';
import { TenantAdminVisualContext } from '@/components/shared/TenantAdminVisualContext';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { BadgeAppearanceProvider } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs } from '@/components/ui/tabs';
import SyncFlowCard from '@/features/projects/components/detail/SyncFlowCard';
import SyncFlowMetrics, {
  syncFlowMetricCellClass,
} from '@/features/projects/components/detail/SyncFlowMetrics';
import SyncFlowPanel from '@/features/projects/components/detail/SyncFlowPanel';
import { resolveJobSchedule } from '@/features/projects/components/detail/tabs/SyncRulesTab';
import type { JobExt } from '@/features/projects/hooks';
import {
  deriveSyncJobSummary,
  formatDurationMs,
  formatEntityLabel,
  hasAnySyncRun,
} from '@/features/projects/lib/syncJobSummary';
import { formatNum } from '@/features/projects/utils';
import { cn } from '@/lib/utils';
import {
  useHoldSuperAdminProjectMutation,
  useResumeSuperAdminProjectMutation,
  useSuperAdminJobQuery,
  useSuperAdminJobRunsQuery,
  useSuperAdminJobsQuery,
  useSuperAdminOrganisationQuery,
  useSuperAdminProjectConnectionsQuery,
  useSuperAdminProjectQuery,
} from '@/queries/useSuperAdmin';
import type { PriorityQueueConfig, SuperAdminJobListItem } from '@/types';

const OrganisationProjectScheduler = lazy(
  () => import('./OrganisationProjectScheduler'),
);

type ProjectTab = 'sync-rules' | 'scheduler' | 'settings' | 'connections';

function errorMessage(error: unknown): string {
  const response = error as { response?: { data?: { message?: string } } };
  return response.response?.data?.message ?? 'The request failed. Try again.';
}

function formatLastSync(value: string | null): string {
  if (!value) return 'Never';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Unavailable'
    : formatDistanceToNow(date, { addSuffix: true }).replace('about ', '');
}

function formatSuccessRate(value: number | null): string {
  if (value == null) return '—';
  return `${value.toFixed(value % 1 === 0 ? 0 : 1)}%`;
}

function PlatformSyncFlow({
  organisationId,
  projectId,
  job,
  detailPath,
  backTo,
  priorityQueue,
  defaultOpen = false,
}: {
  organisationId: string;
  projectId: string;
  job: SuperAdminJobListItem;
  detailPath: string;
  backTo: string;
  priorityQueue?: SuperAdminPriorityQueueConfig | null;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const detailQuery = useSuperAdminJobQuery(
    organisationId,
    projectId,
    open ? job.id : undefined,
  );
  const runsQuery = useSuperAdminJobRunsQuery(
    organisationId,
    projectId,
    open ? job.id : '',
    1,
  );
  const runs = runsQuery.data?.data ?? [];
  const summary = deriveSyncJobSummary(
    job,
    runs.map((run) => ({
      ...run,
      durationMs: run.durationMs ?? undefined,
    })),
  );
  const hasAnyRun = hasAnySyncRun(job, runs);
  const isHeld = job.scheduleState?.toLowerCase() === 'held';
  const twoWay = job.syncDirection === 'two_way';
  const DirectionIcon = twoWay ? ArrowLeftRight : ArrowRight;
  const resolvedSchedule = resolveJobSchedule(
    job as unknown as JobExt,
    priorityQueue as unknown as PriorityQueueConfig | null | undefined,
  );
  const isDraftOrUnmapped =
    job.status === 'draft' ||
    (detailQuery.data != null &&
      (detailQuery.data.fieldMappings?.length ?? 0) === 0);

  let statusKey: string;
  let scheduleText: string;
  let actionLabel: string;
  let actionVariant: 'default' | 'outline' = 'outline';
  let highlight = false;
  let targetUrl = detailPath;
  let isActionable = false;

  if (isDraftOrUnmapped) {
    statusKey = 'needs_mapping';
    scheduleText = resolvedSchedule ?? 'Setup required';
    actionLabel = 'Configure Mapping';
    actionVariant = 'default';
    highlight = true;
    targetUrl = `${detailPath}?tab=field-mapping`;
    isActionable = true;
  } else if (!job.lastSyncedAt && !job.isEnabled) {
    statusKey = 'ready_to_test';
    scheduleText = resolvedSchedule ?? 'Test pending';
    actionLabel = 'Test & Activate';
    actionVariant = 'default';
    highlight = true;
    isActionable = true;
  } else if (isHeld) {
    statusKey = 'held';
    scheduleText = 'Held by Admin';
    actionLabel = 'View Details';
  } else if (job.status === 'error') {
    statusKey = 'error';
    scheduleText = 'Error detected';
    actionLabel = 'Review Error';
    isActionable = true;
  } else if (job.isRunning) {
    statusKey = 'running';
    scheduleText = resolvedSchedule ?? 'Setup required';
    actionLabel = 'View Details';
  } else if (!job.isEnabled) {
    statusKey = 'inactive';
    scheduleText = resolvedSchedule ? `${resolvedSchedule} (Paused)` : 'Paused';
    actionLabel = 'View Details';
  } else {
    statusKey = job.status || 'active';
    scheduleText = resolvedSchedule ?? 'Setup required';
    actionLabel = 'View Details';
  }

  const linkState = {
    jobBackTo: backTo,
    jobBackLabel: 'Back to Sync Flows',
  };

  let guidanceMessage: ReactNode;
  if (statusKey === 'needs_mapping') {
    guidanceMessage = (
      <>
        Choose which information moves between platforms so it arrives in the
        right place. Select{' '}
        <span className="text-foreground font-semibold">Configure Mapping</span>{' '}
        above to begin.
      </>
    );
  } else if (statusKey === 'ready_to_test') {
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

  const details = !hasAnyRun ? (
    <p className="text-muted-foreground text-xs leading-normal">
      {guidanceMessage}
    </p>
  ) : runsQuery.isLoading ? (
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
  ) : runsQuery.isError ? (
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
      scheduleText={scheduleText}
      status={statusKey}
      open={open}
      onOpenChange={setOpen}
      hasMetrics={hasAnyRun}
      heldByAdmin={isHeld}
      titleLink={
        <span className="flex min-w-0 items-center gap-1.5">
          <Link
            to={targetUrl}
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
          variant={actionVariant}
          size="sm"
          className={cn(
            actionVariant === 'default' && 'font-medium shadow-xs',
            highlight &&
              'bg-primary text-primary-foreground hover:bg-primary/90',
            actionVariant === 'outline' &&
              isActionable &&
              'border-primary/30 text-primary hover:bg-primary/5 font-medium',
            actionVariant === 'outline' &&
              !isActionable &&
              'border-border/80 text-foreground hover:bg-muted/50 font-medium',
          )}
        >
          <Link to={targetUrl} state={linkState}>
            {actionLabel}
            <ArrowRight data-icon="inline-end" />
          </Link>
        </Button>
      }
      details={details}
    />
  );
}

export default function OrganisationProjectDetailPage() {
  const navigate = useNavigate();
  const { organisationId, projectId } = useParams<{
    organisationId: string;
    projectId: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const [holdKind, setHoldKind] = useState<'hold' | 'resume' | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const orgId = organisationId ?? '';
  const id = projectId ?? '';
  const projectPath = `/super-admin/organisations/${orgId}/projects/${id}`;
  const requestedTab = searchParams.get('tab');
  const tab: ProjectTab =
    requestedTab === 'scheduler'
      ? 'scheduler'
      : requestedTab === 'settings'
        ? 'settings'
        : requestedTab === 'connections'
          ? 'connections'
          : 'sync-rules';

  const orgQuery = useSuperAdminOrganisationQuery(organisationId);
  const projectQuery = useSuperAdminProjectQuery(orgId, projectId);
  const jobsQuery = useSuperAdminJobsQuery(orgId, id);
  const connectionsQuery = useSuperAdminProjectConnectionsQuery(orgId, id);
  const priorityQueueQuery = useQuery({
    queryKey: ['superAdmin', orgId, 'projects', id, 'priority-queue'],
    queryFn: () => superAdminPriorityQueueApi.getConfig(orgId, id),
    enabled: !!orgId && !!id,
  });
  const hold = useHoldSuperAdminProjectMutation(orgId, id);
  const resume = useResumeSuperAdminProjectMutation(orgId, id);

  if (!organisationId || !projectId) {
    return (
      <EmptyState
        icon={FolderOpen}
        title="Missing project address"
        description="Open this project from a selected organisation."
      />
    );
  }
  if (projectQuery.isLoading) return <SkeletonList count={5} />;
  if (projectQuery.isError || !projectQuery.data) {
    return (
      <ErrorState
        title="Could not load project"
        description={errorMessage(projectQuery.error)}
        onRetry={() => projectQuery.refetch()}
      />
    );
  }

  const project = projectQuery.data;
  const organisationName = orgQuery.data?.name ?? 'Selected organisation';
  const jobs = jobsQuery.data ?? [];
  const hasIncompleteJobs = jobs.some((job) => job.status === 'draft');
  const heldCount = jobs.filter(
    (j) => j.scheduleState?.toLowerCase() === 'held',
  ).length;

  const submitHold = async ({ reason }: { reason: string }) => {
    if (!holdKind) return;
    try {
      if (holdKind === 'hold') {
        const result = await hold.mutateAsync(reason);
        toast.success(`${result.heldJobs} active jobs held.`);
      } else {
        const result = await resume.mutateAsync(reason);
        toast.success(`${result.resumedJobs} held jobs resumed.`);
      }
      setHoldKind(null);
    } catch {
      // The dialog renders the server error and stays open for correction.
    }
  };

  const openHoldDialog = (kind: 'hold' | 'resume') => {
    hold.reset();
    resume.reset();
    setHoldKind(kind);
  };

  return (
    <TenantAdminVisualContext.Provider value={true}>
      <BadgeAppearanceProvider value="default">
        <Tabs
          value={tab}
          onValueChange={(value) => {
            setSearchParams((previous) => {
              const next = new URLSearchParams(previous);
              next.set('tab', value);
              return next;
            });
          }}
          className="gap-0"
        >
          <div className="space-y-4">
            {/* Prominent Project-Level Alert Banner when any flows are on Hold */}
            {heldCount > 0 && (
              <Alert className="border-warning/40 bg-warning/10 text-foreground">
                <AlertTriangle
                  className="text-warning size-4 shrink-0"
                  aria-hidden="true"
                />
                <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <AlertTitle className="text-warning-foreground text-sm font-bold tracking-tight">
                      Sync Scheduler Held
                    </AlertTitle>
                    <AlertDescription className="text-muted-foreground mt-0.5 text-xs">
                      {heldCount} {heldCount === 1 ? 'flow' : 'flows'} in this
                      project {heldCount === 1 ? 'is' : 'are'} currently held by
                      a platform operator. Scheduled sync runs are suspended.
                    </AlertDescription>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-warning/40 text-warning-foreground hover:bg-warning/15 h-8 shrink-0 self-start text-xs sm:self-auto"
                    onClick={() => openHoldDialog('resume')}
                    disabled={hold.isPending || resume.isPending}
                  >
                    Resume held flows
                  </Button>
                </div>
              </Alert>
            )}

            {tab === 'sync-rules' ? (
              <div className="space-y-6">
                <SyncFlowPanel
                  asCard={false}
                  hasFlows={jobs.length > 0}
                  action={
                    <Button
                      variant={hasIncompleteJobs ? 'outline' : 'default'}
                      className="shrink-0 self-start sm:self-auto"
                      onClick={() => setCreateOpen(true)}
                    >
                      <Plus />
                      Create Sync Flow
                    </Button>
                  }
                >
                  {jobsQuery.isLoading ? (
                    <SkeletonList count={3} />
                  ) : jobsQuery.isError ? (
                    <ErrorState
                      title="Could not load sync flows"
                      description={errorMessage(jobsQuery.error)}
                      onRetry={() => jobsQuery.refetch()}
                    />
                  ) : !jobs.length ? (
                    <EmptyState
                      icon={ArrowLeftRight}
                      title="No sync flows configured yet"
                      description="This project has no sync flows to inspect."
                    />
                  ) : (
                    jobs.map((job) => (
                      <PlatformSyncFlow
                        key={job.id}
                        organisationId={orgId}
                        projectId={id}
                        job={job}
                        detailPath={`${projectPath}/jobs/${job.id}`}
                        backTo={`${projectPath}?tab=sync-rules`}
                        priorityQueue={priorityQueueQuery.data}
                        defaultOpen={
                          jobs.length === 1 || job.status === 'draft'
                        }
                      />
                    ))
                  )}
                </SyncFlowPanel>
              </div>
            ) : tab === 'scheduler' ? (
              <Suspense fallback={<SkeletonList count={4} />}>
                <OrganisationProjectScheduler
                  key={`${orgId}:${id}`}
                  organisationId={orgId}
                  projectId={id}
                  organisationName={organisationName}
                  sourcePlatformId={project.sourcePlatformId}
                />
              </Suspense>
            ) : tab === 'connections' ? (
              <OrganisationProjectConnections
                organisationId={orgId}
                organisationName={organisationName}
                project={project}
                jobs={jobs}
                onContinue={() => setCreateOpen(true)}
              />
            ) : (
              <OrganisationProjectSettings
                organisationId={orgId}
                organisationName={organisationName}
                project={project}
                jobs={jobs}
                onHold={() => openHoldDialog('hold')}
                onResume={() => openHoldDialog('resume')}
                operationPending={hold.isPending || resume.isPending}
              />
            )}
          </div>
          {createOpen && (
            <OrganisationCreateJobDialog
              organisationId={orgId}
              project={project}
              connections={connectionsQuery.data ?? []}
              jobs={jobsQuery.data ?? []}
              onClose={() => setCreateOpen(false)}
              onCreated={(jobId) => {
                setCreateOpen(false);
                navigate(`${projectPath}/jobs/${jobId}`, {
                  state: {
                    jobBackTo: `${projectPath}?tab=sync-rules`,
                    jobBackLabel: 'Back to Sync Flows',
                  },
                });
              }}
            />
          )}

          <LifecycleConfirmDialog
            open={holdKind !== null}
            onOpenChange={(open) => {
              if (!open) setHoldKind(null);
            }}
            title={
              holdKind === 'hold'
                ? 'Hold active project jobs'
                : 'Resume held project jobs'
            }
            description={`${organisationName} · ${project.name}`}
            bodyWarning={
              holdKind === 'hold'
                ? 'Future scheduled runs for active jobs on this project will stop. Runs already queued or running are not cancelled.'
                : 'Only jobs held by a platform operator will resume. Customer-paused jobs remain paused.'
            }
            actionLabel={holdKind === 'hold' ? 'Hold jobs' : 'Resume jobs'}
            tone="warning"
            organisationName={organisationName}
            requiresNameConfirm={false}
            minReasonLength={10}
            isSubmitting={hold.isPending || resume.isPending}
            errorMessage={
              hold.isError
                ? errorMessage(hold.error)
                : resume.isError
                  ? errorMessage(resume.error)
                  : null
            }
            onSubmit={submitHold}
          />
        </Tabs>
      </BadgeAppearanceProvider>
    </TenantAdminVisualContext.Provider>
  );
}
