import { formatDistanceToNow } from 'date-fns';
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  Check,
  ChevronDown,
  Hourglass,
  Info,
  Layers3,
  Link2,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';

import LifecycleConfirmDialog from '../lifecycle/LifecycleConfirmDialog';

import { superAdminAssociationsApi } from '@/api/superAdminAssociations';
import AssociationRuleFormDialog, {
  type AssociationRuleFormOperations,
} from '@/components/associations/AssociationRuleFormDialog';
import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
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
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { showToast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import {
  useCreateSuperAdminAssociationRuleMutation,
  useDeleteSuperAdminAssociationRuleMutation,
  useRetrySuperAdminAssociationRuleMutation,
  useRunSuperAdminAssociationRuleMutation,
  useSuperAdminAssociationRuleRecordsQuery,
  useSuperAdminAssociationRuleStatsQuery,
  useSuperAdminAssociationRulesQuery,
  useSuperAdminAssociationRunsQuery,
  useSuperAdminOrganisationQuery,
  useSuperAdminPendingAssociationsQuery,
  useUpdateSuperAdminAssociationRuleMutation,
} from '@/queries/useSuperAdmin';
import type { SuperAdminAssociationRule } from '@/types';

function extractErrorMessage(err: unknown): string {
  const e = err as { response?: { data?: { message?: string } } };
  return e?.response?.data?.message ?? 'The request failed. Try again.';
}

function associationObjectLabel(value: string): string {
  const normalized = value.replace(/[_-]/g, ' ').trim();
  const singular = normalized.endsWith('ies')
    ? `${normalized.slice(0, -3)}y`
    : normalized.endsWith('s') && !normalized.endsWith('ss')
      ? normalized.slice(0, -1)
      : normalized;
  return singular.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatTimestamp(isoString: string) {
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(new Date(isoString));
}

const PAGE_LIMIT = 25;

function RuleExpandedContent({
  organisationId,
  projectId,
  rule,
}: {
  organisationId: string;
  projectId: string;
  rule: SuperAdminAssociationRule;
}) {
  const stats = useSuperAdminAssociationRuleStatsQuery(
    organisationId,
    projectId,
    rule.id,
  );
  const [runPage, setRunPage] = useState(1);
  const [recordPage, setRecordPage] = useState(1);
  const runs = useSuperAdminAssociationRunsQuery(
    organisationId,
    projectId,
    rule.id,
    runPage,
  );
  const records = useSuperAdminAssociationRuleRecordsQuery(
    organisationId,
    projectId,
    rule.id,
    recordPage,
  );

  return (
    <div className="bg-muted/30 space-y-5 border-t px-4 py-4">
      {stats.isError ? (
        <ErrorState
          title="Could not load rule statistics"
          description={extractErrorMessage(stats.error)}
          onRetry={() => stats.refetch()}
        />
      ) : stats.isLoading ? (
        <SkeletonList count={1} />
      ) : stats.data ? (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(
            [
              ['Source records', stats.data.total, 'bg-foreground/70'],
              ['Resolved', stats.data.resolved, 'bg-success'],
              ['Pending', stats.data.pending, 'bg-warning'],
              ['Failed', stats.data.failed, 'bg-destructive'],
            ] as const
          ).map(([label, value, dot]) => (
            <div key={label} className="bg-card rounded-2xl border px-3 py-2.5">
              <dt className="text-muted-foreground flex items-center gap-1.5 text-[11px] font-medium">
                <span className={cn('size-1.5 shrink-0 rounded-full', dot)} />
                {label}
              </dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      <section className="space-y-2" aria-label="Association runs">
        <p className="text-muted-foreground text-[11px] font-semibold tracking-[0.18em] uppercase">
          Recent Runs
        </p>
        {runs.isError ? (
          <ErrorState
            title="Could not load association runs"
            description={extractErrorMessage(runs.error)}
            onRetry={() => runs.refetch()}
          />
        ) : runs.isLoading ? (
          <SkeletonList count={1} />
        ) : !runs.data?.data.length ? (
          <p className="text-muted-foreground text-xs">
            No runs yet — click Run now to start.
          </p>
        ) : (
          <div className="bg-card divide-y overflow-hidden rounded-2xl border">
            {runs.data.data.map((run) => (
              <ListRow key={run.id} className="gap-3 px-3.5 py-2.5 text-xs">
                <span
                  className={cn(
                    'size-2 shrink-0 rounded-full',
                    run.status === 'completed'
                      ? 'bg-success'
                      : run.status === 'failed'
                        ? 'bg-destructive'
                        : 'bg-warning',
                  )}
                />
                <span className="text-muted-foreground w-[160px] shrink-0 font-mono">
                  {run.startedAt ? formatTimestamp(run.startedAt) : '—'}
                </span>
                <span className="text-muted-foreground w-[100px] shrink-0 capitalize">
                  {run.triggeredBy?.replace('_', ' ') ?? 'manual'}
                </span>
                <div className="ml-auto flex gap-4">
                  <span className="text-success inline-flex w-10 items-center gap-1">
                    <Check className="size-3" />
                    {run.succeeded}
                  </span>
                  <span className="text-destructive inline-flex w-10 items-center gap-1">
                    {run.failed > 0 && (
                      <>
                        <X className="size-3" />
                        {run.failed}
                      </>
                    )}
                  </span>
                  <span className="text-warning inline-flex w-10 items-center gap-1">
                    {run.pendingCreated > 0 && (
                      <>
                        <Hourglass className="size-3" />
                        {run.pendingCreated}
                      </>
                    )}
                  </span>
                </div>
              </ListRow>
            ))}
          </div>
        )}
        {(runs.data?.total ?? 0) > 10 && (
          <div className="flex items-center justify-end gap-2 text-xs">
            <Button
              size="sm"
              variant="outline"
              disabled={runPage === 1}
              onClick={() => setRunPage((page) => page - 1)}
            >
              Previous
            </Button>
            <span>Page {runPage}</span>
            <Button
              size="sm"
              variant="outline"
              disabled={runPage * 10 >= runs.data!.total}
              onClick={() => setRunPage((page) => page + 1)}
            >
              Next
            </Button>
          </div>
        )}
      </section>

      <section className="space-y-2" aria-label="Association records">
        <p className="text-muted-foreground text-[11px] font-semibold tracking-[0.18em] uppercase">
          Records
        </p>
        {records.isError ? (
          <ErrorState
            title="Could not load association records"
            description={extractErrorMessage(records.error)}
            onRetry={() => records.refetch()}
          />
        ) : records.isLoading ? (
          <SkeletonList count={1} />
        ) : !records.data?.data.length ? (
          <p className="text-muted-foreground text-xs">
            No records have been processed for this rule.
          </p>
        ) : (
          <div className="bg-card overflow-x-auto rounded-2xl border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Source record</TableHead>
                  <TableHead>Target lookup</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Retries</TableHead>
                  <TableHead>Error</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {records.data.data.map((record) => (
                  <TableRow key={record.id}>
                    <TableCell className="font-mono text-xs">
                      {record.sourceId}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {record.targetMatchValue}
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        status={record.status}
                        label={record.status}
                        size="sm"
                      />
                    </TableCell>
                    <TableCell>{record.retryCount}</TableCell>
                    <TableCell className="max-w-xs truncate text-xs">
                      {record.errorMessage ?? '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {(records.data?.total ?? 0) > 10 && (
          <div className="flex items-center justify-end gap-2 text-xs">
            <Button
              size="sm"
              variant="outline"
              disabled={recordPage === 1}
              onClick={() => setRecordPage((page) => page - 1)}
            >
              Previous
            </Button>
            <span>Page {recordPage}</span>
            <Button
              size="sm"
              variant="outline"
              disabled={recordPage * 10 >= records.data!.total}
              onClick={() => setRecordPage((page) => page + 1)}
            >
              Next
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}

function AssociationRuleCard({
  organisationId,
  projectId,
  rule,
  expanded,
  onExpandedChange,
  onRun,
  onRetry,
  onEdit,
  onDelete,
}: {
  organisationId: string;
  projectId: string;
  rule: SuperAdminAssociationRule;
  expanded: boolean;
  onExpandedChange: (open: boolean) => void;
  onRun: () => void;
  onRetry: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const statsQuery = useSuperAdminAssociationRuleStatsQuery(
    organisationId,
    projectId,
    rule.id,
  );
  const runsQuery = useSuperAdminAssociationRunsQuery(
    organisationId,
    projectId,
    rule.id,
    1,
  );

  const associationName =
    rule.name?.trim() ||
    `${associationObjectLabel(rule.sourceObject)} → ${associationObjectLabel(rule.targetObject)}`;
  const latestRun = runsQuery.data?.data?.[0];
  const cardinalityLabel = rule.cardinality
    ? rule.cardinality.replace(/_/g, ' ')
    : null;

  return (
    <Collapsible open={expanded} onOpenChange={onExpandedChange}>
      <Card surface="inner" className="gap-0 overflow-hidden py-0">
        <div
          className={cn(
            'hover:bg-muted/25 grid cursor-pointer grid-cols-1 gap-4 px-4 py-4 transition-colors sm:px-5',
            'lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center',
            '2xl:grid-cols-[minmax(16rem,1.4fr)_auto_minmax(10.5rem,0.75fr)_auto] 2xl:gap-5',
          )}
          onClick={(event) => {
            if ((event.target as HTMLElement).closest('a, button')) return;
            onExpandedChange(!expanded);
          }}
        >
          <div className="flex min-w-0 items-start gap-3.5 lg:col-start-1 lg:row-start-1">
            <div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-xl">
              <Link2 className="size-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-foreground truncate text-sm font-semibold">
                  {associationName}
                </p>
                <StatusBadge
                  status={rule.isEnabled ? 'enabled' : 'disabled'}
                  label={rule.isEnabled ? 'Enabled' : 'Disabled'}
                  size="sm"
                />
              </div>
              <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                <span>
                  {associationObjectLabel(rule.sourceObject)} →{' '}
                  {associationObjectLabel(rule.targetObject)}
                </span>
                {cardinalityLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{cardinalityLabel}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>
                  {rule.conditions?.length ?? 0}{' '}
                  {(rule.conditions?.length ?? 0) === 1
                    ? 'condition'
                    : 'conditions'}
                </span>
              </div>
              <div className="text-muted-foreground mt-1.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-[11px] leading-4">
                <span className="min-w-0 break-all">
                  {rule.sourceObject}.{rule.sourceMatchField}
                </span>
                <ArrowRight aria-hidden="true" className="size-3 shrink-0" />
                <span className="min-w-0 break-all">
                  {rule.targetObject}.{rule.targetMatchField}
                </span>
              </div>
            </div>
          </div>

          <div
            className={cn(
              'border-border/60 min-w-0 border-t pt-3',
              'lg:col-start-1 lg:row-start-2',
              '2xl:col-start-2 2xl:row-start-1 2xl:border-x 2xl:border-t-0 2xl:px-4 2xl:py-0',
            )}
          >
            <div className="flex items-center gap-3">
              <div className="bg-muted text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-xl">
                <Layers3 className="size-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-muted-foreground text-[11px] font-medium">
                  Total records
                </p>
                <p className="text-foreground text-base font-semibold tabular-nums">
                  {statsQuery.data?.total ?? '—'}
                </p>
              </div>
            </div>
          </div>

          <div
            className={cn(
              'flex min-w-0 flex-col gap-1 border-t pt-3',
              'lg:col-start-2 lg:row-start-2 lg:border-t-0 lg:pt-0',
              '2xl:col-start-3 2xl:row-start-1',
            )}
          >
            <span className="text-muted-foreground text-[11px] font-medium">
              Latest run
            </span>
            {latestRun ? (
              <>
                <div>
                  <StatusBadge status={latestRun.status} size="sm" />
                </div>
                <span className="text-muted-foreground flex min-w-0 items-center gap-1 text-[11px] leading-4">
                  <CalendarClock
                    aria-hidden="true"
                    className="size-3 shrink-0"
                  />
                  <span className="min-w-0 break-words tabular-nums">
                    {latestRun.startedAt
                      ? formatTimestamp(latestRun.startedAt)
                      : '—'}
                  </span>
                </span>
              </>
            ) : (
              <span className="text-muted-foreground text-xs">
                {runsQuery.isLoading ? 'Loading…' : 'No runs yet'}
              </span>
            )}
          </div>

          <div
            onClick={(event) => event.stopPropagation()}
            className="flex shrink-0 items-center justify-end gap-1.5 lg:col-start-2 lg:row-start-1 2xl:col-start-4 2xl:row-start-1"
          >
            <CollapsibleTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                shape="pill"
                aria-label={`${expanded ? 'Collapse' : 'Expand'} ${associationName}`}
                aria-expanded={expanded}
              >
                <ChevronDown
                  aria-hidden="true"
                  className={cn(
                    'size-4 transition-transform duration-200',
                    expanded && 'rotate-180',
                  )}
                />
              </Button>
            </CollapsibleTrigger>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRun}
              disabled={!rule.isEnabled}
              className="shrink-0 gap-1.5"
            >
              <Play className="size-3.5" />
              Run now
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Actions for ${associationName}`}
                >
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={onEdit}>
                  <Pencil className="size-4" />
                  Edit rule
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onRetry}>
                  <RotateCcw className="size-4" />
                  Retry failed records
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={onDelete}>
                  <Trash2 className="size-4" />
                  Delete rule
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <CollapsibleContent>
          {expanded && (
            <RuleExpandedContent
              organisationId={organisationId}
              projectId={projectId}
              rule={rule}
            />
          )}
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}

export default function OrganisationProjectAssociationsPage() {
  const { organisationId, projectId } = useParams<{
    organisationId: string;
    projectId: string;
  }>();
  if (!organisationId || !projectId) {
    return (
      <EmptyState
        icon={Link2}
        title="Missing route parameters"
        description="Both organisation and project ids are required."
      />
    );
  }
  return (
    <OrganisationProjectAssociationsPanel
      organisationId={organisationId}
      projectId={projectId}
    />
  );
}

export function OrganisationProjectAssociationsPanel({
  organisationId,
  projectId,
}: {
  organisationId: string;
  projectId: string;
}) {
  const orgQuery = useSuperAdminOrganisationQuery(organisationId);
  const rulesQuery = useSuperAdminAssociationRulesQuery(
    organisationId,
    projectId,
  );

  const [searchInput, setSearchInput] = useState('');
  const [pendingPage, setPendingPage] = useState(1);
  const pendingQuery = useSuperAdminPendingAssociationsQuery(
    organisationId,
    projectId,
    pendingPage,
    PAGE_LIMIT,
  );

  const createMutation = useCreateSuperAdminAssociationRuleMutation(
    organisationId,
    projectId,
  );
  const updateMutation = useUpdateSuperAdminAssociationRuleMutation(
    organisationId,
    projectId,
  );
  const deleteMutation = useDeleteSuperAdminAssociationRuleMutation(
    organisationId,
    projectId,
  );

  const [dialogState, setDialogState] = useState<{
    mode: 'create' | 'edit';
    rule: SuperAdminAssociationRule | null;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] =
    useState<SuperAdminAssociationRule | null>(null);
  const [expandedRuleId, setExpandedRuleId] = useState<string | null>(null);
  const [actionTarget, setActionTarget] = useState<{
    rule: SuperAdminAssociationRule;
    kind: 'run' | 'retry';
  } | null>(null);
  const runRule = useRunSuperAdminAssociationRuleMutation(
    organisationId,
    projectId,
  );
  const retryFailed = useRetrySuperAdminAssociationRuleMutation(
    organisationId,
    projectId,
  );

  const rules = useMemo(() => rulesQuery.data ?? [], [rulesQuery.data]);
  const visibleRules = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    if (!q) return rules;
    return rules.filter((rule) =>
      [
        rule.name,
        rule.sourceObject,
        rule.sourceMatchField,
        rule.targetObject,
        rule.targetMatchField,
      ]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q)),
    );
  }, [rules, searchInput]);

  const formOperations = useMemo<AssociationRuleFormOperations>(
    () => ({
      getProjectObjects: async () =>
        (
          await superAdminAssociationsApi.getObjects(organisationId, projectId)
        ).map((object) => ({
          sourceObject: object.sourceObject,
          hsObjectType: object.destObjectType,
        })),
      getAssociationFields: (_projectId, sourceObject) =>
        superAdminAssociationsApi.getObjectFields(
          organisationId,
          projectId,
          sourceObject,
        ),
      getOwnerFields: () =>
        superAdminAssociationsApi.getOwnerFields(organisationId, projectId),
      getAssociationTypes: (_projectId, from, to) =>
        superAdminAssociationsApi.getAssociationTypes(
          organisationId,
          projectId,
          from,
          to,
        ),
      createRule: async (_projectId, input, reason) => {
        if (
          !input.name ||
          !input.sourceObject ||
          !input.sourceMatchField ||
          !input.destSourceObjectType ||
          !input.targetObject ||
          !input.targetMatchField ||
          !input.destTargetObjectType ||
          input.assocTypeId == null
        )
          throw new Error('Complete the required association fields.');
        return createMutation.mutateAsync({
          name: input.name,
          sourceObject: input.sourceObject,
          sourceMatchField: input.sourceMatchField,
          destSourceObjectType: input.destSourceObjectType,
          targetObject: input.targetObject,
          targetMatchField: input.targetMatchField,
          destTargetObjectType: input.destTargetObjectType,
          assocTypeId: input.assocTypeId,
          assocCategory: input.assocCategory,
          assocLabel: input.assocLabel ?? undefined,
          cardinality: input.cardinality,
          conditions: input.conditions ?? undefined,
          conditionLogic: input.conditionLogic,
          reason,
        });
      },
      updateRule: async (_projectId, ruleId, input, reason) =>
        updateMutation.mutateAsync({
          ruleId,
          dto: {
            name: input.name,
            cardinality: input.cardinality,
            conditions: input.conditions ?? undefined,
            conditionLogic: input.conditionLogic,
            reason,
          },
        }),
    }),
    [
      organisationId,
      projectId,
      createMutation.mutateAsync,
      updateMutation.mutateAsync,
    ],
  );

  const handleDelete = ({ reason }: { reason: string }) => {
    if (!deleteTarget) return;
    deleteMutation.mutate(
      {
        ruleId: deleteTarget.id,
        dto: { reason, confirmName: deleteTarget.name ?? '' },
      },
      {
        onSuccess: () => {
          showToast.success('Association rule deleted.');
          setDeleteTarget(null);
        },
      },
    );
  };

  if (rulesQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 rounded-4xl" />
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-24 rounded-3xl" />
        ))}
      </div>
    );
  }

  return (
    <BadgeAppearanceProvider value="default">
      <div className="space-y-4">
        <Alert className="border-info/20 bg-info/5 text-info">
          <Info className="size-4" />
          <AlertTitle className="text-foreground text-xs font-semibold">
            Cross-flow record associations
          </AlertTitle>
          <AlertDescription className="text-muted-foreground text-xs">
            Sync flows transfer individual objects (such as Contacts, Companies,
            or Jobs). Record associations establish relationships between those
            records so child records attach automatically to their parents
            across platforms.
          </AlertDescription>
        </Alert>

        <Card className="gap-0 border py-0">
          <CardHeader visualLevel="section" className="border-b px-4 py-3">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="min-w-0">
                <CardTitle>Associations</CardTitle>
                <CardDescription>
                  Create associations, review their runs, and trace every
                  record.
                </CardDescription>
              </div>
              <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                <div className="relative w-full sm:w-64">
                  <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                  <Input
                    value={searchInput}
                    onChange={(event) => setSearchInput(event.target.value)}
                    placeholder="Search associations…"
                    className="pl-9"
                    aria-label="Search associations"
                  />
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => void rulesQuery.refetch()}
                  disabled={rulesQuery.isFetching}
                  aria-label="Refresh associations"
                  title="Refresh associations"
                >
                  <RefreshCw
                    className={cn(rulesQuery.isFetching && 'animate-spin')}
                  />
                </Button>
                <Button
                  size="sm"
                  onClick={() => setDialogState({ mode: 'create', rule: null })}
                >
                  <Plus />
                  New association
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4 p-4">
            {rulesQuery.isError && (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                  <span>{extractErrorMessage(rulesQuery.error)}</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void rulesQuery.refetch()}
                  >
                    Try again
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {visibleRules.length > 0 && (
              <div className="space-y-3">
                {visibleRules.map((rule) => (
                  <AssociationRuleCard
                    key={rule.id}
                    organisationId={organisationId}
                    projectId={projectId}
                    rule={rule}
                    expanded={expandedRuleId === rule.id}
                    onExpandedChange={(open) =>
                      setExpandedRuleId(open ? rule.id : null)
                    }
                    onRun={() => setActionTarget({ rule, kind: 'run' })}
                    onRetry={() => setActionTarget({ rule, kind: 'retry' })}
                    onEdit={() => setDialogState({ mode: 'edit', rule })}
                    onDelete={() => setDeleteTarget(rule)}
                  />
                ))}
              </div>
            )}

            {!rulesQuery.isError && rules.length === 0 && (
              <EmptyState
                icon={Link2}
                title="No association rules yet"
                description="Association rules link HubSpot objects synced by different jobs — e.g. Contacts to Companies, or custom objects."
                action={{
                  label: 'Create first association',
                  onClick: () => setDialogState({ mode: 'create', rule: null }),
                  icon: Plus,
                }}
              />
            )}

            {rules.length > 0 && visibleRules.length === 0 && (
              <EmptyState
                icon={Search}
                title="No associations match these filters"
                description="Try a different search to see all associations."
              />
            )}
          </CardContent>
        </Card>

        {(pendingQuery.data?.data.length ?? 0) > 0 && (
          <Card className="gap-0 border py-0">
            <CardHeader className="border-b px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle>Pending associations</CardTitle>
                  <CardDescription>
                    Records waiting for their target record before association.
                  </CardDescription>
                </div>
                <Badge variant="secondary">{pendingQuery.data!.total}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 p-4">
              <div className="overflow-x-auto rounded-2xl border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Source</TableHead>
                      <TableHead>Target lookup</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Retries</TableHead>
                      <TableHead>Last attempt</TableHead>
                      <TableHead>Error</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pendingQuery.data!.data.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="text-sm">
                          <div>{row.sourceId}</div>
                          {row.sourceHsId ? (
                            <div className="text-muted-foreground text-xs">
                              HS: {row.sourceHsId}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-sm">
                          {row.targetMatchValue}
                        </TableCell>
                        <TableCell>
                          <StatusBadge
                            status={row.status}
                            label={row.status}
                            size="sm"
                          />
                        </TableCell>
                        <TableCell className="text-sm">
                          {row.retryCount}
                        </TableCell>
                        <TableCell className="text-muted-foreground text-sm">
                          {row.lastAttemptedAt
                            ? formatDistanceToNow(new Date(row.lastAttemptedAt), {
                                addSuffix: true,
                              })
                            : '—'}
                        </TableCell>
                        <TableCell className="text-muted-foreground max-w-xs truncate text-xs">
                          {row.errorMessage ?? '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">
                  {pendingQuery.data!.total} total · page{' '}
                  {pendingQuery.data!.page}
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pendingPage <= 1}
                    onClick={() => setPendingPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={
                      pendingQuery.data!.page * pendingQuery.data!.limit >=
                      pendingQuery.data!.total
                    }
                    onClick={() => setPendingPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {dialogState?.mode === 'create' && (
          <AssociationRuleFormDialog
            mode="create"
            projectId={projectId}
            operations={formOperations}
            onSuccess={() => {
              setDialogState(null);
            }}
            onClose={() => setDialogState(null)}
          />
        )}
        {dialogState?.mode === 'edit' && dialogState.rule && (
          <AssociationRuleFormDialog
            key={dialogState.rule.id}
            mode="edit"
            projectId={projectId}
            rule={dialogState.rule}
            operations={formOperations}
            onSuccess={() => {
              setDialogState(null);
            }}
            onClose={() => setDialogState(null)}
          />
        )}

        <LifecycleConfirmDialog
          open={actionTarget !== null}
          onOpenChange={(open) => {
            if (!open) setActionTarget(null);
          }}
          title={
            actionTarget?.kind === 'run'
              ? 'Run association rule'
              : 'Retry failed associations'
          }
          description={
            actionTarget
              ? `${actionTarget.rule.name ?? actionTarget.rule.id} · ${orgQuery.data?.name ?? 'Selected organisation'}`
              : ''
          }
          bodyWarning={
            actionTarget?.kind === 'run'
              ? 'This may create new associations for matching synced records.'
              : 'Failed records will be processed again.'
          }
          actionLabel={
            actionTarget?.kind === 'run' ? 'Run rule' : 'Retry failed'
          }
          tone="warning"
          organisationName={orgQuery.data?.name ?? ''}
          requiresNameConfirm={false}
          minReasonLength={10}
          reasonPlaceholder="Why is this operation needed?"
          isSubmitting={runRule.isPending || retryFailed.isPending}
          errorMessage={
            runRule.isError
              ? extractErrorMessage(runRule.error)
              : retryFailed.isError
                ? extractErrorMessage(retryFailed.error)
                : null
          }
          onSubmit={async ({ reason }) => {
            if (!actionTarget) return;
            try {
              if (actionTarget.kind === 'run') {
                await runRule.mutateAsync({
                  ruleId: actionTarget.rule.id,
                  reason,
                });
                showToast.success('Association rule run completed.');
              } else {
                await retryFailed.mutateAsync({
                  ruleId: actionTarget.rule.id,
                  reason,
                });
                showToast.success('Failed associations queued for retry.');
              }
              setActionTarget(null);
            } catch {
              // Keep the dialog open with the server error.
            }
          }}
        />

        <LifecycleConfirmDialog
          open={deleteTarget !== null}
          onOpenChange={(o) => (o ? undefined : setDeleteTarget(null))}
          title="Delete association rule"
          description="This deletes the rule and stops all future association resolution for it. Existing associations already resolved are not reversed."
          actionLabel="Delete rule"
          tone="danger"
          organisationName={deleteTarget?.name ?? ''}
          requiresNameConfirm={!!deleteTarget?.name}
          minReasonLength={10}
          reasonPlaceholder="Why is this rule being removed?"
          isSubmitting={deleteMutation.isPending}
          errorMessage={
            deleteMutation.isError
              ? extractErrorMessage(deleteMutation.error)
              : null
          }
          onSubmit={handleDelete}
        />
      </div>
    </BadgeAppearanceProvider>
  );
}
