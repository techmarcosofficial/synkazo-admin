import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Database,
  ExternalLink,
  PlugZap,
  RefreshCw,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import LifecycleConfirmDialog from '../lifecycle/LifecycleConfirmDialog';

import type { MigrationDiff, MigrationDiffItem } from '@/api/migration';
import { superAdminMigrationApi } from '@/api/superAdminMigration';
import ConnectionEnvDropdown from '@/components/connections/ConnectionEnvToggle';
import MigrationHistoryCard from '@/components/migration/MigrationHistoryCard';
import {
  filterMigrationItems,
  migrationCounts,
  migrationGroups,
  type MigrationFilter,
  type MigrationGroup,
} from '@/components/migration/migrationModel';
import { PlatformIcon } from '@/components/platform';
import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import HeadingPair from '@/components/shared/HeadingPair';
import ListRow from '@/components/shared/list/ListRow';
import SkeletonList from '@/components/shared/skeletons/SkeletonList';
import StatusBadge from '@/components/shared/StatusBadge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge, BadgeAppearanceProvider } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { environmentLabel } from '@/lib/environmentLabel';
import { showToast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import {
  useActivateSuperAdminProjectEnvironmentMutation,
  useRunSuperAdminMigrationMutation,
  useSuperAdminMigrationDiffQuery,
  useSuperAdminMigrationRunItemsQuery,
  useSuperAdminMigrationRunsQuery,
  useSuperAdminProjectConnectionsQuery,
  useSuperAdminProjectQuery,
} from '@/queries/useSuperAdmin';
import type {
  SuperAdminConnectionEnvironment,
  SuperAdminMigrationRun,
  SuperAdminProjectConnection,
} from '@/types';

function extractErrorMessage(err: unknown): string {
  const e = err as { response?: { data?: { message?: string } } };
  return e?.response?.data?.message ?? 'The request failed. Try again.';
}

function envConnection(
  connections: SuperAdminProjectConnection[],
  environment: SuperAdminConnectionEnvironment,
  type: 'source' | 'destination',
) {
  const matches = connections.filter(
    (c) => (c.environment ?? 'production') === environment && c.connectionType === type,
  );
  return matches.find((c) => c.status === 'connected') ?? matches[0];
}

function envReadiness(
  connections: SuperAdminProjectConnection[],
  environment: SuperAdminConnectionEnvironment,
) {
  const source = envConnection(connections, environment, 'source');
  const destination = envConnection(connections, environment, 'destination');
  return {
    source,
    destination,
    ready:
      source?.status === 'connected' && destination?.status === 'connected',
  };
}

function ConnectionBox({
  label,
  platformId,
  connection,
}: {
  label: string;
  platformId: string | null | undefined;
  connection: SuperAdminProjectConnection | undefined;
}) {
  return (
    <div className="bg-card flex h-auto min-h-20 items-center justify-between gap-3 rounded-2xl border px-3 py-1.5">
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <p className="text-muted-foreground text-[10px] font-medium tracking-wider uppercase">
          {label}
        </p>
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
          {platformId ? (
            <PlatformIcon
              platformId={platformId}
              variant="icon-text"
              size="sm"
              className="max-w-full min-w-0 text-xs font-medium"
            />
          ) : (
            <span className="text-muted-foreground text-xs font-medium">
              Not selected
            </span>
          )}
          {connection?.accountName && (
            <span className="text-muted-foreground truncate text-xs">
              ({connection.accountName})
            </span>
          )}
        </div>
      </div>
      <StatusBadge status={connection?.status ?? 'disconnected'} size="sm" />
    </div>
  );
}

function MetricTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: 'success' | 'warning' | 'danger';
}) {
  return (
    <div className="bg-muted/50 rounded-2xl px-3 py-2.5">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p
        className={cn(
          'mt-1 text-xl font-semibold tabular-nums',
          tone === 'success' && 'text-success',
          tone === 'warning' && 'text-warning',
          tone === 'danger' && 'text-destructive',
        )}
      >
        {value}
      </p>
    </div>
  );
}

function GroupSection({
  group,
  filter,
  selected,
  onToggle,
  onToggleAll,
}: {
  group: MigrationGroup;
  filter: MigrationFilter;
  selected: Set<string>;
  onToggle: (key: string) => void;
  onToggleAll: (items: MigrationDiffItem[]) => void;
}) {
  const [open, setOpen] = useState(true);
  const items = filterMigrationItems(group.items, filter, selected);
  if (items.length === 0) return null;

  const selectable = items.filter((item) => item.status === 'missing');
  const selectedCount = selectable.filter((item) =>
    selected.has(item.identityKey),
  ).length;
  const checked: boolean | 'indeterminate' =
    selectedCount === 0
      ? false
      : selectedCount === selectable.length
        ? true
        : 'indeterminate';
  const Icon = group.icon;

  return (
    <div className="overflow-hidden rounded-2xl border">
      <div className="bg-muted/50 flex items-center gap-3 px-4 py-3">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="-ml-2"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-label={`${open ? 'Collapse' : 'Expand'} ${group.title}`}
        >
          {open ? <ChevronDown /> : <ChevronRight />}
        </Button>
        <Icon className="text-muted-foreground size-4" />
        <button
          type="button"
          className="min-w-0 flex-1 text-left text-sm font-semibold"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
        >
          {group.title}
        </button>
        <Badge variant="secondary">{items.length}</Badge>
        {selectable.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground hidden text-xs sm:inline">
              {selectedCount}/{selectable.length} selected
            </span>
            <Checkbox
              checked={checked}
              onCheckedChange={() => onToggleAll(selectable)}
              aria-label={`Select all missing ${group.title}`}
            />
          </div>
        )}
      </div>

      {open && (
        <div className="divide-y">
          {items.map((item) => (
            <ListRow
              key={item.identityKey}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 px-4 py-3"
            >
              {item.status === 'missing' ? (
                <Checkbox
                  className="mt-0.5"
                  checked={selected.has(item.identityKey)}
                  onCheckedChange={() => onToggle(item.identityKey)}
                  aria-label={`Select ${item.displayName}`}
                />
              ) : item.status === 'conflict' ? (
                <AlertCircle className="text-destructive mt-0.5 size-4" />
              ) : (
                <Check className="text-success mt-0.5 size-4" />
              )}
              <div className="min-w-0">
                <p className="truncate font-mono text-sm">{item.displayName}</p>
                {item.objectType && (
                  <p className="text-muted-foreground mt-0.5 truncate text-xs">
                    {item.objectType}
                  </p>
                )}
                {item.conflictReason && (
                  <p className="text-destructive mt-1 text-xs">
                    {item.conflictReason}
                  </p>
                )}
              </div>
              <StatusBadge status={item.status} size="xs" />
            </ListRow>
          ))}
        </div>
      )}
    </div>
  );
}

export default function OrganisationProjectMigrationPage() {
  const { organisationId, projectId } = useParams<{
    organisationId: string;
    projectId: string;
  }>();
  if (!organisationId || !projectId) {
    return (
      <EmptyState
        icon={Database}
        title="Missing route parameters"
        description="Both organisation and project ids are required."
      />
    );
  }
  return (
    <OrganisationProjectMigrationPanel
      organisationId={organisationId}
      projectId={projectId}
    />
  );
}

export function OrganisationProjectMigrationPanel({
  organisationId,
  projectId,
  organisationName = '',
}: {
  organisationId: string;
  projectId: string;
  organisationName?: string;
}) {
  const navigate = useNavigate();
  const projectQuery = useSuperAdminProjectQuery(organisationId, projectId);
  const connectionsQuery = useSuperAdminProjectConnectionsQuery(
    organisationId,
    projectId,
  );
  const activate = useActivateSuperAdminProjectEnvironmentMutation(
    organisationId,
    projectId,
  );
  const [activationTarget, setActivationTarget] =
    useState<SuperAdminConnectionEnvironment | null>(null);

  const [reversed, setReversed] = useState(false);
  const [filter, setFilter] = useState<MigrationFilter>('all');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [latestRunId, setLatestRunId] = useState<string | undefined>(undefined);

  const from: SuperAdminConnectionEnvironment = reversed
    ? 'production'
    : 'sandbox';
  const to: SuperAdminConnectionEnvironment = reversed
    ? 'sandbox'
    : 'production';
  const fromLabel = reversed ? 'Live' : 'Test';
  const toLabel = reversed ? 'Test' : 'Live';

  const connections = connectionsQuery.data ?? [];
  const readiness = {
    sandbox: envReadiness(connections, 'sandbox'),
    production: envReadiness(connections, 'production'),
  };
  const isProductionReady = readiness.production.ready;

  const diffQuery = useSuperAdminMigrationDiffQuery(
    organisationId,
    projectId,
    from,
    to,
  );
  const runsQuery = useSuperAdminMigrationRunsQuery(organisationId, projectId);
  // Keep run items query hook unused if MigrationHistoryCard handles expansion, or keep imported type clean
  void useSuperAdminMigrationRunItemsQuery;

  const runMutation = useRunSuperAdminMigrationMutation(
    organisationId,
    projectId,
  );

  useEffect(() => {
    setSelected(new Set());
  }, [from, to, diffQuery.dataUpdatedAt]);

  const diff: MigrationDiff | null = useMemo(
    () => (diffQuery.data ? (diffQuery.data as MigrationDiff) : null),
    [diffQuery.data],
  );
  const groups = useMemo(() => migrationGroups(diff), [diff]);
  const counts = useMemo(
    () => migrationCounts(groups, selected),
    [groups, selected],
  );
  const visibleCount = counts[filter];

  const toggle = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleGroupAll = (items: MigrationDiffItem[]) => {
    setSelected((prev) => {
      const next = new Set(prev);
      const allSelected =
        items.length > 0 && items.every((i) => next.has(i.identityKey));
      for (const item of items) {
        if (allSelected) next.delete(item.identityKey);
        else next.add(item.identityKey);
      }
      return next;
    });
  };

  const submitRun = ({ reason }: { reason: string }) => {
    runMutation.mutate(
      {
        selectedKeys: Array.from(selected),
        from,
        to,
        reason,
      },
      {
        onSuccess: (run: SuperAdminMigrationRun) => {
          showToast.success('Migration run queued.');
          setLatestRunId(run.id);
          setConfirmOpen(false);
          setSelected(new Set());
        },
      },
    );
  };

  const project = projectQuery.data;
  const activeEnvironment = project?.activeEnvironment ?? null;
  const goToConnections = () =>
    navigate(
      `/super-admin/organisations/${organisationId}/projects/${projectId}?tab=connections`,
    );

  const envHasAnyConnected = (env: string) =>
    connections.some(
      (c) => (c.environment ?? 'production') === env && c.status === 'connected',
    );
  const envFullyConnected = (env: string) =>
    env === 'sandbox' ? readiness.sandbox.ready : readiness.production.ready;

  const requestActivation = (env: SuperAdminConnectionEnvironment) => {
    if (env === activeEnvironment) return;
    activate.reset();
    setActivationTarget(env);
  };

  const sourceConnected = reversed
    ? diff?.productionConnected
    : diff?.sandboxConnected;
  const targetConnected = reversed
    ? diff?.sandboxConnected
    : diff?.productionConnected;

  return (
    <BadgeAppearanceProvider value="default">
      <div className="min-w-0 space-y-6">
        <div
          className="min-w-0 space-y-4"
          aria-labelledby="sa-environments-section-title"
        >
          <div className="flex flex-col gap-3 px-1 sm:flex-row sm:items-center sm:justify-between">
            <HeadingPair
              titleId="sa-environments-section-title"
              title="Environments"
              subtitle="Choose where syncs run and transfer configuration safely."
            />
            {project && (
              <div className="shrink-0">
                <ConnectionEnvDropdown
                  activeEnv={activeEnvironment ?? 'sandbox'}
                  onChange={(env) =>
                    requestActivation(env as SuperAdminConnectionEnvironment)
                  }
                  projectActiveEnv={activeEnvironment}
                  envHasAnyConnected={envHasAnyConnected}
                  envFullyConnected={envFullyConnected}
                  label="Active environment:"
                />
              </div>
            )}
          </div>

          {projectQuery.isLoading || connectionsQuery.isLoading ? (
            <SkeletonList count={2} />
          ) : projectQuery.isError || connectionsQuery.isError ? (
            <ErrorState
              title="Could not load environment status"
              description={extractErrorMessage(
                projectQuery.error ?? connectionsQuery.error,
              )}
              onRetry={() => {
                void projectQuery.refetch();
                void connectionsQuery.refetch();
              }}
            />
          ) : (
            <Card className="bg-card gap-0 rounded-3xl border py-0">
              <CardHeader className="bg-card border-b px-4 py-3.5 sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle>Active sync environment</CardTitle>
                    {activeEnvironment ? (
                      <StatusBadge
                        status={activeEnvironment}
                        label={environmentLabel(activeEnvironment)}
                        size="sm"
                      />
                    ) : (
                      <Badge variant="outline">Not activated</Badge>
                    )}
                  </div>
                </div>
                <p className="text-muted-foreground mt-0.5 text-xs">
                  <span className="text-foreground font-medium">
                    {activeEnvironment
                      ? `${environmentLabel(activeEnvironment)} is active`
                      : 'No environment active'}
                  </span>
                  {project?.environmentActivatedAt && (
                    <span>
                      {' '}
                      · Activated{' '}
                      {new Date(
                        project.environmentActivatedAt,
                      ).toLocaleDateString()}
                    </span>
                  )}
                  . Both source and destination platforms must be connected
                  before an environment can run syncs.
                </p>
              </CardHeader>

              <div className="divide-border bg-muted/40 grid grid-cols-1 divide-y overflow-hidden md:grid-cols-2 md:divide-x md:divide-y-0">
                <div className="flex flex-col justify-between gap-2.5 p-3 sm:p-3.5">
                  <div className="space-y-2">
                    <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold">Test</span>
                        {activeEnvironment === 'sandbox' && (
                          <Badge variant="default" size="xs">
                            Active
                          </Badge>
                        )}
                        <StatusBadge
                          status={
                            readiness.sandbox.ready
                              ? 'connected'
                              : 'disconnected'
                          }
                          label={
                            readiness.sandbox.ready
                              ? 'Pair Connected'
                              : 'Incomplete Pair'
                          }
                          size="sm"
                        />
                      </div>
                      {activeEnvironment === 'sandbox' ? (
                        <div className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
                          <CheckCircle2 className="text-success size-3.5 shrink-0" />
                          <span>Syncs running</span>
                        </div>
                      ) : readiness.sandbox.ready ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => requestActivation('sandbox')}
                          disabled={activate.isPending}
                          className="h-7 gap-1 text-xs"
                        >
                          <ArrowRight className="size-3" />
                          Switch to Test
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={goToConnections}
                          className="h-7 gap-1 text-xs"
                        >
                          Configure Test
                          <ExternalLink className="size-3" />
                        </Button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <ConnectionBox
                        label="Source platform"
                        platformId={project?.sourcePlatformId}
                        connection={readiness.sandbox.source}
                      />
                      <ConnectionBox
                        label="Destination platform"
                        platformId={project?.destPlatformId}
                        connection={readiness.sandbox.destination}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-col justify-between gap-2.5 p-3 sm:p-3.5">
                  <div className="space-y-2">
                    <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold">Live</span>
                        {activeEnvironment === 'production' && (
                          <Badge variant="default" size="xs">
                            Active
                          </Badge>
                        )}
                        <StatusBadge
                          status={
                            readiness.production.ready
                              ? 'connected'
                              : 'disconnected'
                          }
                          label={
                            readiness.production.ready
                              ? 'Pair Connected'
                              : 'Incomplete Pair'
                          }
                          size="sm"
                        />
                      </div>
                      {activeEnvironment === 'production' ? (
                        <div className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
                          <CheckCircle2 className="text-success size-3.5 shrink-0" />
                          <span>Syncs running</span>
                        </div>
                      ) : !readiness.production.ready ? (
                        <Button
                          size="sm"
                          onClick={goToConnections}
                          className="h-7 gap-1 text-xs"
                        >
                          Configure Live
                          <ExternalLink className="size-3" />
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          onClick={() => requestActivation('production')}
                          disabled={activate.isPending}
                          className="h-7 gap-1.5 text-xs"
                        >
                          <ArrowRight className="size-3" />
                          Switch to Live
                        </Button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <ConnectionBox
                        label="Source platform"
                        platformId={project?.sourcePlatformId}
                        connection={readiness.production.source}
                      />
                      <ConnectionBox
                        label="Destination platform"
                        platformId={project?.destPlatformId}
                        connection={readiness.production.destination}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          )}
        </div>

        <section className="space-y-4 border-t pt-6">
          <HeadingPair
            level="h3"
            title="Schema & custom properties transfer"
            subtitle="Compare and transfer HubSpot custom objects, properties, and association labels between Test and Live without recreating them manually."
            trailing={
              <Badge size="xs" variant="secondary">
                Optional
              </Badge>
            }
          />

          {!isProductionReady && (
            <div className="border-warning/30 bg-warning/[0.04] flex items-center gap-2.5 rounded-2xl border p-3 text-xs">
              <AlertCircle className="text-warning size-4 shrink-0" />
              <p className="text-muted-foreground">
                <strong className="text-foreground font-medium">
                  Live connection required:
                </strong>{' '}
                To transfer custom schema and properties, connect your Live
                platforms in the environment card above first.
              </p>
            </div>
          )}

          {diffQuery.isLoading ? (
            <Card>
              <CardContent className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center">
                  <Skeleton className="h-20 w-full rounded-2xl" />
                  <Skeleton className="h-9 w-24" />
                  <Skeleton className="h-20 w-full rounded-2xl" />
                </div>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  {Array.from({ length: 4 }).map((_, index) => (
                    <Skeleton key={index} className="h-16 w-full rounded-2xl" />
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader
                visualLevel="section"
                className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start"
              >
                <div>
                  <CardTitle>Compare configuration</CardTitle>
                  <CardDescription>
                    Review differences first, then select only missing items to
                    create in the target.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-2 sm:justify-end">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void diffQuery.refetch()}
                    disabled={diffQuery.isFetching}
                  >
                    <RefreshCw
                      className={cn(diffQuery.isFetching && 'animate-spin')}
                    />
                    {diffQuery.isFetching
                      ? 'Refreshing…'
                      : 'Refresh comparison'}
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center">
                  <div className="bg-muted/50 rounded-2xl px-4 py-3">
                    <p className="text-muted-foreground text-xs font-medium uppercase">
                      Source
                    </p>
                    <p className="mt-1 font-semibold">{fromLabel}</p>
                    <p className="text-muted-foreground text-xs">
                      Read configuration
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setReversed((r) => !r)}
                    disabled={runMutation.isPending}
                    aria-label={`Reverse direction to ${toLabel} to ${fromLabel}`}
                  >
                    <ArrowLeftRight />
                    Reverse
                  </Button>
                  <div className="bg-primary/5 border-primary/15 rounded-2xl border px-4 py-3">
                    <p className="text-primary text-xs font-medium uppercase">
                      Target
                    </p>
                    <p className="mt-1 font-semibold">{toLabel}</p>
                    <p className="text-muted-foreground text-xs">
                      Create selected items
                    </p>
                  </div>
                </div>

                {diffQuery.isError && (
                  <Alert variant="destructive">
                    <AlertCircle />
                    <AlertTitle>Comparison unavailable</AlertTitle>
                    <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                      <span>{extractErrorMessage(diffQuery.error)}</span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void diffQuery.refetch()}
                      >
                        Retry
                      </Button>
                    </AlertDescription>
                  </Alert>
                )}

                {!diffQuery.isError && diff && !diff.ready && (
                  <Alert>
                    <PlugZap />
                    <AlertTitle>Connect both environments</AlertTitle>
                    <AlertDescription className="space-y-3">
                      <p>
                        {diff.message ??
                          'Test and Live must both be connected before configuration can be compared.'}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          status={sourceConnected ? 'connected' : 'disconnected'}
                          size="sm"
                        />
                        <span className="text-sm">{fromLabel} source</span>
                        <StatusBadge
                          status={targetConnected ? 'connected' : 'disconnected'}
                          size="sm"
                        />
                        <span className="text-sm">{toLabel} target</span>
                        <Button size="sm" onClick={goToConnections}>
                          Configure connections
                        </Button>
                      </div>
                    </AlertDescription>
                  </Alert>
                )}

                {!diffQuery.isError && diff?.ready && (
                  <>
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                      <MetricTile
                        label="Available"
                        value={counts.missing}
                        tone="warning"
                      />
                      <MetricTile label="Selected" value={counts.selected} />
                      <MetricTile
                        label="In sync"
                        value={counts.in_sync}
                        tone="success"
                      />
                      <MetricTile
                        label="Conflicts"
                        value={counts.conflict}
                        tone="danger"
                      />
                    </div>

                    {counts.conflict > 0 && (
                      <Alert variant="destructive">
                        <AlertCircle />
                        <AlertDescription>
                          {counts.conflict} conflicting item
                          {counts.conflict === 1 ? '' : 's'} cannot be selected.
                          Review the reason before changing either environment.
                        </AlertDescription>
                      </Alert>
                    )}

                    <div className="overflow-x-auto pb-1">
                      <Tabs
                        value={filter}
                        onValueChange={(value) =>
                          setFilter(value as MigrationFilter)
                        }
                      >
                        <TabsList>
                          <TabsTrigger value="all">
                            All ({counts.all})
                          </TabsTrigger>
                          <TabsTrigger value="missing">
                            Available ({counts.missing})
                          </TabsTrigger>
                          <TabsTrigger value="selected">
                            Selected ({counts.selected})
                          </TabsTrigger>
                          <TabsTrigger value="conflict">
                            Conflicts ({counts.conflict})
                          </TabsTrigger>
                          <TabsTrigger value="in_sync">
                            In sync ({counts.in_sync})
                          </TabsTrigger>
                        </TabsList>
                      </Tabs>
                    </div>

                    {visibleCount === 0 ? (
                      <EmptyState
                        icon={
                          filter === 'conflict' ? AlertCircle : CheckCircle2
                        }
                        title={
                          filter === 'selected'
                            ? 'No items selected'
                            : filter === 'conflict'
                              ? 'No conflicts found'
                              : filter === 'missing'
                                ? 'Environments are in sync'
                                : 'No items in this view'
                        }
                        description={
                          filter === 'selected'
                            ? `Select available items to stage them for ${toLabel}.`
                            : filter === 'missing'
                              ? `Every comparable ${fromLabel} item already exists in ${toLabel}.`
                              : 'Choose another filter to review the comparison.'
                        }
                      />
                    ) : (
                      <div className="space-y-3">
                        {groups.map((group) => (
                          <GroupSection
                            key={group.key}
                            group={group}
                            filter={filter}
                            selected={selected}
                            onToggle={toggle}
                            onToggleAll={toggleGroupAll}
                          />
                        ))}
                      </div>
                    )}

                    <div className="bg-card sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3 shadow-sm">
                      <div>
                        <p className="text-sm font-semibold">
                          {selected.size === 0
                            ? counts.missing === 0
                              ? 'Nothing to transfer'
                              : 'Select items to transfer'
                            : `${selected.size} item${selected.size === 1 ? '' : 's'} selected`}
                        </p>
                        <p className="text-muted-foreground text-xs">
                          Target: {toLabel}. Existing items are skipped safely.
                        </p>
                      </div>
                      <Button
                        onClick={() => setConfirmOpen(true)}
                        disabled={selected.size === 0 || runMutation.isPending}
                      >
                        <ArrowRight /> Transfer to {toLabel}
                      </Button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          )}

          <MigrationHistoryCard
            runs={runsQuery.data ?? []}
            loading={runsQuery.isLoading || runsQuery.isFetching}
            error={
              runsQuery.isError ? extractErrorMessage(runsQuery.error) : null
            }
            latestRunId={latestRunId}
            isProductionReady={isProductionReady}
            onRetry={() => void runsQuery.refetch()}
            onLoadRunItems={(runId) =>
              superAdminMigrationApi.getRunItems(
                organisationId,
                projectId,
                runId,
              )
            }
          />
        </section>

        <LifecycleConfirmDialog
          open={activationTarget !== null}
          onOpenChange={(open) => {
            if (!open) setActivationTarget(null);
          }}
          title={`Activate ${activationTarget ? environmentLabel(activationTarget) : 'environment'}`}
          description={`Live-validate the ${activationTarget ? environmentLabel(activationTarget) : 'selected'} connections for ${organisationName || 'this organisation'} before newly queued syncs use it.`}
          bodyWarning="Runs already queued or running keep their captured environment. Activation is blocked if live validation fails."
          actionLabel="Validate and activate"
          tone="warning"
          organisationName={organisationName}
          requiresNameConfirm={false}
          minReasonLength={10}
          reasonPlaceholder="Why is this environment being activated?"
          isSubmitting={activate.isPending}
          errorMessage={
            activate.isError ? extractErrorMessage(activate.error) : null
          }
          onSubmit={async ({ reason }) => {
            if (!activationTarget) return;
            try {
              const result = await activate.mutateAsync({
                environment: activationTarget,
                reason,
              });
              showToast.success(result.message);
              setActivationTarget(null);
            } catch {
              // Keep the confirmation dialog open with its server validation error.
            }
          }}
        />

        <LifecycleConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title="Run environment migration"
          description={`Promote ${selected.size} item${selected.size === 1 ? '' : 's'} from ${fromLabel} to ${toLabel}. This runs on behalf of the organisation and is fully audited.`}
          bodyWarning="Runs on behalf of the organisation. Every promoted item creates schema in the target environment; already-in-sync items are skipped."
          actionLabel={`Transfer to ${toLabel}`}
          tone="warning"
          organisationName={organisationName}
          requiresNameConfirm={false}
          minReasonLength={10}
          reasonPlaceholder="Why is this migration being run now?"
          isSubmitting={runMutation.isPending}
          errorMessage={
            runMutation.isError ? extractErrorMessage(runMutation.error) : null
          }
          onSubmit={submitRun}
        />
      </div>
    </BadgeAppearanceProvider>
  );
}
