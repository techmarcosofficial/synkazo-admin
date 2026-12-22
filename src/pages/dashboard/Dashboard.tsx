import { format, parseISO } from 'date-fns';
import { useMemo, useState } from 'react';

import type { DashboardMetricsPeriod, DashboardSummary } from '@/api/dashboard';
import AccountContextAlert from '@/components/shared/AccountContextAlert';
import DateRangePicker from '@/components/shared/DateRangePicker';
import type { DateRangeValue } from '@/components/shared/DateRangePicker';
import ErrorState from '@/components/shared/ErrorState';
import PageHeader from '@/components/shared/PageHeader';
import { cn } from '@/lib/utils';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  ActiveProjectPipelineCard,
  computeDashboardStats,
  DashboardSkeleton,
  KpiStatCard,
  RecentActivityCard,
  ZeroStateIntegrationValueCard,
} from '@/features/dashboard';
import type { ActivityFilter } from '@/features/dashboard';
import {
  RecordsProcessedMetric,
  SyncRunHealthMetric,
} from '@/features/metrics/MetricCards';
import {
  METRICS_PERIOD_LABELS,
  unwrapOrganizationLogs,
} from '@/features/metrics/metricsData';
import { useSynkazoAuth } from '@/lib/synkazoAuth';
import {
  useJourneyState,
  JourneyStorylineBanner,
  DraftResumptionBanner,
} from '@/features/journey';
import { useCreateProjectStore } from '@/features/projects/store/useCreateProjectStore';
import {
  useDashboardSummaryQuery,
  useDashboardSyncMetricsQuery,
  useOrgSyncLogsQuery,
} from '@/queries/useDashboard';
import { useJobsQuery } from '@/queries/useJobs';
import { useConnectionsQuery } from '@/queries/useConnections';
import { useProjectsQuery } from '@/queries/useProjects';

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

type DashboardPresetPeriod = Exclude<DashboardMetricsPeriod, 'custom'>;

const DASHBOARD_PRESET_PERIODS: DashboardPresetPeriod[] = [
  'daily',
  'weekly',
  'monthly',
  'yearly',
];

function formatRangeLabel(start: string, end: string, timezone: string) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: timezone,
  });
  return `${formatter.format(new Date(start))} – ${formatter.format(new Date(end))}`;
}

function formatSelectedRange(range: DateRangeValue): string | null {
  if (!range.from || !range.to) return null;
  const from = parseISO(range.from);
  const to = parseISO(range.to);
  return `${format(from, 'MMM d, yyyy')} – ${format(to, 'MMM d, yyyy')}`;
}

export default function Dashboard() {
  const { currentUser, hasPermission, hasRole } = useSynkazoAuth();
  const canViewProjects = hasPermission('project.view');
  const canViewSummary = hasRole('org_admin') && hasPermission('job.view');
  const canViewSyncMetrics = hasRole('org_admin') && hasPermission('logs.view');
  const [metricsPeriod, setMetricsPeriod] =
    useState<DashboardMetricsPeriod>('weekly');
  const [customRange, setCustomRange] = useState<DateRangeValue>({});
  const [appliedCustomRange, setAppliedCustomRange] = useState<DateRangeValue>(
    {},
  );
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');
  const metricsTimezone = useMemo(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    [],
  );
  const summaryQuery = useDashboardSummaryQuery();
  const jobsQuery = useJobsQuery();
  const projectsQuery = useProjectsQuery();
  const connectionsQuery = useConnectionsQuery();
  const activityQuery = useOrgSyncLogsQuery(7, {
    level: activityFilter === 'all' ? undefined : activityFilter,
  });
  const metricsParams = useMemo(
    () => ({
      period: metricsPeriod,
      timezone: metricsTimezone,
      ...(metricsPeriod === 'custom' && appliedCustomRange.from
        ? {
            start: appliedCustomRange.from,
            end: appliedCustomRange.to ?? appliedCustomRange.from,
          }
        : {}),
    }),
    [
      appliedCustomRange.from,
      appliedCustomRange.to,
      metricsPeriod,
      metricsTimezone,
    ],
  );
  const metricsQuery = useDashboardSyncMetricsQuery(metricsParams);

  const isLoading =
    summaryQuery.isLoading ||
    jobsQuery.isLoading ||
    projectsQuery.isLoading ||
    connectionsQuery.isLoading ||
    activityQuery.isLoading;
  const isError =
    (canViewSummary && summaryQuery.isError) ||
    jobsQuery.isError ||
    projectsQuery.isError ||
    connectionsQuery.isError ||
    activityQuery.isError;
  const pageError =
    (canViewSummary ? summaryQuery.error : null) ||
    jobsQuery.error ||
    projectsQuery.error ||
    connectionsQuery.error ||
    activityQuery.error;

  const projects = projectsQuery.data ?? [];
  const targetProject = useMemo(() => {
    if (!projects.length) return undefined;
    return [...projects].sort((a, b) => {
      const timeA = new Date(a.createdAt || a.updatedAt || 0).getTime();
      const timeB = new Date(b.createdAt || b.updatedAt || 0).getTime();
      return timeB - timeA;
    })[0];
  }, [projects]);
  const jobs = jobsQuery.data ?? [];
  const connections = connectionsQuery.data ?? [];
  const openCreateProjectDialog = useCreateProjectStore((s) => s.open);
  const journey = useJourneyState({
    projects: projectsQuery.data,
    jobs,
    connections,
  });
  const activityLogs = unwrapOrganizationLogs(activityQuery.data);
  const firstName = currentUser?.fullName?.trim().split(/\s+/)[0];
  const pageClassName =
    projects.length === 0
      ? 'w-full flex-1 flex flex-col justify-between min-h-[calc(100vh-8.5rem)] animate-fade-in-up space-y-6 sm:space-y-7 pb-4'
      : 'w-full animate-fade-in-up space-y-4 sm:space-y-5';
  const greeting = getGreeting();
  const description =
    projects.length === 0
      ? "Let's set up your first integration project."
      : !journey.isGraduated
        ? 'Complete your setup journey to start syncing your data.'
        : 'An overview of your integrations and recent sync activity.';
  const metricsRangeLabel =
    metricsQuery.data?.period === metricsPeriod
      ? formatRangeLabel(
          metricsQuery.data.range.start,
          metricsQuery.data.range.end,
          metricsQuery.data.timezone,
        )
      : metricsPeriod === 'custom'
        ? (formatSelectedRange(appliedCustomRange) ?? 'Custom Range')
        : METRICS_PERIOD_LABELS[metricsPeriod];

  const handlePresetChange = (period: DashboardPresetPeriod) => {
    setMetricsPeriod(period);
  };

  const handleCustomRangeChange = (range: DateRangeValue) => {
    setCustomRange(range);

    // Selecting the first date only updates the picker draft. Metrics refresh
    // once the second date completes the range.
    if (range.from && range.to) {
      setAppliedCustomRange(range);
      setMetricsPeriod('custom');
    }
  };

  const header = (
    <PageHeader
      title={firstName || 'there'}
      greeting={greeting}
      description={description}
      showAccountContextAlert={false}
    />
  );

  const refetchAll = () => {
    summaryQuery.refetch();
    jobsQuery.refetch();
    projectsQuery.refetch();
    connectionsQuery.refetch();
    activityQuery.refetch();
    metricsQuery.refetch();
  };

  if (isLoading) {
    return (
      <div className={pageClassName}>
        {header}
        <AccountContextAlert />
        <DashboardSkeleton />
      </div>
    );
  }

  if (isError || (canViewSummary && !summaryQuery.data)) {
    return (
      <div className={pageClassName}>
        {header}
        <ErrorState error={pageError} onRetry={refetchAll} />
      </div>
    );
  }

  const effectiveSummary: DashboardSummary = summaryQuery.data ?? {
    totalProjects: projects.length,
    activeProjects: projects.filter((p) => p.status === 'active').length,
    totalJobs: jobs.length,
    enabledJobs: jobs.filter((j) => j.isEnabled === true).length,
    totalConnections: connections.length,
    connectedConnections: connections.filter((c) => c.status === 'connected')
      .length,
    totalRecordsSynced: jobs.reduce(
      (sum, j) => sum + ((j as { recordsSynced?: number }).recordsSynced ?? 0),
      0,
    ),
    totalErrors: 0,
    totalRecordsCreated: 0,
    totalRecordsUpdated: 0,
    totalRecordsFailed: 0,
  };

  const stats = computeDashboardStats({
    summary: effectiveSummary,
    projects: projectsQuery.data,
    jobs,
  });

  return (
    <div className={pageClassName}>
      {header}
      <AccountContextAlert />
      <DraftResumptionBanner />

      {/* State 1: Zero Projects -> Permission required OR Primary Action Hero Banner */}
      {!canViewProjects ? (
        <ErrorState
          error={{ response: { status: 403 } }}
          description="You don't have permission to view projects. Contact your account admin."
        />
      ) : (
        projects.length === 0 && (
          <>
            <JourneyStorylineBanner
              nextAction={journey.nextAction}
              onTriggerModal={(key) => {
                if (key === 'create_project') {
                  openCreateProjectDialog();
                }
              }}
              stepNumber={1}
              totalSteps={4}
            />
            <ZeroStateIntegrationValueCard className="flex-1" />
          </>
        )
      )}

      {/* State 2: Projects exist, but account not graduated -> Show Active Setup Pipeline Tracker & Storyline */}
      {canViewProjects &&
        projects.length > 0 &&
        !journey.isGraduated &&
        targetProject && (
        <>
          <JourneyStorylineBanner
            nextAction={journey.nextAction}
            onTriggerModal={(key) => {
              if (key === 'create_project') {
                openCreateProjectDialog();
              }
            }}
            stepNumber={
              journey.currentState === 'S03_NO_PROJECT'
                ? 1
                : journey.currentState === 'S04_PROJECT_NO_CONNECTIONS' ||
                    journey.currentState === 'S05_ONE_CONNECTION_MISSING'
                  ? 2
                  : journey.currentState === 'S06_CONNECTIONS_READY' ||
                      journey.currentState === 'S07_SYNC_RECIPE_SELECTED' ||
                      journey.currentState === 'S08_MAPPING_INCOMPLETE'
                    ? 3
                    : 4
            }
            totalSteps={4}
          />
          <ActiveProjectPipelineCard
            project={targetProject}
            connections={connections}
            jobs={jobs}
            canManage={hasRole('org_admin')}
            totalProjects={projects.length}
          />
        </>
      )}

      {/* State 3: Graduated -> Reveal full operational analytics cockpit */}
      {journey.isGraduated && (
        <>
          <section aria-label="Organization statistics">
            <div className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-3">
              {stats.map((stat) => (
                <KpiStatCard key={stat.id} {...stat} />
              ))}
            </div>
          </section>

          {canViewSyncMetrics && (
            <section aria-label="Sync metrics">
              <Card>
                <CardHeader
                  visualLevel="section"
                  className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="space-y-1">
                    <CardTitle>Sync Metrics</CardTitle>
                    <CardDescription>
                      Records synced across your organization ·{' '}
                      {metricsRangeLabel}
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value={metricsPeriod === 'custom' ? '' : metricsPeriod}
                      onValueChange={(value) =>
                        handlePresetChange(value as DashboardPresetPeriod)
                      }
                    >
                      <SelectTrigger
                        aria-label="Metrics preset period"
                        className="w-full sm:w-32"
                      >
                        <SelectValue placeholder="Preset range" />
                      </SelectTrigger>
                      <SelectContent>
                        {DASHBOARD_PRESET_PERIODS.map((period) => (
                          <SelectItem key={period} value={period}>
                            {period === 'daily'
                              ? 'Daily'
                              : period === 'weekly'
                                ? 'Weekly'
                                : period === 'monthly'
                                  ? 'Monthly'
                                  : 'Yearly'}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <DateRangePicker
                      value={customRange}
                      onChange={handleCustomRangeChange}
                      placeholder="Date range"
                      closeOnComplete
                      className={
                        metricsPeriod === 'custom'
                          ? 'border-primary bg-primary/5 text-primary w-full sm:w-auto'
                          : 'w-full sm:w-auto'
                      }
                      disabled={[
                        { after: new Date() },
                        ...(metricsQuery.data?.retention.availableFrom
                          ? [
                              {
                                before: new Date(
                                  metricsQuery.data.retention.availableFrom,
                                ),
                              },
                            ]
                          : []),
                      ]}
                    />
                  </div>
                </CardHeader>
                <CardContent>
                  {metricsQuery.data?.retention.limited &&
                    metricsQuery.data.retention.availableFrom && (
                      <p className="text-muted-foreground mb-4 text-xs">
                        Showing available history since{' '}
                        {new Date(
                          metricsQuery.data.retention.availableFrom,
                        ).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                        .
                      </p>
                    )}
                  <div className="grid gap-6 lg:grid-cols-2">
                    {metricsQuery.isLoading || metricsQuery.isPlaceholderData ? (
                      <>
                        {[0, 1].map((item) => (
                          <Card key={item} size="sm" className="border">
                            <CardHeader className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                              <div className="space-y-2">
                                <Skeleton className="h-5 w-48 max-w-full" />
                                <Skeleton className="h-4 w-64 max-w-full" />
                              </div>
                              <div className="space-y-2 sm:text-right">
                                <Skeleton className="h-9 w-24 sm:ml-auto" />
                                <Skeleton className="h-4 w-40" />
                              </div>
                            </CardHeader>
                            <CardContent>
                              <Skeleton className="h-[260px] w-full" />
                            </CardContent>
                          </Card>
                        ))}
                      </>
                    ) : metricsQuery.isError || !metricsQuery.data ? (
                      <div className="lg:col-span-2">
                        <ErrorState
                          error={metricsQuery.error}
                          onRetry={() => metricsQuery.refetch()}
                        />
                      </div>
                    ) : (
                      <>
                        <RecordsProcessedMetric metrics={metricsQuery.data} />
                        <SyncRunHealthMetric metrics={metricsQuery.data} />
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            </section>
          )}

          <section aria-label="Recent Activity">
            <RecentActivityCard
              logs={activityLogs}
              filter={activityFilter}
              onFilterChange={setActivityFilter}
              isLoading={activityQuery.isPlaceholderData}
            />
          </section>
        </>
      )}
    </div>
  );
}
