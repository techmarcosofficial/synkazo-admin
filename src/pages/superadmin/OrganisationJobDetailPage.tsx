import { formatDistanceToNow } from 'date-fns';
import { useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  Database,
  History,
  Play,
  RotateCcw,
  Settings2,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { toast } from 'sonner';

import OrganisationJobMappingPanel from './OrganisationJobMappingPanel';
import OrganisationJobPipelinePanel from './OrganisationJobPipelinePanel';
import OrganisationJobRunSyncPanel from './projects/OrganisationJobRunSyncPanel';
import OrganisationJobSyncHistorySection from './projects/OrganisationJobSyncHistorySection';

import { jobsApi } from '@/api/jobs';
import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import HeadingPair from '@/components/shared/HeadingPair';
import SkeletonList from '@/components/shared/skeletons/SkeletonList';
import { TenantAdminVisualContext } from '@/components/shared/TenantAdminVisualContext';
import SyncRunProgress from '@/components/sync/SyncRunProgress';
import { BadgeAppearanceProvider } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import {
  JobDetailProvider,
  type JobDetailContextValue,
} from '@/features/jobs/components/detail/context';
import JobSummaryMetric from '@/features/jobs/components/detail/JobSummaryMetric';
import {
  DataformaCustomerCursorCard,
  JobDangerZoneCard,
  JobGeneralCard,
  JobRetryCard,
  JobScheduleSettings,
  JobScheduleSettingsHeader,
  JobSkipUpdateCard,
  JobSyncDirectionCard,
} from '@/features/jobs/components/detail/settings';
import JobScheduleModal from '@/features/jobs/components/schedule/JobScheduleModal';
import type {
  ConsolidatedMapping,
  ExtJob,
  ExtSyncRun,
  ScheduleTogglePayload,
} from '@/features/jobs/hooks';
import type { JobDetailTabId } from '@/features/jobs/lib/jobDetailTabs';
import {
  capitalizeFirst,
  formatScheduledAt,
  getNextRunCardState,
  hasScheduleDefinition,
} from '@/features/jobs/lib/jobScheduleSettings';
import { KNOWN_PIPELINE_OBJECTS } from '@/features/jobs/types';
import { formatSchedule } from '@/features/jobs/utils';
import SetupJourneyCard, {
  type SetupJourneyStep,
} from '@/features/onboarding/components/SetupJourneyCard';
import { deriveSyncJobSummary } from '@/features/projects/lib/syncJobSummary';
import { BROWSER_TIMEZONE } from '@/lib/timezones';
import { cn } from '@/lib/utils';
import { usePriorityQueueQuery } from '@/queries/usePriorityQueue';
import {
  useRunSuperAdminJobMutation,
  useSetSuperAdminJobEnabledMutation,
  useSuperAdminJobQuery,
  useSuperAdminJobRunsQuery,
  useSuperAdminProjectConnectionsQuery,
  useSuperAdminProjectQuery,
  useSuperAdminRunStatusQuery,
  useUpdateSuperAdminJobMutation,
} from '@/queries/useSuperAdmin';
import type {
  PriorityQueueConfig,
  Project,
  SuperAdminJobDetail,
  SuperAdminJobRunListItem,
  SuperAdminProjectDetail,
  SyncRun,
} from '@/types';

type JobTab =
  | 'overview'
  | 'field-mapping'
  | 'pipeline'
  | 'run-sync'
  | 'settings';
type JobSettingsSectionId =
  | 'general'
  | 'schedule'
  | 'advanced'
  | 'sync-history';

interface JobSettingsSectionDef {
  id: JobSettingsSectionId;
  label: string;
  description: string;
  icon: LucideIcon;
  group: 'settings' | 'activity';
  ownHeading?: boolean;
}

const JOB_SETTINGS_SECTIONS: JobSettingsSectionDef[] = [
  {
    id: 'general',
    label: 'General',
    description: 'Job identity, objects, sync direction, and danger zone.',
    icon: Settings2,
    group: 'settings',
  },
  {
    id: 'schedule',
    label: 'Scheduler',
    description:
      'Automated sync schedule and interval settings for this sync flow.',
    icon: CalendarClock,
    group: 'settings',
    ownHeading: true,
  },
  {
    id: 'advanced',
    label: 'Advanced',
    description: 'Retry behavior, matched records, and saved progress.',
    icon: RotateCcw,
    group: 'settings',
  },
  {
    id: 'sync-history',
    label: 'Sync History',
    description: 'Review each sync run and expand it for page and record details.',
    icon: History,
    group: 'activity',
    ownHeading: true,
  },
];

function formatCheckpointDate(value?: string | null) {
  if (!value) return 'Not available';
  const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)
    ? value
    : `${value.replace(' ', 'T')}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function JobOverview({
  job,
  runs,
  priorityQueue,
  onOpenSchedule,
  onSyncNow,
  runProgress,
}: {
  job: SuperAdminJobDetail;
  runs: SuperAdminJobRunListItem[];
  priorityQueue?: PriorityQueueConfig | null;
  onOpenSchedule: () => void;
  onSyncNow: () => void;
  runProgress: ReactNode;
}) {
  const priorityModeActive = priorityQueue?.schedulerMode === 'priority';
  const projectQueue = priorityQueue?.queue;
  const isTwoWay = job.syncDirection === 'two_way';
  const scheduleActive =
    job.syncEnabled &&
    (job.scheduleState === 'active' ||
      job.scheduleState === 'retry_pending' ||
      job.scheduleState === 'resume_pending');
  const nextRunAt = priorityModeActive
    ? projectQueue?.nextStartAt
    : job.nextRunAt;
  const scheduleSummary = isTwoWay
    ? 'Managed automatically'
    : priorityModeActive && projectQueue
      ? projectQueue.scheduleMode === 'one_time'
        ? `Once on ${formatScheduledAt(projectQueue.oneTimeAt, BROWSER_TIMEZONE)}`
        : formatSchedule({
            scheduleMode: projectQueue.scheduleMode ?? undefined,
            intervalMinutes: projectQueue.intervalMinutes,
            scheduleTimes: projectQueue.scheduleTimes ?? undefined,
            scheduleDays: projectQueue.scheduleDays ?? undefined,
            cronExpression: projectQueue.startCronExpression,
          })
      : formatSchedule(job as unknown as ExtJob);
  const scheduleConfigured = isTwoWay
    ? true
    : priorityModeActive
      ? Boolean(
          projectQueue &&
          hasScheduleDefinition({
            scheduleMode: projectQueue.scheduleMode,
            intervalMinutes: projectQueue.intervalMinutes,
            scheduleTimes: projectQueue.scheduleTimes,
            scheduleDays: projectQueue.scheduleDays,
            cronExpression: projectQueue.startCronExpression,
            oneTimeAt: projectQueue.oneTimeAt,
          }),
        )
      : hasScheduleDefinition(job as unknown as ExtJob);
  const schedulePaused = priorityModeActive
    ? projectQueue?.status === 'paused'
    : !scheduleActive;
  const nextRunCard = getNextRunCardState({
    scheduleConfigured,
    schedulePaused,
    nextRunAt,
    timezone: BROWSER_TIMEZONE,
  });
  const performance = deriveSyncJobSummary(
    job,
    runs.map((run) => ({
      ...run,
      durationMs: run.durationMs ?? undefined,
    })),
  );

  const summaryCards = [
    {
      label: 'Total records synced',
      value: (job.recordsSynced ?? 0).toLocaleString(),
      icon: Database,
    },
    {
      label: 'Last run',
      value: performance.lastSyncAt
        ? formatDistanceToNow(new Date(performance.lastSyncAt), {
            addSuffix: true,
          })
        : 'Never',
      icon: History,
    },
    {
      label: 'Next run',
      value: nextRunCard.value,
      icon: Play,
    },
    {
      label: 'Schedule',
      value: scheduleConfigured
        ? capitalizeFirst(scheduleSummary)
        : 'Not configured',
      icon: CalendarClock,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="min-w-0 space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <HeadingPair
            level="h2"
            visualLevel="section"
            title="Sync overview"
            subtitle="Monitor sync activity and trigger fresh data syncs whenever you need to."
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={onOpenSchedule}>
              <CalendarClock /> Schedule
            </Button>
            <Button
              id="sync-now-button"
              size="sm"
              className="bg-primary text-primary-foreground hover:bg-primary/90 font-medium shadow-xs"
              onClick={onSyncNow}
              disabled={job.isRunning}
            >
              <Play /> Sync now
            </Button>
          </div>
        </div>

        <div className="space-y-5">
          {runProgress}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {summaryCards.map((card) => (
              <JobSummaryMetric key={card.label} {...card} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function JobSetupJourney({
  job,
  runs,
  pipelineRequired,
  activeTab,
  onTabChange,
  onRun,
}: {
  job: SuperAdminJobDetail;
  runs: SuperAdminJobRunListItem[];
  pipelineRequired: boolean;
  activeTab: JobTab;
  onTabChange: (tab: JobTab) => void;
  onRun: () => void;
}) {
  const mappingReady = Boolean(
    job.fieldMappings?.length &&
    job.fieldMappings.some((mapping) => mapping.isMatchField),
  );
  const pipelineReady =
    !pipelineRequired ||
    Boolean(
      job.destPipelineId &&
      job.statusMapping &&
      Object.keys(job.statusMapping).length,
    );
  const testComplete = Boolean(
    job.lastSyncedAt ||
    runs.some((run) => run.status === 'completed' || run.status === 'success'),
  );
  if (testComplete) return null;

  const stage = !mappingReady
    ? 'field-mapping'
    : !pipelineReady
      ? 'pipeline'
      : 'run-sync';
  const steps: SetupJourneyStep[] = [
    {
      title: 'Field Mapping',
      description: 'Match source fields to their destination fields.',
      status: mappingReady ? 'complete' : 'current',
      isCurrentTab: activeTab === 'field-mapping',
      onSelect: () => onTabChange('field-mapping'),
    },
    ...(pipelineRequired
      ? [
          {
            title: 'Configure Pipeline',
            description:
              'Choose the destination pipeline required by this job.',
            status: !mappingReady
              ? ('upcoming' as const)
              : pipelineReady
                ? ('complete' as const)
                : ('current' as const),
            isCurrentTab: activeTab === 'pipeline',
            onSelect: () => onTabChange('pipeline'),
          },
        ]
      : []),
    {
      title: 'Run & Review',
      description:
        'Run a limited sync and review the result before automating it.',
      status: mappingReady && pipelineReady ? 'current' : 'upcoming',
      isCurrentTab: activeTab === 'run-sync' || activeTab === 'overview',
      onSelect: () => onTabChange('run-sync'),
    },
    {
      title: 'Automate (optional)',
      description: 'Configure an automated schedule on Overview.',
      status: 'upcoming',
      optional: true,
      isCurrentTab: activeTab === 'overview',
      onSelect: () => onTabChange('overview'),
    },
  ];
  return (
    <SetupJourneyCard
      compact
      eyebrow="Job setup"
      title={
        stage === 'field-mapping'
          ? 'Map the fields for this sync job'
          : stage === 'pipeline'
            ? 'Finish the required sync configuration'
            : 'Run your first sync'
      }
      description={
        stage === 'field-mapping'
          ? 'Map source and destination fields, then choose at least one Identifier.'
          : stage === 'pipeline'
            ? 'Choose the destination pipeline required before running this job.'
            : 'Run a limited sync to verify records move cleanly between platforms.'
      }
      steps={steps}
      actionLabel={
        stage === 'field-mapping'
          ? 'Go to Field Mapping'
          : stage === 'pipeline'
            ? 'Configure Pipeline'
            : 'Run Limited Sync'
      }
      onContinue={stage === 'run-sync' ? onRun : () => onTabChange(stage)}
    />
  );
}

function CheckpointInformation({ job }: { job: SuperAdminJobDetail }) {
  const hasCheckpoint =
    job.checkpointPage != null ||
    Boolean(job.checkpointSince) ||
    job.syncAllPage != null;

  return (
    <section aria-labelledby="job-checkpoint-title">
      <HeadingPair
        visualLevel="card"
        level="h3"
        titleId="job-checkpoint-title"
        title="Sync progress"
        subtitle="Where the last sync left off, so an interrupted sync can pick up instead of starting over."
        className="mb-4"
      />

      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="bg-muted/50 rounded-3xl border px-3 py-2.5">
          <dt className="text-muted-foreground text-xs">Last position</dt>
          <dd className="mt-1 text-sm font-medium">
            {job.checkpointPage != null
              ? `Page ${job.checkpointPage}`
              : 'No saved page'}
          </dd>
        </div>
        <div className="bg-muted/50 rounded-3xl border px-3 py-2.5">
          <dt className="text-muted-foreground text-xs">Last updated</dt>
          <dd className="mt-1 text-sm font-medium">
            {formatCheckpointDate(job.checkpointSince)}
          </dd>
        </div>
        <div className="bg-muted/50 rounded-3xl border px-3 py-2.5">
          <dt className="text-muted-foreground text-xs">
            Full re-sync position
          </dt>
          <dd className="mt-1 text-sm font-medium">
            {job.syncAllPage != null
              ? `Page ${job.syncAllPage}`
              : 'No saved page'}
          </dd>
        </div>
      </dl>

      <p className="text-muted-foreground mt-3 text-xs">
        {hasCheckpoint
          ? 'This job will use the saved progress the next time the matching sync resumes.'
          : 'There is no interrupted sync waiting to resume.'}
      </p>
    </section>
  );
}

function JobSettings({
  job,
  project,
  organisationId,
  projectId,
  section,
  onSectionChange,
  sectionHref,
  saveName,
  saveRetry,
  saveSkipUpdate,
  onDelete,
  onRefresh,
}: {
  job: SuperAdminJobDetail;
  project: SuperAdminProjectDetail;
  organisationId: string;
  projectId: string;
  section: JobSettingsSectionId;
  onSectionChange: (value: JobSettingsSectionId) => void;
  sectionHref: (value: JobSettingsSectionId) => string;
  saveName: (name: string) => Promise<unknown>;
  saveRetry: (patch: {
    maxRetries: number;
    retryBackoffBaseSec: number;
  }) => Promise<unknown>;
  saveSkipUpdate: (skipUpdateOnMatch: boolean) => Promise<unknown>;
  onDelete: () => Promise<void>;
  onRefresh: () => void;
}) {
  const activeSection =
    JOB_SETTINGS_SECTIONS.find((s) => s.id === section) ??
    JOB_SETTINGS_SECTIONS[0];
  const activeSectionId = activeSection.id;
  const showDataformaCustomerCursor =
    project.sourcePlatformId === 'dataforma' &&
    job.sourceObject === 'customers';

  let sectionBody: ReactNode;
  if (activeSectionId === 'general') {
    sectionBody = (
      <div className="divide-border divide-y">
        <div className="pb-6">
          <JobGeneralCard
            projectId={projectId}
            job={job}
            sourcePlatformId={project.sourcePlatformId}
            onUpdated={onRefresh}
            saveJob={saveName}
          />
        </div>
        <div className="py-6">
          <JobSyncDirectionCard />
        </div>
        <div className="pt-6">
          <JobDangerZoneCard onDelete={onDelete} />
        </div>
      </div>
    );
  } else if (activeSectionId === 'schedule') {
    sectionBody = (
      <div className="space-y-4">
        <div className="px-1 py-1">
          <JobScheduleSettingsHeader />
        </div>
        <JobScheduleSettings />
      </div>
    );
  } else if (activeSectionId === 'sync-history') {
    sectionBody = (
      <OrganisationJobSyncHistorySection
        organisationId={organisationId}
        projectId={projectId}
        jobId={job.id}
        sourceObject={job.sourceObject}
        destObject={job.destObject}
        sourcePlatformId={project.sourcePlatformId}
        destPlatformId={project.destPlatformId}
        onJobRefresh={onRefresh}
      />
    );
  } else {
    sectionBody = (
      <div className="divide-border divide-y">
        <div className="pb-6">
          <JobRetryCard
            projectId={projectId}
            job={job}
            onUpdated={onRefresh}
            saveJob={saveRetry}
          />
        </div>
        <div className="py-6">
          <JobSkipUpdateCard
            projectId={projectId}
            job={job}
            onUpdated={onRefresh}
            saveJob={saveSkipUpdate}
          />
        </div>
        <div className="py-6">
          <CheckpointInformation job={job} />
        </div>
        {showDataformaCustomerCursor && (
          <div className="pt-6">
            <DataformaCustomerCursorCard
              projectId={projectId}
              job={job as unknown as ExtJob}
              onUpdated={onRefresh}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[250px_minmax(0,1fr)]">
      <aside className="min-w-0 self-start" aria-label="Job settings">
        <Card size="sm" className="gap-0 py-0">
          <CardHeader className="px-3.5 py-3">
            <CardTitle>Job settings</CardTitle>
          </CardHeader>
          <CardContent className="px-2.5 pb-2.5">
            <div className="space-y-2 lg:hidden">
              <label
                htmlFor="sa-job-settings-section"
                className="text-sm font-medium"
              >
                Settings section
              </label>
              <Select
                value={activeSectionId}
                onValueChange={(value) =>
                  onSectionChange(value as JobSettingsSectionId)
                }
              >
                <SelectTrigger
                  id="sa-job-settings-section"
                  className="w-full"
                  aria-label="Settings section"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {JOB_SETTINGS_SECTIONS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <SelectItem key={item.id} value={item.id}>
                        <Icon />
                        {item.label}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            <nav className="hidden space-y-1 lg:block">
              {JOB_SETTINGS_SECTIONS.map((item, index) => {
                const Icon = item.icon;
                const active = item.id === activeSectionId;
                const startsActivity =
                  item.group === 'activity' &&
                  JOB_SETTINGS_SECTIONS[index - 1]?.group !== 'activity';
                return (
                  <div key={item.id}>
                    {startsActivity && (
                      <p
                        className={cn(
                          'text-muted-foreground px-2.5 pb-1 text-[11px] font-medium tracking-wide uppercase',
                          index > 0 && 'border-border mt-2 border-t pt-3',
                        )}
                      >
                        Activity
                      </p>
                    )}
                    <Button
                      asChild
                      variant={active ? 'secondary' : 'ghost'}
                      className="h-8 w-full justify-start px-2.5 text-xs"
                    >
                      <Link
                        to={sectionHref(item.id)}
                        aria-current={active ? 'page' : undefined}
                      >
                        <Icon />
                        <span className="min-w-0 flex-1 truncate text-left">
                          {item.label}
                        </span>
                      </Link>
                    </Button>
                  </div>
                );
              })}
            </nav>
          </CardContent>
        </Card>
      </aside>

      <div
        className="min-w-0 space-y-4"
        aria-labelledby={
          activeSection.ownHeading ? undefined : 'sa-job-settings-section-title'
        }
        aria-label={activeSection.ownHeading ? activeSection.label : undefined}
      >
        {!activeSection.ownHeading && (
          <div className="px-1 py-1">
            <HeadingPair
              titleId="sa-job-settings-section-title"
              title={activeSection.label}
              subtitle={activeSection.description}
            />
          </div>
        )}
        <div>{sectionBody}</div>
      </div>
    </div>
  );
}

export default function OrganisationJobDetailPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const {
    organisationId = '',
    projectId = '',
    jobId = '',
  } = useParams<{
    organisationId: string;
    projectId: string;
    jobId: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [bullJobId, setBullJobId] = useState<string | null>(null);
  const [scheduleToggling, setScheduleToggling] = useState(false);
  const [stopping, setStopping] = useState(false);

  const rawTab = searchParams.get('tab');
  const tab: JobTab =
    rawTab === 'field-mapping'
      ? 'field-mapping'
      : rawTab === 'pipeline'
        ? 'pipeline'
        : rawTab === 'run-sync'
          ? 'run-sync'
          : rawTab === 'settings' || rawTab === 'run-history'
            ? 'settings'
            : 'overview';

  const rawSection = searchParams.get('section');
  const section: JobSettingsSectionId =
    rawTab === 'run-history' || rawSection === 'sync-history'
      ? 'sync-history'
      : rawSection === 'schedule'
        ? 'schedule'
        : rawSection === 'advanced'
          ? 'advanced'
          : 'general';

  const projectPath = `/super-admin/organisations/${organisationId}/projects/${projectId}`;
  const jobQuery = useSuperAdminJobQuery(organisationId, projectId, jobId);
  const projectQuery = useSuperAdminProjectQuery(organisationId, projectId);
  const connectionsQuery = useSuperAdminProjectConnectionsQuery(
    organisationId,
    projectId,
  );
  const priorityQueueQuery = usePriorityQueueQuery(projectId);
  const runJob = useRunSuperAdminJobMutation(organisationId, projectId, jobId);
  const setEnabled = useSetSuperAdminJobEnabledMutation(
    organisationId,
    projectId,
    jobId,
  );
  const updateJob = useUpdateSuperAdminJobMutation(
    organisationId,
    projectId,
    jobId,
  );
  const runStatusQuery = useSuperAdminRunStatusQuery(
    organisationId,
    projectId,
    jobId,
    bullJobId,
  );
  const historyQuery = useSuperAdminJobRunsQuery(
    organisationId,
    projectId,
    jobId,
    1,
  );

  useEffect(() => {
    if (
      runStatusQuery.data?.state === 'completed' ||
      runStatusQuery.data?.state === 'failed'
    ) {
      void jobQuery.refetch();
      void queryClient.invalidateQueries({
        queryKey: [
          'superAdmin',
          organisationId,
          'projects',
          projectId,
          'jobs',
          jobId,
          'sync-logs',
        ],
      });
    }
  }, [
    runStatusQuery.data?.state,
    jobQuery,
    queryClient,
    organisationId,
    projectId,
    jobId,
  ]);

  if (!organisationId || !projectId || !jobId) {
    return (
      <EmptyState
        icon={Workflow}
        title="Missing job address"
        description="Open this job from a selected organisation's project."
      />
    );
  }
  if (jobQuery.isLoading || projectQuery.isLoading)
    return <SkeletonList count={4} />;
  if (
    jobQuery.isError ||
    !jobQuery.data ||
    projectQuery.isError ||
    !projectQuery.data
  ) {
    return (
      <ErrorState
        title="Could not load job"
        onRetry={() => {
          void jobQuery.refetch();
          void projectQuery.refetch();
        }}
      />
    );
  }

  const job = jobQuery.data;
  const project = projectQuery.data;
  const pipelineRequired =
    project.destPlatformId === 'hubspot' &&
    KNOWN_PIPELINE_OBJECTS.has(job.destObject.toLowerCase());
  const pipelineConfigured = Boolean(
    job.destPipelineId &&
    job.statusMapping &&
    Object.keys(job.statusMapping).length,
  );
  const hasConnection = [
    project.sourcePlatformId,
    project.destPlatformId,
  ].every((platform) =>
    connectionsQuery.data?.some(
      (connection) =>
        connection.platformId === platform &&
        connection.environment === project.activeEnvironment &&
        connection.status === 'connected',
    ),
  );

  const goToTab = (
    value: JobDetailTabId | JobTab,
    options?: {
      replace?: boolean;
      searchParams?: Record<string, string | undefined | null>;
    },
  ) =>
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.set('tab', value);
        if (value !== 'settings') next.delete('section');
        if (options?.searchParams) {
          for (const [k, v] of Object.entries(options.searchParams)) {
            if (v == null) next.delete(k);
            else next.set(k, v);
          }
        }
        return next;
      },
      { replace: options?.replace },
    );

  const sectionHref = (sectionId: JobSettingsSectionId) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', 'settings');
    next.set('section', sectionId);
    return `?${next.toString()}`;
  };

  const handleScheduleToggle = async (payload?: ScheduleTogglePayload) => {
    setScheduleToggling(true);
    try {
      if (
        job.scheduleState === 'paused' ||
        job.scheduleState === 'paused_limit_reached'
      ) {
        await jobsApi.resumeSchedule(projectId, jobId, payload?.resumeMode);
        toast.success(
          payload?.resumeMode === 'start_now'
            ? 'Schedule resumed from now — missed changes were skipped.'
            : 'Schedule resumed — catching up on missed changes.',
        );
      } else if (job.syncEnabled) {
        await jobsApi.pauseSchedule(projectId, jobId);
        toast.success('Schedule paused. Runs will not fire until resumed.');
      } else {
        await jobsApi.setSyncEnabled(
          projectId,
          jobId,
          true,
          payload?.initialSyncPeriod,
          payload?.customSince,
        );
        toast.success(
          'Schedule started — sync will run per configured interval.',
        );
      }
      await jobQuery.refetch();
    } catch {
      toast.error('Could not update schedule state. Please try again.');
    } finally {
      setScheduleToggling(false);
    }
  };

  const handleStop = async () => {
    setStopping(true);
    try {
      await jobsApi.stopJob(projectId, jobId);
      toast.success(
        'Stop signal sent — sync will cancel at the next batch boundary.',
      );
      void jobQuery.refetch();
    } catch {
      toast.error('Could not stop the active run.');
    } finally {
      setStopping(false);
    }
  };

  const handleDeleteJob = async () => {
    try {
      await jobsApi.deleteJob(projectId, jobId);
      toast.success('Job deleted.');
    } catch {
      toast.error('Could not delete the job. Please try again.');
      throw new Error('Failed to delete job');
    }
    navigate(`${projectPath}?tab=sync-rules`);
  };

  const contextValue: JobDetailContextValue = {
    projectId,
    jobId,
    job: job as unknown as ExtJob,
    project: project as unknown as Project,
    runLogs: (historyQuery.data?.data ?? []) as unknown as ExtSyncRun[],
    jobFieldMappings: (job.fieldMappings ?? []) as unknown as ConsolidatedMapping[],
    hasConnection,
    isProductionReady: project.activeEnvironment === 'production',
    pipelineRequired,
    pipelineConfigured,
    activeTab: tab as JobDetailTabId,
    patchJob: () => {
      void jobQuery.refetch();
    },
    refetch: () => {
      void jobQuery.refetch();
      void historyQuery.refetch();
    },
    handleTabChange: goToTab,
    activeRunLog: null,
    liveProgress: null,
    upgradeDialog: { open: false, message: '' },
    setUpgradeDialog: () => {},
    isSyncing: job.isRunning,
    running: job.isRunning,
    fullResyncing: false,
    stopping,
    toggling: setEnabled.isPending,
    scheduleToggling,
    cancellingQueue: false,
    retryingQueue: false,
    beginTracking: async () => {
      await historyQuery.refetch();
    },
    handleRunNow: async () => {
      const res = await runJob.mutateAsync({ fullSync: false });
      setBullJobId(res.bullJobId ?? null);
    },
    handleSyncAll: async (_onStarted, range) => {
      const res = await runJob.mutateAsync({
        fullSync: true,
        startDate: range?.startDate,
        endDate: range?.endDate,
      });
      setBullJobId(res.bullJobId ?? null);
    },
    handleScheduleToggle,
    handleStop,
    handleCancelQueue: async () => {},
    handleRetryQueue: async () => {},
    handleToggle: async () => {
      await setEnabled.mutateAsync(!job.isEnabled);
    },
    highlightStatusGuide: false,
    triggerInactiveGuide: () => {},
  };

  const runs = historyQuery.data?.data ?? [];
  const latestRun = runs[0];
  const trackingActive =
    Boolean(bullJobId) &&
    runStatusQuery.data?.state !== 'completed' &&
    runStatusQuery.data?.state !== 'failed';
  const overviewRunProgress =
    bullJobId || job.isRunning ? (
      <SyncRunProgress
        dismissible
        defaultOpen
        runId={latestRun?.id}
        jobId={job.id}
        status={
          job.isRunning || trackingActive
            ? 'running'
            : (latestRun?.executionStatus ??
              latestRun?.status ??
              runStatusQuery.data?.state ??
              'running')
        }
        totalRecords={latestRun?.totalFetched}
        processedRecords={
          (latestRun?.createdCount ?? 0) +
          (latestRun?.updatedCount ?? 0) +
          (latestRun?.skippedCount ?? 0) +
          (latestRun?.failedCount ?? 0)
        }
        createdCount={latestRun?.createdCount ?? 0}
        updatedCount={latestRun?.updatedCount ?? 0}
        skippedCount={latestRun?.skippedCount ?? 0}
        failedCount={latestRun?.failedCount ?? 0}
        startedAt={latestRun?.startedAt}
        finishedAt={latestRun?.finishedAt}
        durationMs={latestRun?.durationMs}
        triggeredBy={latestRun?.triggeredBy}
        sourceLabel={job.sourceObject}
        destinationLabel={job.destObject}
        onStop={job.isRunning || trackingActive ? () => void handleStop() : undefined}
        onViewHistory={() =>
          goToTab('settings', { searchParams: { section: 'sync-history' } })
        }
        stopping={stopping}
      />
    ) : null;

  return (
    <TenantAdminVisualContext.Provider value={true}>
      <BadgeAppearanceProvider value="default">
        <JobDetailProvider value={contextValue}>
          <Tabs
            value={tab === 'pipeline' && !pipelineRequired ? 'overview' : tab}
            onValueChange={(value) => goToTab(value as JobTab)}
            className="gap-0"
          >
            <div className="space-y-4">
              <JobSetupJourney
                job={job}
                runs={runs}
                pipelineRequired={pipelineRequired}
                activeTab={tab}
                onTabChange={(next) => goToTab(next)}
                onRun={() => goToTab('run-sync')}
              />

              <TabsContent value="overview">
                <JobOverview
                  job={job}
                  runs={runs}
                  priorityQueue={priorityQueueQuery.data}
                  onOpenSchedule={() => setScheduleOpen(true)}
                  onSyncNow={() => goToTab('run-sync')}
                  runProgress={overviewRunProgress}
                />
              </TabsContent>

              <TabsContent value="field-mapping">
                <OrganisationJobMappingPanel
                  key={job.id}
                  organisationId={organisationId}
                  project={project}
                  job={job}
                />
              </TabsContent>

              {pipelineRequired && (
                <TabsContent value="pipeline">
                  <OrganisationJobPipelinePanel
                    key={job.id}
                    organisationId={organisationId}
                    project={project}
                    job={job}
                  />
                </TabsContent>
              )}

              <TabsContent value="run-sync">
                <OrganisationJobRunSyncPanel
                  key={job.id}
                  organisationId={organisationId}
                  project={project}
                  job={job}
                  activeRunLog={
                    latestRun?.status === 'running'
                      ? (latestRun as unknown as SyncRun)
                      : null
                  }
                  pipelineRequired={pipelineRequired}
                  pipelineConfigured={pipelineConfigured}
                  onGoToPipeline={() => goToTab('pipeline')}
                  onGoToOverview={() => goToTab('overview')}
                  onViewHistory={(runId) =>
                    goToTab('settings', {
                      searchParams: {
                        section: 'sync-history',
                        ...(runId ? { runId } : {}),
                      },
                    })
                  }
                  onStarted={(id) => {
                    setBullJobId(id);
                    void jobQuery.refetch();
                  }}
                  onFinished={() => {
                    void jobQuery.refetch();
                    void historyQuery.refetch();
                  }}
                />
              </TabsContent>

              <TabsContent value="settings">
                <JobSettings
                  job={job}
                  project={project}
                  organisationId={organisationId}
                  projectId={projectId}
                  section={section}
                  onSectionChange={(value) =>
                    setSearchParams((previous) => {
                      const next = new URLSearchParams(previous);
                      next.set('tab', 'settings');
                      next.set('section', value);
                      return next;
                    })
                  }
                  sectionHref={sectionHref}
                  saveName={(name) => updateJob.mutateAsync({ name })}
                  saveRetry={(patch) => updateJob.mutateAsync(patch)}
                  saveSkipUpdate={(skipUpdateOnMatch) =>
                    updateJob.mutateAsync({ skipUpdateOnMatch })
                  }
                  onDelete={handleDeleteJob}
                  onRefresh={() => {
                    void jobQuery.refetch();
                  }}
                />
              </TabsContent>
            </div>

            {scheduleOpen && (
              <JobScheduleModal
                projectId={projectId}
                jobId={jobId}
                sourcePlatformId={project.sourcePlatformId}
                job={job}
                open={scheduleOpen}
                onOpenChange={setScheduleOpen}
                minIntervalMinutesOverride={1}
                saveSchedule={(payload) =>
                  updateJob.mutateAsync({
                    ...payload,
                    scheduleMode: payload.scheduleMode as
                      | 'daily_time'
                      | 'interval'
                      | 'day_specific',
                  })
                }
              />
            )}
          </Tabs>
        </JobDetailProvider>
      </BadgeAppearanceProvider>
    </TenantAdminVisualContext.Provider>
  );
}
