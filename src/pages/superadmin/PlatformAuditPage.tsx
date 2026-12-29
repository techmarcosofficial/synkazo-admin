import {
  AlertTriangle,
  Building2,
  ClipboardList,
  Clock,
  Download,
  Info,
  type LucideIcon,
  RefreshCw,
  Search,
  ShieldAlert,
  User,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import DateRangePicker from '@/components/shared/DateRangePicker';
import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import ManagementCardHeader from '@/components/shared/ManagementCardHeader';
import PageContextAlert from '@/components/shared/PageContextAlert';
import PaginationBar from '@/components/shared/PaginationBar';
import SkeletonTable from '@/components/shared/skeletons/SkeletonTable';
import StatCardGrid from '@/components/shared/StatCardGrid';
import StatusBadge from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import apiClient from '@/api/apiClient';
import { cn } from '@/lib/utils';
import { usePlatformAuditLogsQuery } from '@/queries/useAudit';
import { useOrgsQuery } from '@/queries/useOrganisations';
import { useSystemLogsQuery } from '@/queries/useSystemLogs';
import { useUsersQuery } from '@/queries/useUsers';
import type { AuditSeverity } from '@/types/audit';

const SEVERITY_CONFIG: Record<
  string,
  { label: string; iconClassName: string; Icon: LucideIcon }
> = {
  info: { label: 'Info', iconClassName: 'text-info', Icon: Info },
  warning: {
    label: 'Warning',
    iconClassName: 'text-warning',
    Icon: AlertTriangle,
  },
  critical: {
    label: 'Critical',
    iconClassName: 'text-destructive',
    Icon: ShieldAlert,
  },
};

function SeverityBadge({ severity }: { severity: string }) {
  const cfg = SEVERITY_CONFIG[severity] ?? SEVERITY_CONFIG.info;
  return (
    <StatusBadge status={severity} label={cfg.label} />
  );
}

function formatDate(d: string | null | undefined): string {
  if (!d) return '—';
  return new Date(d).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

const AUDIT_TABLE_HEADERS = [
  'Severity',
  'Action',
  'Organization',
  'Resource',
  'User',
  'IP Address',
  'Time',
];

const SYSTEM_TABLE_HEADERS = ['Severity', 'Action', 'Resource', 'Time'];

const SEVERITY_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'All severities' },
  { value: 'info', label: 'Info' },
  { value: 'warning', label: 'Warning' },
  { value: 'critical', label: 'Critical' },
];

// GAP-055 — audit rows carry a small fixed vocabulary in `resource`.
// Kept as a Select rather than free text so the operator can't miss
// an exact-match filter with a typo, and so the option list matches
// the actual audit vocabulary emitted by AuditService callers.
const RESOURCE_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'All resources' },
  { value: 'organisation', label: 'Organisation' },
  { value: 'user', label: 'User' },
  { value: 'invoice', label: 'Invoice' },
  { value: 'subscription', label: 'Subscription' },
  { value: 'project', label: 'Project' },
  { value: 'job', label: 'Job' },
  { value: 'connection', label: 'Connection' },
];

export default function PlatformAuditPage() {
  const [activeTab, setActiveTab] = useState<'audit' | 'system'>('audit');

  // ── Audit Log tab state ──────────────────────────────────────────────────
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState('');
  const [organisationId, setOrganisationId] = useState('all');
  const [userId, setUserId] = useState('all');
  const [severity, setSeverity] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [resource, setResource] = useState('all');

  const auditFilters = {
    search: search.trim() || undefined,
    organisationId: organisationId === 'all' ? undefined : organisationId,
    userId: userId === 'all' ? undefined : userId,
    resource: resource === 'all' ? undefined : resource,
    severity: severity === 'all' ? undefined : (severity as AuditSeverity),
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
  };

  const auditQuery = usePlatformAuditLogsQuery(page, pageSize, auditFilters);
  const auditStatsQuery = usePlatformAuditLogsQuery(1, 100, {});
  const orgsQuery = useOrgsQuery();
  const usersQuery = useUsersQuery();

  // ── System Log tab state ─────────────────────────────────────────────────
  const [sysPage, setSysPage] = useState(1);
  const [sysPageSize, setSysPageSize] = useState(10);
  const [sysSearch, setSysSearch] = useState('');

  const systemQuery = useSystemLogsQuery(
    sysPage,
    sysPageSize,
    sysSearch.trim(),
  );
  const systemStatsQuery = useSystemLogsQuery(1, 100, '');

  const orgNameById = useMemo(() => {
    const map = new Map<string, string>();
    (orgsQuery.data ?? []).forEach((org) => map.set(org.id, org.name));
    return map;
  }, [orgsQuery.data]);

  const auditRes = auditQuery.data;
  const auditLogs = auditRes?.data ?? [];
  const auditTotal = auditRes?.total ?? auditLogs.length;
  const auditTotalPages = Math.max(1, Math.ceil(auditTotal / pageSize));

  const systemRes = systemQuery.data;
  const systemLogs = systemRes?.data ?? [];
  const systemTotal = systemRes?.total ?? systemLogs.length;
  const systemTotalPages = Math.max(1, Math.ceil(systemTotal / sysPageSize));
  const isShowingStaleData =
    activeTab === 'audit'
      ? auditQuery.isError && Boolean(auditRes)
      : systemQuery.isError && Boolean(systemRes);

  const auditStatsLogs = auditStatsQuery.data?.data ?? [];
  const systemStatsLogs = systemStatsQuery.data?.data ?? [];
  const totalEvents =
    (auditStatsQuery.data?.total ?? auditStatsLogs.length) +
    (systemStatsQuery.data?.total ?? systemStatsLogs.length);
  const criticalCount =
    auditStatsLogs.filter((l) => l.severity === 'critical').length +
    systemStatsLogs.filter((l) => l.severity === 'critical').length;
  const orgsAffected = new Set(
    [...auditStatsLogs, ...systemStatsLogs]
      .map((l) => l.organisationId)
      .filter(Boolean),
  ).size;

  const hasActiveAuditFilters =
    !!search.trim() ||
    organisationId !== 'all' ||
    userId !== 'all' ||
    resource !== 'all' ||
    severity !== 'all' ||
    !!dateFrom ||
    !!dateTo;

  const handleSearchChange = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  const handlePageSizeChange = (size: number) => {
    setPageSize(size);
    setPage(1);
  };

  const handleSysSearchChange = (value: string) => {
    setSysSearch(value);
    setSysPage(1);
  };

  const handleSysPageSizeChange = (size: number) => {
    setSysPageSize(size);
    setSysPage(1);
  };

  const clearAuditFilters = () => {
    setSearch('');
    setOrganisationId('all');
    setUserId('all');
    setResource('all');
    setSeverity('all');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const handleExportCsv = async () => {
    // CAP-103 — stream CSV via the existing SA audit export
    // endpoint. Reuses the same filter params as the list.
    const response = await apiClient.get('/audit-logs/platform/export.csv', {
      params: auditFilters,
      responseType: 'blob',
    });
    const url = URL.createObjectURL(response.data as Blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="animate-fade-in-up w-full space-y-6">
      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as 'audit' | 'system')}
        className="space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList aria-label="Platform audit logs">
            <TabsTrigger value="audit">Audit Log</TabsTrigger>
            <TabsTrigger value="system">System Log</TabsTrigger>
          </TabsList>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
            >
              <Download className="size-4" aria-hidden />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                auditQuery.refetch();
                systemQuery.refetch();
              }}
              disabled={auditQuery.isFetching || systemQuery.isFetching}
            >
              <RefreshCw
                className={cn(
                  'size-4',
                  (auditQuery.isFetching || systemQuery.isFetching) &&
                    'animate-spin',
                )}
                aria-hidden
              />
              Refresh
            </Button>
          </div>
        </div>

        {isShowingStaleData && (
          <PageContextAlert
            variant="warning"
            title="Unable to refresh platform activity"
            description="You're viewing previously loaded data. Try refreshing again."
          />
        )}

        <StatCardGrid
          columns={3}
          stats={[
            {
              label: 'Total Events',
              value: totalEvents,
              icon: ClipboardList,
              tone: 'bg-primary/10 text-primary',
            },
            {
              label: 'Critical Events',
              value: criticalCount,
              icon: ShieldAlert,
              tone: 'bg-destructive/10 text-destructive',
            },
            {
              label: 'Organizations Affected',
              value: orgsAffected,
              icon: Building2,
              tone: 'bg-info/10 text-info',
            },
          ]}
        />

        <TabsContent value="audit" className="space-y-4">
          <ManagementCardHeader
            title="Audit Log"
            subtitle="Platform activity & actors"
            icon={ClipboardList}
            count={auditTotal}
            countLabel={auditTotal === 1 ? 'event' : 'events'}
            isLoading={auditQuery.isLoading}
          >
            <div className="flex flex-wrap items-center gap-1.5 xl:flex-nowrap xl:justify-end">
              <div className="w-full min-w-36 sm:w-40 xl:w-40 2xl:w-48">
                <InputGroup
                  uiSize="sm"
                  className="border-border/80 bg-card hover:border-foreground/25 focus-within:border-ring focus-within:ring-ring/15 dark:bg-card w-full min-w-0 transition-colors focus-within:ring-2"
                >
                  <InputGroupAddon>
                    <Search />
                  </InputGroupAddon>
                  <InputGroupInput
                    value={search}
                    onChange={(e) => handleSearchChange(e.target.value)}
                    placeholder="Search event, email, or resource…"
                    aria-label="Search platform activity by event type, actor email, or resource"
                    autoComplete="off"
                  />
                  {search && (
                    <InputGroupAddon align="inline-end">
                      <InputGroupButton
                        aria-label="Clear search"
                        onClick={() => handleSearchChange('')}
                      >
                        <X className="size-3.5" aria-hidden />
                      </InputGroupButton>
                    </InputGroupAddon>
                  )}
                </InputGroup>
              </div>

              <Select
                value={organisationId}
                onValueChange={(v) => {
                  setOrganisationId(v);
                  setPage(1);
                }}
              >
                <SelectTrigger
                  size="sm"
                  aria-label="Filter by organization"
                  className="border-border/80 bg-card hover:border-foreground/25 dark:bg-card w-full min-w-0 sm:w-32 xl:w-28 2xl:w-36 [&_[data-slot=select-value]]:truncate"
                >
                  <SelectValue placeholder="All organizations" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All organizations</SelectItem>
                  {(orgsQuery.data ?? []).map((org) => (
                    <SelectItem key={org.id} value={org.id}>
                      {org.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={userId}
                onValueChange={(v) => {
                  setUserId(v);
                  setPage(1);
                }}
              >
                <SelectTrigger
                  size="sm"
                  aria-label="Filter by user"
                  className="border-border/80 bg-card hover:border-foreground/25 dark:bg-card w-full min-w-0 sm:w-28 xl:w-24 2xl:w-32 [&_[data-slot=select-value]]:truncate"
                >
                  <SelectValue placeholder="All users" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All users</SelectItem>
                  {(usersQuery.data ?? []).map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={resource}
                onValueChange={(v) => {
                  setResource(v);
                  setPage(1);
                }}
              >
                <SelectTrigger
                  size="sm"
                  aria-label="Filter by resource"
                  className="border-border/80 bg-card hover:border-foreground/25 dark:bg-card w-full min-w-0 sm:w-28 xl:w-28 2xl:w-32 [&_[data-slot=select-value]]:truncate"
                >
                  <SelectValue placeholder="All resources" />
                </SelectTrigger>
                <SelectContent>
                  {RESOURCE_FILTER_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={severity}
                onValueChange={(v) => {
                  setSeverity(v);
                  setPage(1);
                }}
              >
                <SelectTrigger
                  size="sm"
                  aria-label="Filter by severity"
                  className="border-border/80 bg-card hover:border-foreground/25 dark:bg-card w-full min-w-0 sm:w-28 xl:w-24 2xl:w-28 [&_[data-slot=select-value]]:truncate"
                >
                  <SelectValue placeholder="All severities" />
                </SelectTrigger>
                <SelectContent>
                  {SEVERITY_FILTER_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <DateRangePicker
                value={{ from: dateFrom, to: dateTo }}
                onChange={(range) => {
                  setDateFrom(range.from ?? '');
                  setDateTo(range.to ?? '');
                  setPage(1);
                }}
                placeholder="Date range"
                className="h-8 w-full shrink-0 sm:w-32 xl:w-28 2xl:w-36"
              />

              {hasActiveAuditFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Clear filters"
                  title="Clear filters"
                  className="text-muted-foreground hover:text-foreground shrink-0 rounded-xl"
                  onClick={clearAuditFilters}
                >
                  <X className="size-3.5" aria-hidden />
                </Button>
              )}
            </div>
          </ManagementCardHeader>

          {auditQuery.isLoading ? (
            <Card className="overflow-hidden py-0">
              <SkeletonTable rows={8} columns={7} />
            </Card>
          ) : auditQuery.isError && !auditRes ? (
            <ErrorState onRetry={() => auditQuery.refetch()} />
          ) : auditLogs.length === 0 ? (
            <Card className="py-4">
              <EmptyState
                icon={ClipboardList}
                title={
                  hasActiveAuditFilters || page > 1
                    ? 'No platform activity matches your filters'
                    : 'No platform activity yet'
                }
                description={
                  hasActiveAuditFilters || page > 1
                    ? 'Try clearing filters or broadening your date range.'
                    : 'Platform-wide administrative and security activity will appear here.'
                }
                action={
                  hasActiveAuditFilters
                    ? {
                        label: 'Clear filters',
                        onClick: clearAuditFilters,
                        icon: X,
                      }
                    : null
                }
              />
            </Card>
          ) : (
            <Card className="overflow-hidden py-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {AUDIT_TABLE_HEADERS.map((h) => (
                        <TableHead
                          key={h}
                          className="whitespace-nowrap font-semibold"
                        >
                          {h}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {auditLogs.map((log, i) => (
                      <TableRow key={log.id ?? i}>
                        <TableCell className="py-2.5 whitespace-nowrap">
                          <SeverityBadge severity={log.severity ?? 'info'} />
                        </TableCell>
                        <TableCell className="py-2.5 font-medium whitespace-nowrap">
                          {log.action}
                        </TableCell>
                        <TableCell className="text-muted-foreground max-w-44 truncate py-2.5">
                          {log.organisationId
                            ? (orgNameById.get(log.organisationId) ??
                              log.organisationId.slice(0, 8))
                            : '—'}
                        </TableCell>
                        <TableCell className="text-muted-foreground py-2.5 whitespace-nowrap">
                          <span>{log.resource}</span>
                          {log.resourceId && (
                            <span className="bg-muted text-muted-foreground ml-1.5 rounded px-1.5 py-0.5 font-mono text-xs">
                              {String(log.resourceId).slice(0, 12)}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="py-2.5">
                          <div className="text-muted-foreground flex max-w-52 items-center gap-1.5">
                            <User className="size-3.5 shrink-0" aria-hidden />
                            <span className="truncate">
                              {log.userEmail ?? log.userId ?? '—'}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="text-muted-foreground py-2.5 font-mono text-xs whitespace-nowrap">
                          {log.ipAddress ?? '—'}
                        </TableCell>
                        <TableCell className="py-2.5 whitespace-nowrap">
                          <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                            <Clock className="size-3.5 shrink-0" aria-hidden />
                            {formatDate(log.createdAt)}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Card>
          )}

          {auditTotal > 0 && (
            <PaginationBar
              page={page}
              totalPages={auditTotalPages}
              total={auditTotal}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={handlePageSizeChange}
            />
          )}
        </TabsContent>

        <TabsContent value="system" className="space-y-4">
          <ManagementCardHeader
            title="System Log"
            subtitle="Operational and technical activity trail."
            icon={ClipboardList}
            count={systemTotal}
            countLabel={systemTotal === 1 ? 'event' : 'events'}
            isLoading={systemQuery.isLoading}
          >
            <div className="w-full min-w-48 sm:w-64">
              <InputGroup
                uiSize="sm"
                className="border-border/80 bg-card hover:border-foreground/25 focus-within:border-ring focus-within:ring-ring/15 dark:bg-card w-full min-w-0 transition-colors focus-within:ring-2"
              >
                <InputGroupAddon>
                  <Search />
                </InputGroupAddon>
                <InputGroupInput
                  value={sysSearch}
                  onChange={(e) => handleSysSearchChange(e.target.value)}
                  placeholder="Search system logs…"
                  aria-label="Search system logs"
                  autoComplete="off"
                />
                {sysSearch && (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      aria-label="Clear search"
                      onClick={() => handleSysSearchChange('')}
                    >
                      <X className="size-3.5" aria-hidden />
                    </InputGroupButton>
                  </InputGroupAddon>
                )}
              </InputGroup>
            </div>
          </ManagementCardHeader>

          {systemQuery.isLoading ? (
            <Card className="overflow-hidden py-0">
              <SkeletonTable rows={8} columns={4} />
            </Card>
          ) : systemQuery.isError && !systemRes ? (
            <ErrorState onRetry={() => systemQuery.refetch()} />
          ) : systemLogs.length === 0 ? (
            <Card className="py-4">
              <EmptyState
                icon={ClipboardList}
                title={
                  sysSearch.trim()
                    ? 'No system logs match your search'
                    : 'No system events yet'
                }
                description={
                  sysSearch.trim()
                    ? 'Try a different search term.'
                    : 'Operational and technical activity will appear here.'
                }
                action={
                  sysSearch.trim()
                    ? {
                        label: 'Clear search',
                        onClick: () => handleSysSearchChange(''),
                        icon: X,
                      }
                    : null
                }
              />
            </Card>
          ) : (
            <Card className="overflow-hidden py-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {SYSTEM_TABLE_HEADERS.map((h) => (
                        <TableHead
                          key={h}
                          className="whitespace-nowrap font-semibold"
                        >
                          {h}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {systemLogs.map((log, i) => (
                      <TableRow key={log.id ?? i}>
                        <TableCell className="py-2.5 whitespace-nowrap">
                          <SeverityBadge severity={log.severity ?? 'info'} />
                        </TableCell>
                        <TableCell className="py-2.5 font-medium whitespace-nowrap">
                          {log.action}
                        </TableCell>
                        <TableCell className="text-muted-foreground py-2.5 whitespace-nowrap">
                          <span>{log.resource}</span>
                          {log.resourceId && (
                            <span className="bg-muted text-muted-foreground ml-1.5 rounded px-1.5 py-0.5 font-mono text-xs">
                              {String(log.resourceId).slice(0, 12)}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="py-2.5 whitespace-nowrap">
                          <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                            <Clock className="size-3.5 shrink-0" aria-hidden />
                            {formatDate(log.createdAt)}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Card>
          )}

          {systemTotal > 0 && (
            <PaginationBar
              page={sysPage}
              totalPages={systemTotalPages}
              total={systemTotal}
              pageSize={sysPageSize}
              onPageChange={setSysPage}
              onPageSizeChange={handleSysPageSizeChange}
            />
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
