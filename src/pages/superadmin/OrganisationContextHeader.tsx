import { format, formatDistanceToNow } from 'date-fns';
import {
  Activity,
  Building2,
  CalendarClock,
  Columns2,
  CreditCard,
  FolderOpen,
  GitBranch,
  LayoutDashboard,
  LifeBuoy,
  Play,
  Plug,
  Settings,
  Users,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import {
  Link,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';

import HeadingPair from '@/components/shared/HeadingPair';
import StatusBadge, { getStatusTone } from '@/components/shared/StatusBadge';
import { TenantAdminVisualContext } from '@/components/shared/TenantAdminVisualContext';
import { BadgeAppearanceProvider } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import JobIdentityHeader from '@/features/jobs/components/detail/JobIdentityHeader';
import JobStatusDropdown from '@/features/jobs/components/detail/JobStatusDropdown';
import { KNOWN_PIPELINE_OBJECTS } from '@/features/jobs/types';
import ProjectIdentityHeader from '@/features/projects/components/detail/ProjectIdentityHeader';
import ProjectStatusDropdown from '@/features/projects/components/detail/ProjectStatusDropdown';
import { cn } from '@/lib/utils';
import {
  useSetSuperAdminJobEnabledMutation,
  useSuperAdminJobQuery,
  useSuperAdminOrganisationQuery,
  useSuperAdminProjectConnectionsQuery,
  useSuperAdminProjectQuery,
  useUpdateSuperAdminProjectMutation,
} from '@/queries/useSuperAdmin';
import type {
  SuperAdminJobDetail,
  SuperAdminProjectDetail,
  SuperAdminProjectStatus,
} from '@/types/superAdmin';

const ORGANISATION_SECTIONS = [
  { label: 'Overview', path: 'overview', icon: LayoutDashboard },
  { label: 'Members', path: 'members', icon: Users },
  { label: 'Projects', path: 'projects', icon: FolderOpen },
  { label: 'Billing', path: 'billing', icon: CreditCard },
  { label: 'Activity', path: 'activity', icon: Activity },
  { label: 'Support', path: 'support', icon: LifeBuoy },
] as const;

interface SectionLink {
  label: string;
  to: string;
  active: boolean;
  icon?: LucideIcon;
}

const PROJECT_STATUSES: readonly SuperAdminProjectStatus[] = [
  'draft',
  'active',
  'paused',
  'error',
];

function ProjectHeaderStatusControl({
  organisationId,
  projectId,
  project,
}: {
  organisationId: string;
  projectId: string;
  project: SuperAdminProjectDetail;
}) {
  const update = useUpdateSuperAdminProjectMutation(organisationId, projectId);

  const changeStatus = async (status: SuperAdminProjectStatus) => {
    if (status === project.status || update.isPending) return;
    try {
      await update.mutateAsync({ status });
      toast.success(`Project status set to ${status}.`);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Could not update project status. Please try again.',
      );
    }
  };

  return (
    <ProjectStatusDropdown
      current={project.status}
      options={PROJECT_STATUSES}
      onSelect={(status) => void changeStatus(status)}
      disabled={update.isPending}
      align="end"
    />
  );
}

function JobHeaderStatusControl({
  organisationId,
  projectId,
  job,
  project,
}: {
  organisationId: string;
  projectId: string;
  job: SuperAdminJobDetail;
  project: SuperAdminProjectDetail;
}) {
  const connections = useSuperAdminProjectConnectionsQuery(
    organisationId,
    projectId,
  );
  const setEnabled = useSetSuperAdminJobEnabledMutation(
    organisationId,
    projectId,
    job.id,
  );
  const hasConnection = [
    project.sourcePlatformId,
    project.destPlatformId,
  ].every((platform) =>
    connections.data?.some(
      (connection) =>
        connection.platformId === platform &&
        connection.environment === project.activeEnvironment &&
        connection.status === 'connected',
    ),
  );
  const canActivate = Boolean(
    job.fieldMappings?.some((mapping) => mapping.isMatchField) &&
    hasConnection &&
    project.status === 'active',
  );

  const changeEnabled = async () => {
    try {
      await setEnabled.mutateAsync(!job.isEnabled);
      toast.success(
        job.isEnabled ? 'Sync Flow disabled.' : 'Sync Flow enabled.',
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Could not change the job state.',
      );
    }
  };

  return (
    <JobStatusDropdown
      isActive={job.isEnabled}
      canActivate={canActivate}
      hasConnection={hasConnection}
      fieldMappingCount={job.fieldMappings?.length ?? 0}
      toggling={setEnabled.isPending}
      onToggle={() => void changeEnabled()}
      isSyncing={job.isRunning}
      canDeactivate={!job.isRunning}
      align="end"
    />
  );
}

/** One context surface for every level of the selected-organisation route tree. */
export default function OrganisationContextHeader() {
  const { organisationId, projectId, jobId } = useParams<{
    organisationId: string;
    projectId: string;
    jobId: string;
  }>();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const sectionsRef = useRef<HTMLElement>(null);
  const orgQuery = useSuperAdminOrganisationQuery(organisationId);
  const projectQuery = useSuperAdminProjectQuery(
    organisationId ?? '',
    projectId,
  );
  const jobQuery = useSuperAdminJobQuery(
    organisationId ?? '',
    projectId ?? '',
    jobId,
  );

  const org = orgQuery.data;
  const project = projectQuery.data;
  const job = jobQuery.data;
  const level = jobId ? 'job' : projectId ? 'project' : 'organisation';
  const organisationPath = `/super-admin/organisations/${organisationId}`;
  const projectPath = `${organisationPath}/projects/${projectId ?? ''}`;
  const jobPath = `${projectPath}/jobs/${jobId ?? ''}`;
  const projectSection = location.pathname.slice(projectPath.length);
  const requestedProjectTab = searchParams.get('tab');
  const projectTab =
    requestedProjectTab === 'scheduler'
      ? 'scheduler'
      : requestedProjectTab === 'settings' || projectSection.length > 0
        ? 'settings'
        : requestedProjectTab === 'connections'
          ? 'connections'
          : 'sync-rules';
  const pipelineRequired =
    project?.destPlatformId === 'hubspot' &&
    Boolean(job && KNOWN_PIPELINE_OBJECTS.has(job.destObject.toLowerCase()));
  const requestedJobTab = searchParams.get('tab');
  const jobTab =
    requestedJobTab === 'field-mapping' ||
    requestedJobTab === 'run-sync' ||
    requestedJobTab === 'settings' ||
    (requestedJobTab === 'pipeline' && pipelineRequired)
      ? requestedJobTab
      : requestedJobTab === 'run-history'
        ? 'settings'
        : 'overview';

  const jobTabLink = (tab: string) => {
    const params = new URLSearchParams(searchParams);
    params.set('tab', tab);
    if (tab !== 'settings') params.delete('section');
    return `${jobPath}?${params.toString()}`;
  };

  const sections: SectionLink[] =
    level === 'organisation'
      ? ORGANISATION_SECTIONS.map(({ label, path, icon }) => ({
          label,
          to: `${organisationPath}/${path}`,
          icon,
          active:
            location.pathname === `${organisationPath}/${path}` ||
            (path === 'overview' && location.pathname === organisationPath),
        }))
      : level === 'project'
        ? [
            {
              label: 'Connections',
              to: `${projectPath}?tab=connections`,
              active: projectTab === 'connections',
              icon: Plug,
            },
            {
              label: 'Sync Flows',
              to: `${projectPath}?tab=sync-rules`,
              active: projectTab === 'sync-rules',
              icon: Workflow,
            },
            {
              label: 'Scheduler',
              to: `${projectPath}?tab=scheduler`,
              active: projectTab === 'scheduler',
              icon: CalendarClock,
            },
            {
              label: 'Settings',
              to: `${projectPath}?tab=settings`,
              active: projectTab === 'settings',
              icon: Settings,
            },
          ]
        : [
            {
              label: 'Overview',
              to: jobTabLink('overview'),
              active: jobTab === 'overview',
              icon: LayoutDashboard,
            },
            {
              label: 'Field Mapping',
              to: jobTabLink('field-mapping'),
              active: jobTab === 'field-mapping',
              icon: Columns2,
            },
            ...(pipelineRequired
              ? [
                  {
                    label: 'Pipeline',
                    to: jobTabLink('pipeline'),
                    active: jobTab === 'pipeline',
                    icon: GitBranch,
                  },
                ]
              : []),
            {
              label: 'Run Sync',
              to: jobTabLink('run-sync'),
              active: jobTab === 'run-sync',
              icon: Play,
            },
            {
              label: 'Settings',
              to: jobTabLink('settings'),
              active: jobTab === 'settings',
              icon: Settings,
            },
          ];

  const title =
    level === 'job'
      ? (job?.name ?? (jobQuery.isError ? 'Job unavailable' : 'Loading job…'))
      : level === 'project'
        ? (project?.name ??
          (projectQuery.isError ? 'Project unavailable' : 'Loading project…'))
        : (org?.name ??
          (orgQuery.isError
            ? 'Organisation unavailable'
            : 'Loading organisation…'));
  const failedQuery =
    level === 'job' && jobQuery.isError
      ? jobQuery
      : level !== 'organisation' && projectQuery.isError
        ? projectQuery
        : orgQuery.isError
          ? orgQuery
          : null;
  const jobOperationalStatus = job?.isRunning
    ? 'running'
    : job?.scheduleState === 'paused_limit_reached'
      ? 'limit_reached'
      : job?.scheduleState === 'retry_pending'
        ? 'retry_pending'
        : job?.scheduleState === 'paused'
          ? 'schedule_paused'
          : job?.scheduleState === 'held'
            ? 'held'
            : null;

  useEffect(() => {
    const active = sectionsRef.current?.querySelector<HTMLElement>(
      '[aria-current="page"]',
    );
    active?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [location.pathname, location.search, pipelineRequired]);

  if (!organisationId) return null;

  return (
    <section
      data-layout-surface="outer"
      className="bg-card border-border/70 overflow-hidden rounded-3xl border"
      aria-label="Current workspace"
    >
      {level === 'project' ? (
        <TenantAdminVisualContext.Provider value={true}>
          <BadgeAppearanceProvider value="default">
            {project && projectId ? (
              <ProjectIdentityHeader
                name={project.name}
                sourcePlatformId={project.sourcePlatformId}
                destPlatformId={project.destPlatformId}
                syncMode={project.syncMode}
                activeEnvironment={project.activeEnvironment ?? null}
                subtitle={
                  project.createdAt
                    ? `Created ${format(new Date(project.createdAt), 'MMM d, yyyy')}`
                    : ''
                }
                syncStatus={
                  project.lastSyncedAt
                    ? `Last synced ${formatDistanceToNow(new Date(project.lastSyncedAt), { addSuffix: true })}`
                    : 'Not synced yet'
                }
                statusControl={
                  <ProjectHeaderStatusControl
                    organisationId={organisationId}
                    projectId={projectId}
                    project={project}
                  />
                }
                action={
                  failedQuery ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void failedQuery.refetch()}
                    >
                      Retry
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-4">
                  <div className="bg-primary/10 text-primary flex size-12 shrink-0 items-center justify-center rounded-2xl">
                    <FolderOpen className="size-6" aria-hidden="true" />
                  </div>
                  <HeadingPair
                    level="h1"
                    title={title}
                    subtitle="Project in this organisation"
                  />
                </div>
                {failedQuery && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void failedQuery.refetch()}
                  >
                    Retry
                  </Button>
                )}
              </div>
            )}
          </BadgeAppearanceProvider>
        </TenantAdminVisualContext.Provider>
      ) : level === 'job' ? (
        <TenantAdminVisualContext.Provider value={true}>
          <BadgeAppearanceProvider value="default">
            {job && project && projectId ? (
              <JobIdentityHeader
                name={job.name}
                projectName={project.name}
                sourcePlatformId={project.sourcePlatformId}
                destPlatformId={project.destPlatformId}
                sourceObject={job.sourceObject}
                destObject={job.destObject}
                syncDirection={job.syncDirection}
                lastSyncedAt={job.lastSyncedAt}
                activeEnvironment={project.activeEnvironment}
                operationalStatus={jobOperationalStatus}
                statusControl={
                  <JobHeaderStatusControl
                    organisationId={organisationId}
                    projectId={projectId}
                    job={job}
                    project={project}
                  />
                }
                action={
                  failedQuery ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void failedQuery.refetch()}
                    >
                      Retry
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-4">
                  <div className="bg-primary/10 text-primary flex size-12 shrink-0 items-center justify-center rounded-2xl">
                    <Workflow className="size-6" aria-hidden="true" />
                  </div>
                  <HeadingPair
                    level="h1"
                    title={title}
                    subtitle="Sync flow in this project"
                  />
                </div>
                {failedQuery && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void failedQuery.refetch()}
                  >
                    Retry
                  </Button>
                )}
              </div>
            )}
          </BadgeAppearanceProvider>
        </TenantAdminVisualContext.Provider>
      ) : (
        <div className="px-4 py-4 sm:px-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3 sm:gap-4">
              <div className="bg-primary/10 text-primary flex size-11 shrink-0 items-center justify-center rounded-2xl sm:size-12">
                <Building2 className="size-6" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="font-heading min-w-0 text-xl leading-tight font-bold tracking-tight wrap-break-word sm:text-2xl">
                  {title}
                </h1>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:justify-end">
              {org && (
                <BadgeAppearanceProvider value="default">
                  <StatusBadge
                    status={org.status}
                    label={org.status}
                    tone={
                      org.status === 'pending'
                        ? 'info'
                        : getStatusTone(org.status)
                    }
                    size="md"
                    className="h-8 gap-2 px-3 text-sm font-medium capitalize"
                  />
                  {org.syncHealth?.isWorkHeld && (
                    <StatusBadge
                      status="held"
                      tone="warning"
                      label={`Work Held (${org.syncHealth.heldJobs})`}
                      size="md"
                      className="h-8 gap-2 px-3 text-sm font-medium"
                    />
                  )}
                  {org.paymentHoldActive && (
                    <StatusBadge
                      status="danger"
                      tone="danger"
                      label="Payment Hold"
                      size="md"
                      className="h-8 gap-2 px-3 text-sm font-medium"
                    />
                  )}
                </BadgeAppearanceProvider>
              )}
              {failedQuery && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void failedQuery.refetch()}
                >
                  Retry
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      <nav
        ref={sectionsRef}
        aria-label={`${level === 'job' ? 'Sync flow' : level === 'project' ? 'Project' : 'Organisation'} sections`}
        className="[scrollbar-width:none] overflow-x-auto px-3 sm:px-4 [&::-webkit-scrollbar]:hidden"
      >
        <div className="flex min-w-max items-end gap-3 sm:gap-4">
          {sections.map((section) => {
            const Icon = section.icon;
            return (
              <Link
                key={section.label}
                to={section.to}
                aria-current={section.active ? 'page' : undefined}
                className={cn(
                  'text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex min-h-10 items-center justify-center gap-1.5 border-b-[3px] border-transparent px-1.5 pt-2 pb-1.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none',
                  section.active &&
                    'text-foreground border-[var(--brand-orange)] font-semibold',
                )}
              >
                {Icon && <Icon className="size-4" aria-hidden="true" />}
                {section.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </section>
  );
}
