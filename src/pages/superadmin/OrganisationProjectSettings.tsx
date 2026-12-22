import {
  Activity,
  Archive,
  BriefcaseBusiness,
  Building2,
  Clock3,
  Database,
  ExternalLink,
  Layers3,
  Link2,
  Settings2,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import LifecycleConfirmDialog from './lifecycle/LifecycleConfirmDialog';

import type { ProjectArchiveImpact } from '@/api/projects';
import { superAdminOperationsApi } from '@/api/superAdminOperations';
import { PlatformIcon } from '@/components/platform';
import HeadingPair from '@/components/shared/HeadingPair';
import StatusBadge from '@/components/shared/StatusBadge';
import { TenantAdminVisualContext } from '@/components/shared/TenantAdminVisualContext';
import { Badge, BadgeAppearanceProvider } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import ProjectSettingsNavigation from '@/features/projects/components/detail/ProjectSettingsNavigation';
import { useUpdateSuperAdminProjectMutation } from '@/queries/useSuperAdmin';
import type {
  SuperAdminJobListItem,
  SuperAdminProjectDetail,
} from '@/types/superAdmin';

const Associations = lazy(() =>
  import('./associations/OrganisationProjectAssociationsPage').then(
    (module) => ({
      default: module.OrganisationProjectAssociationsPanel,
    }),
  ),
);
const Migration = lazy(() =>
  import('./migration/OrganisationProjectMigrationPage').then((module) => ({
    default: module.OrganisationProjectMigrationPanel,
  })),
);
const ProjectActivity = lazy(
  () => import('./projects/OrganisationProjectActivitySection'),
);

type Section = 'general' | 'associations' | 'environments' | 'activity';
const SECTIONS: {
  id: Section;
  label: string;
  description: string;
  icon: typeof Settings2;
  group?: 'activity';
}[] = [
  {
    id: 'general',
    label: 'General',
    description: 'Project identity, fixed integration context, and support controls.',
    icon: Settings2,
  },
  {
    id: 'associations',
    label: 'Associations',
    description: 'Create and monitor relationships between synced records.',
    icon: Link2,
  },
  {
    id: 'environments',
    label: 'Environments',
    description: 'Choose where syncs run and transfer configuration safely.',
    icon: Layers3,
  },
  {
    id: 'activity',
    label: 'Sync Activity',
    description:
      'Complete history of sync executions, record outcomes, and timings across this project.',
    icon: Activity,
    group: 'activity',
  },
];

function getActiveSection(params: URLSearchParams): Section {
  const requested = params.get('section');
  if (!requested) return 'general';
  const first = requested.split(',')[0];
  if (
    first === 'associations' ||
    first === 'environments' ||
    first === 'activity' ||
    first === 'general'
  ) {
    return first;
  }
  return 'general';
}

function GeneralSettings({
  organisationId,
  organisationName,
  environmentsHref,
  project,
  jobs = [],
  onHold,
  onResume,
  operationPending,
}: {
  organisationId: string;
  organisationName: string;
  environmentsHref: string;
  project: SuperAdminProjectDetail;
  jobs?: SuperAdminJobListItem[];
  onHold: () => void;
  onResume: () => void;
  operationPending: boolean;
}) {
  const navigate = useNavigate();
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description ?? '');
  const [archiveImpact, setArchiveImpact] =
    useState<ProjectArchiveImpact | null>(null);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archivePending, setArchivePending] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const update = useUpdateSuperAdminProjectMutation(organisationId, project.id);

  const heldCount = jobs.filter(
    (j) => j.scheduleState?.toLowerCase() === 'held',
  ).length;

  const activeCount = jobs.filter(
    (j) => j.scheduleState?.toLowerCase() === 'active',
  ).length;

  const pausedCount = jobs.filter(
    (j) => j.scheduleState?.toLowerCase() === 'paused',
  ).length;

  useEffect(() => {
    setName(project.name);
    setDescription(project.description ?? '');
  }, [project.id, project.name, project.description]);

  useEffect(() => {
    setArchiveImpact(null);
    setArchiveError(null);
    setArchiveOpen(false);
  }, [project.id, project.name]);

  const changed =
    name.trim() !== project.name || description !== (project.description ?? '');
  const validName = name.trim().length >= 2 && name.trim().length <= 100;
  const validDescription = description.length <= 500;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!validName || !validDescription || !changed) return;
    try {
      await update.mutateAsync({ name: name.trim(), description });
      toast.success('Project updated.');
    } catch {
      toast.error('Could not update the project.');
    }
  };

  const reviewArchive = async () => {
    setArchiveLoading(true);
    setArchiveError(null);
    try {
      setArchiveImpact(
        await superAdminOperationsApi.getProjectArchiveImpact(
          organisationId,
          project.id,
        ),
      );
    } catch {
      setArchiveError('Could not load the project archive impact.');
    } finally {
      setArchiveLoading(false);
    }
  };

  const archive = async ({ reason }: { reason: string }) => {
    if (!archiveImpact || archivePending) return;
    setArchivePending(true);
    setArchiveError(null);
    try {
      await superAdminOperationsApi.archiveProject(
        organisationId,
        project.id,
        project.name,
        reason,
      );
      toast.success('Project archived.');
      navigate(`/super-admin/organisations/${organisationId}/projects`);
    } catch (error) {
      const response = error as { response?: { data?: { message?: string } } };
      setArchiveError(
        response.response?.data?.message ?? 'Could not archive this project.',
      );
    } finally {
      setArchivePending(false);
    }
  };

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-12">
      <div className="min-w-0 xl:col-span-7">
        <Card className="h-full gap-0 border py-0">
          <CardHeader className="gap-0 px-4 py-3">
            <CardTitle>Project information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 px-4 pb-4">
            <form onSubmit={save} className="space-y-4">
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="sa-project-name">
                    Project Name <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="sa-project-name"
                    value={name}
                    maxLength={100}
                    onChange={(event) => setName(event.target.value)}
                  />
                  {!validName && (
                    <p className="text-destructive text-xs" role="alert">
                      Project name must be between 2 and 100 characters.
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sa-project-description">Description</Label>
                  <Textarea
                    id="sa-project-description"
                    rows={2}
                    placeholder="Optional notes about this integration."
                    value={description}
                    maxLength={500}
                    onChange={(event) => setDescription(event.target.value)}
                  />
                </div>
              </div>
              {update.isError && (
                <p role="alert" className="text-destructive text-sm">
                  The project could not be saved. Check its details and try
                  again.
                </p>
              )}
              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={
                    !changed ||
                    !validName ||
                    !validDescription ||
                    update.isPending
                  }
                >
                  {update.isPending ? 'Saving…' : 'Save changes'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      <div className="min-w-0 xl:col-span-5">
        <Card className="h-full gap-0 border py-0">
          <CardHeader className="gap-0 px-4 py-3">
            <CardTitle>Project context</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 px-4 pb-4">
            <dl className="grid gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-1">
                <dt className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                  Organization
                </dt>
                <dd>
                  <div className="flex min-w-0 items-center gap-2">
                    <Building2
                      className="text-muted-foreground size-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate font-medium">
                      {organisationName}
                    </span>
                  </div>
                </dd>
              </div>

              <div className="min-w-0 space-y-1">
                <dt className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                  Sync direction
                </dt>
                <dd>
                  <StatusBadge
                    status={project.syncMode ?? 'unrestricted'}
                    size="sm"
                  />
                </dd>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <dt className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                  Active environment
                </dt>
                <dd className="flex flex-wrap items-center justify-between gap-2">
                  {project.activeEnvironment ? (
                    <StatusBadge status={project.activeEnvironment} size="sm" />
                  ) : (
                    <span className="text-muted-foreground text-sm">
                      Not activated
                    </span>
                  )}
                  <Button asChild variant="ghost" size="sm">
                    <Link to={environmentsHref}>
                      View environments
                      <ExternalLink aria-hidden="true" />
                    </Link>
                  </Button>
                </dd>
              </div>
            </dl>

            <div className="space-y-1.5">
              <p className="text-sm font-semibold">Integration platforms</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="bg-muted/50 min-w-0 space-y-1.5 rounded-2xl p-2.5">
                  <p className="text-muted-foreground text-xs">Source</p>
                  {project.sourcePlatformId ? (
                    <div className="flex flex-col items-start gap-2">
                      <PlatformIcon
                        platformId={project.sourcePlatformId}
                        variant="avatar"
                        size="lg"
                      />
                      <PlatformIcon
                        platformId={project.sourcePlatformId}
                        variant="text"
                        size="md"
                        className="text-sm font-medium"
                      />
                    </div>
                  ) : (
                    <p className="text-sm font-medium">Not selected yet</p>
                  )}
                </div>
                <div className="bg-muted/50 min-w-0 space-y-1.5 rounded-2xl p-2.5">
                  <p className="text-muted-foreground text-xs">Destination</p>
                  <div className="flex flex-col items-start gap-2">
                    <PlatformIcon
                      platformId={project.destPlatformId}
                      variant="avatar"
                      size="lg"
                    />
                    <PlatformIcon
                      platformId={project.destPlatformId}
                      variant="text"
                      size="md"
                      className="text-sm font-medium"
                    />
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="min-w-0 xl:col-span-12">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Support operations</CardTitle>
                <CardDescription>
                  Hold active flows or resume flows held by a platform operator.
                  Customer-paused flows remain paused.
                </CardDescription>
              </div>

              {heldCount > 0 ? (
                <StatusBadge
                  status="held"
                  tone="warning"
                  label={`${heldCount} ${heldCount === 1 ? 'Flow' : 'Flows'} Held by Admin`}
                  size="sm"
                />
              ) : activeCount > 0 ? (
                <StatusBadge
                  status="active"
                  tone="success"
                  label="All Flows Active"
                  size="sm"
                />
              ) : (
                <Badge variant="secondary" size="sm">
                  {jobs.length === 0
                    ? 'No Flows Configured'
                    : 'All Flows Paused'}
                </Badge>
              )}
            </div>
          </CardHeader>

          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                size="sm"
                variant="outline"
                onClick={onHold}
                disabled={operationPending || activeCount === 0}
              >
                Hold active flows
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={onResume}
                disabled={operationPending || heldCount === 0}
              >
                Resume held flows
              </Button>
            </div>

            <p className="text-muted-foreground text-xs">
              {heldCount > 0
                ? `${heldCount} of ${jobs.length} flow${jobs.length === 1 ? '' : 's'} suspended by platform hold. ${activeCount} active${pausedCount > 0 ? `, ${pausedCount} customer-paused` : ''}.`
                : activeCount > 0
                  ? `${activeCount} active flow${activeCount === 1 ? '' : 's'} scheduled.${pausedCount > 0 ? ` ${pausedCount} customer-paused.` : ''}`
                  : jobs.length === 0
                    ? 'No flows currently configured in this project.'
                    : `All ${jobs.length} flows are currently paused by the customer.`}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="min-w-0 xl:col-span-12">
        <Card className="border-destructive/30">
          <CardHeader className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
            <div>
              <CardTitle className="text-destructive">Archive project</CardTitle>
              <CardDescription>
                Review active work and affected records before archiving.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2 sm:justify-end">
              <Button
                size="sm"
                variant="outline"
                onClick={() => void reviewArchive()}
                disabled={archiveLoading}
              >
                {archiveLoading
                  ? 'Checking…'
                  : archiveImpact
                    ? 'Refresh impact'
                    : 'Review impact'}
              </Button>
            </div>
          </CardHeader>
          {(archiveImpact || archiveError) && (
            <CardContent className="space-y-4 text-sm">
              {archiveError && (
                <p role="alert" className="text-destructive">
                  {archiveError}
                </p>
              )}
              {archiveImpact && (
                <>
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <div className="bg-muted/50 rounded-2xl px-3 py-2.5">
                      <div className="text-muted-foreground flex items-center gap-2 text-xs">
                        <BriefcaseBusiness className="size-3.5" /> Jobs
                      </div>
                      <p className="mt-1 text-xl font-semibold tabular-nums">
                        {archiveImpact.affected.jobs}
                      </p>
                    </div>
                    <div className="bg-muted/50 rounded-2xl px-3 py-2.5">
                      <div className="text-muted-foreground flex items-center gap-2 text-xs">
                        <Clock3 className="size-3.5" /> Scheduled
                      </div>
                      <p className="mt-1 text-xl font-semibold tabular-nums">
                        {archiveImpact.affected.scheduledJobs}
                      </p>
                    </div>
                    <div className="bg-muted/50 rounded-2xl px-3 py-2.5">
                      <div className="text-muted-foreground flex items-center gap-2 text-xs">
                        <Link2 className="size-3.5" /> Connections
                      </div>
                      <p className="mt-1 text-xl font-semibold tabular-nums">
                        {archiveImpact.affected.connections}
                      </p>
                    </div>
                    <div className="bg-muted/50 rounded-2xl px-3 py-2.5">
                      <div className="text-muted-foreground flex items-center gap-2 text-xs">
                        <Database className="size-3.5" /> Prior runs
                      </div>
                      <p className="mt-1 text-xl font-semibold tabular-nums">
                        {archiveImpact.affected.runHistory}
                      </p>
                    </div>
                  </div>
                  <p className="text-muted-foreground text-xs">
                    {archiveImpact.affected.jobs} jobs ·{' '}
                    {archiveImpact.affected.scheduledJobs} scheduled ·{' '}
                    {archiveImpact.affected.connections} connections ·{' '}
                    {archiveImpact.affected.runHistory} prior runs
                  </p>
                  <p
                    className={
                      archiveImpact.canArchive
                        ? 'text-muted-foreground'
                        : 'text-destructive'
                    }
                  >
                    {archiveImpact.canArchive
                      ? 'No active work blocks archive. Jobs, schedules, and inbound webhooks will be disabled; configuration and history remain stored.'
                      : `Archive blocked: ${archiveImpact.blockers.queuedSyncs} queued syncs, ${archiveImpact.blockers.runningSyncs} running syncs, ${archiveImpact.blockers.activePriorityCycles} active priority cycles.`}
                  </p>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={!archiveImpact.canArchive}
                    onClick={() => setArchiveOpen(true)}
                  >
                    <Archive className="size-4" aria-hidden /> Archive project
                  </Button>
                </>
              )}
            </CardContent>
          )}
        </Card>
      </div>

      <LifecycleConfirmDialog
        open={archiveOpen}
        onOpenChange={(open) => {
          if (!archivePending) setArchiveOpen(open);
        }}
        title={`Archive ${project.name}`}
        description="This project will disappear from the active workspace. Its configuration and run history remain stored."
        bodyWarning="Jobs, schedules, and inbound webhooks will be disabled. Restore is not currently available."
        actionLabel="Archive project"
        tone="danger"
        organisationName={project.name}
        requiresNameConfirm
        caseSensitiveNameConfirm
        minReasonLength={10}
        reasonPlaceholder="Why is this project being archived?"
        isSubmitting={archivePending}
        errorMessage={archiveError}
        onSubmit={(values) => void archive(values)}
      />
    </div>
  );
}

export default function OrganisationProjectSettings({
  organisationId,
  organisationName,
  project,
  jobs = [],
  onHold,
  onResume,
  operationPending,
}: {
  organisationId: string;
  organisationName: string;
  project: SuperAdminProjectDetail;
  jobs?: SuperAdminJobListItem[];
  onHold: () => void;
  onResume: () => void;
  operationPending: boolean;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeSection = getActiveSection(searchParams);

  const handleSectionChange = (sectionId: Section) => {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set('tab', 'settings');
      next.set('section', sectionId);
      return next;
    });
  };

  const sectionHref = (sectionId: Section) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', 'settings');
    next.set('section', sectionId);
    return `?${next.toString()}`;
  };

  const activeSectionDef =
    SECTIONS.find((section) => section.id === activeSection) ?? SECTIONS[0];

  const sectionContent = (
    <Suspense fallback={<Skeleton className="h-48 w-full" />}>
      {activeSection === 'general' && (
        <GeneralSettings
          organisationId={organisationId}
          organisationName={organisationName}
          environmentsHref={sectionHref('environments')}
          project={project}
          jobs={jobs}
          onHold={onHold}
          onResume={onResume}
          operationPending={operationPending}
        />
      )}

      {activeSection === 'associations' && (
        <Associations organisationId={organisationId} projectId={project.id} />
      )}

      {activeSection === 'environments' && (
        <Migration
          organisationId={organisationId}
          projectId={project.id}
          organisationName={organisationName}
        />
      )}

      {activeSection === 'activity' && (
        <ProjectActivity
          organisationId={organisationId}
          project={project}
          jobs={jobs}
        />
      )}
    </Suspense>
  );

  return (
    <TenantAdminVisualContext.Provider value={true}>
      <BadgeAppearanceProvider value="default">
        <div
          className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[250px_minmax(0,1fr)]"
          role="region"
          aria-label="Project settings"
        >
          <ProjectSettingsNavigation
            activeId={activeSection}
            items={SECTIONS.map((section) => ({
              id: section.id,
              label: section.label,
              icon: section.icon,
              groupLabel: section.group === 'activity' ? 'Activity' : undefined,
            }))}
            onSelect={(id) => handleSectionChange(id as Section)}
            renderLink={(item, children) => (
              <Link
                to={sectionHref(item.id as Section)}
                aria-current={item.id === activeSection ? 'page' : undefined}
              >
                {children}
              </Link>
            )}
          />

          <div className="min-w-0" aria-label="Project settings content">
            {activeSection === 'associations' ||
            activeSection === 'environments' ||
            activeSection === 'activity' ? (
              <section
                className="min-w-0"
                aria-label={`${activeSectionDef.label} settings`}
              >
                {sectionContent}
              </section>
            ) : (
              <div
                className="min-w-0 space-y-4"
                aria-labelledby="project-settings-section-title"
              >
                <div className="flex flex-col gap-3 px-1 sm:flex-row sm:items-center sm:justify-between">
                  <HeadingPair
                    titleId="project-settings-section-title"
                    title={activeSectionDef.label}
                    subtitle={activeSectionDef.description}
                  />
                </div>

                <div>{sectionContent}</div>
              </div>
            )}
          </div>
        </div>
      </BadgeAppearanceProvider>
    </TenantAdminVisualContext.Provider>
  );
}
