import { formatDistanceToNow } from 'date-fns';
import { ArrowRight, FolderOpen, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import ManagementCardHeader from '@/components/shared/ManagementCardHeader';
import ManagementToolbar from '@/components/shared/ManagementToolbar';
import PaginationBar from '@/components/shared/PaginationBar';
import SkeletonList from '@/components/shared/skeletons/SkeletonList';
import StatusBadge from '@/components/shared/StatusBadge';
import { TenantAdminVisualContext } from '@/components/shared/TenantAdminVisualContext';
import { BadgeAppearanceProvider } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ProjectPlatformPair } from '@/features/projects/components/cards';
import ProjectSummaryCard from '@/features/projects/components/cards/ProjectSummaryCard';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  useSuperAdminOrganisationQuery,
  useSuperAdminProjectsQuery,
} from '@/queries/useSuperAdmin';
import CreateOrganisationProjectDialog from './projects/CreateOrganisationProjectDialog';
import type { SuperAdminProjectStatus } from '@/types';

const SORT_OPTIONS = [
  { value: 'lastSyncedAt', label: 'Last synced', order: 'desc' },
  { value: 'createdAt', label: 'Newest', order: 'desc' },
  { value: 'name', label: 'Name: A–Z', order: 'asc' },
  { value: 'status', label: 'Status: A–Z', order: 'asc' },
] as const;

function extractErrorMessage(err: unknown): string {
  const e = err as { response?: { data?: { message?: string } } };
  return e?.response?.data?.message ?? 'The request failed. Try again.';
}

function formatRelativeTime(date: string | Date) {
  return formatDistanceToNow(new Date(date), { addSuffix: true }).replace(
    'about ',
    '',
  );
}

function formatCompact(value: number) {
  return new Intl.NumberFormat('en', { notation: 'compact' }).format(value);
}

export default function OrganisationProjectsPage() {
  const { organisationId } = useParams<{ organisationId: string }>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [viewMode, setViewMode] = useState<'card' | 'table'>('card');
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [sortBy, setSortBy] =
    useState<(typeof SORT_OPTIONS)[number]['value']>('lastSyncedAt');
  const [status, setStatus] = useState<'all' | SuperAdminProjectStatus>('all');
  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  const orgQuery = useSuperAdminOrganisationQuery(organisationId);
  const projectsQuery = useSuperAdminProjectsQuery(organisationId ?? '', {
    page,
    limit: pageSize,
    search: debouncedSearch || undefined,
    status: status === 'all' ? undefined : status,
    sortBy,
    sortOrder: SORT_OPTIONS.find((option) => option.value === sortBy)!.order,
  });

  if (!organisationId) {
    return (
      <EmptyState
        icon={FolderOpen}
        title="Missing organisation id"
        description="This route requires an organisation identifier in the URL."
      />
    );
  }

  const projects = projectsQuery.data?.data ?? [];
  const total = projectsQuery.data?.total ?? 0;

  return (
    <TenantAdminVisualContext.Provider value={true}>
      <BadgeAppearanceProvider value="default">
        <div className="flex w-full flex-1 flex-col">
      <section className="flex flex-1 flex-col space-y-3" aria-label="Project results">
        <ManagementCardHeader
          title="Projects"
          subtitle="Manage this organisation’s sync projects."
          icon={FolderOpen}
          count={total}
          countLabel={total === 1 ? 'project' : 'projects'}
          isLoading={projectsQuery.isLoading}
          action={
            <Button onClick={() => setCreateOpen(true)}>
              <Plus aria-hidden />
              Create Project
            </Button>
          }
        >
          <ManagementToolbar
            directoryLayout
            filterCount={1}
            searchValue={search}
            onSearchChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            searchPlaceholder="Search projects…"
            searchLabel="Search projects"
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            filters={
              <Select
                value={status}
                onValueChange={(value: typeof status) => {
                  setStatus(value);
                  setPage(1);
                }}
              >
                <SelectTrigger
                  size="sm"
                  className="border-border/80 bg-card hover:border-foreground/25 dark:bg-card w-full min-w-0"
                  aria-label="Filter projects by status"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="paused">Paused</SelectItem>
                  <SelectItem value="error">Error</SelectItem>
                </SelectContent>
              </Select>
            }
            sort={
              <Select
                value={sortBy}
                onValueChange={(value: typeof sortBy) => {
                  setSortBy(value);
                  setPage(1);
                }}
              >
                <SelectTrigger
                  size="sm"
                  className="border-border/80 bg-card hover:border-foreground/25 dark:bg-card w-full min-w-0 [&_[data-slot=select-value]]:truncate"
                  aria-label="Sort projects"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SORT_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            }
          />
        </ManagementCardHeader>

        {projectsQuery.isLoading ? (
          <SkeletonList count={5} />
        ) : projectsQuery.isError ? (
          <ErrorState
            title="Could not load projects"
            description={extractErrorMessage(projectsQuery.error)}
            onRetry={() => projectsQuery.refetch()}
          />
        ) : projects.length === 0 ? (
          <EmptyState
            icon={FolderOpen}
            title={
              search || status !== 'all'
                ? 'No matching projects'
                : 'No projects yet'
            }
            description={
              search || status !== 'all'
                ? 'Try another search or status.'
                : 'This organisation has not created any sync projects.'
            }
          />
        ) : viewMode === 'card' ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => {
              const path = `/super-admin/organisations/${organisationId}/projects/${project.id}`;
              const activeEnv = project.activeEnvironment;
              const isSandbox = activeEnv === 'sandbox';
              const activityLabel = project.lastSyncedAt
                ? `Synced ${formatRelativeTime(project.lastSyncedAt)}`
                : project.updatedAt
                  ? `Updated ${formatRelativeTime(project.updatedAt)}`
                  : 'Not synced yet';

              return (
                <ProjectSummaryCard
                  key={project.id}
                  to={path}
                  name={project.name}
                  description={project.description}
                  sourcePlatformId={project.sourcePlatformId}
                  destPlatformId={project.destPlatformId}
                  syncMode={
                    project.syncMode === 'two_way' ? 'two_way' : 'one_way'
                  }
                  status={project.status}
                  trailingBadge={
                    activeEnv ? (
                      <Link
                        to={`${path}?tab=settings&section=environments`}
                        className="focus-visible:ring-ring relative z-10 inline-flex rounded-full transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:outline-none"
                        title={
                          isSandbox
                            ? 'Test mode — click to open Environment Settings'
                            : 'Live mode — click to open Environment Settings'
                        }
                      >
                        <StatusBadge
                          status={activeEnv}
                          label={isSandbox ? 'Test' : 'Live'}
                          size="sm"
                        />
                      </Link>
                    ) : undefined
                  }
                  activityLabel={activityLabel}
                  metrics={[
                    {
                      label: 'Records synced',
                      value: formatCompact(project.totalRecordsSynced ?? 0),
                    },
                    { label: 'Sync jobs', value: project.jobCount },
                  ]}
                />
              );
            })}
          </div>
        ) : (
          <Card size="sm" className="py-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Project</TableHead>
                    <TableHead>Sync jobs</TableHead>
                    <TableHead>Records synced</TableHead>
                    <TableHead>Last synced</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Environment</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {projects.map((project) => {
                    const path = `/super-admin/organisations/${organisationId}/projects/${project.id}`;
                    const activeEnv = project.activeEnvironment;
                    const isSandbox = activeEnv === 'sandbox';

                    return (
                      <TableRow key={project.id}>
                        <TableCell className="min-w-72">
                          <div className="flex items-center gap-3">
                            <ProjectPlatformPair
                              sourcePlatformId={project.sourcePlatformId}
                              destPlatformId={project.destPlatformId}
                              syncMode={
                                project.syncMode === 'two_way'
                                  ? 'two_way'
                                  : 'one_way'
                              }
                            />
                            <div className="min-w-0">
                              <Link
                                to={path}
                                className="hover:text-primary focus-visible:ring-ring block truncate rounded-sm text-sm font-medium transition-colors outline-none focus-visible:ring-2"
                              >
                                {project.name}
                              </Link>
                              {project.description ? (
                                <p className="text-muted-foreground max-w-72 truncate text-xs">
                                  {project.description}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-muted-foreground text-sm">
                          {project.jobCount}
                        </TableCell>
                        <TableCell className="text-muted-foreground text-sm">
                          {(project.totalRecordsSynced ?? 0).toLocaleString()}
                        </TableCell>
                        <TableCell className="text-muted-foreground text-sm whitespace-nowrap">
                          {project.lastSyncedAt
                            ? formatRelativeTime(project.lastSyncedAt)
                            : 'Never'}
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={project.status} size="sm" />
                        </TableCell>
                        <TableCell>
                          {activeEnv ? (
                            <Link
                              to={`${path}?tab=settings&section=environments`}
                              className="focus-visible:ring-ring inline-flex rounded-full transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:outline-none"
                              title={
                                isSandbox
                                  ? 'Test mode — click to open Environment Settings'
                                  : 'Live mode — click to open Environment Settings'
                              }
                            >
                              <StatusBadge
                                status={activeEnv}
                                label={isSandbox ? 'Test' : 'Live'}
                                size="sm"
                              />
                            </Link>
                          ) : (
                            <span className="text-muted-foreground text-xs">
                              —
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Link
                            to={path}
                            className="text-primary focus-visible:ring-ring inline-flex items-center gap-1 rounded-sm text-sm font-medium outline-none hover:underline focus-visible:ring-2"
                          >
                            View
                            <ArrowRight
                              className="size-3.5"
                              aria-hidden="true"
                            />
                            <span className="sr-only"> {project.name}</span>
                          </Link>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </Card>
        )}
        {total > 0 && (
          <div className="mt-auto pt-6">
            <PaginationBar
              page={page}
              totalPages={Math.max(1, Math.ceil(total / pageSize))}
              total={total}
              pageSize={pageSize}
              pageSizeLabel="Projects per page"
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          </div>
        )}
      </section>

      {createOpen ? (
        <CreateOrganisationProjectDialog
          key={organisationId}
          organisationId={organisationId}
          organisationName={orgQuery.data?.name ?? 'this organisation'}
          onClose={() => setCreateOpen(false)}
        />
      ) : null}
        </div>
      </BadgeAppearanceProvider>
    </TenantAdminVisualContext.Provider>
  );
}
