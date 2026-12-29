import { Clock, Eye, Mail, Megaphone, Plus, RefreshCw, X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { toast } from 'sonner';

import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import ManagementCardHeader from '@/components/shared/ManagementCardHeader';
import ManagementToolbar from '@/components/shared/ManagementToolbar';
import PaginationBar from '@/components/shared/PaginationBar';
import SkeletonTable from '@/components/shared/skeletons/SkeletonTable';
import SharedStatusBadge, { type Tone } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import {
  useLeadNotificationSettingsQuery,
  useLeadsQuery,
  useUpdateLeadMutation,
  useUpdateLeadNotificationSettingsMutation,
} from '@/queries/useLeads';
import type { Lead, LeadStatus } from '@/types/lead';

const STATUS_LABELS: Record<LeadStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  qualified: 'Qualified',
  closed: 'Closed',
  spam: 'Spam',
};

const STATUS_TONES: Record<LeadStatus, Tone> = {
  new: 'info',
  contacted: 'warning',
  qualified: 'success',
  closed: 'muted',
  spam: 'danger',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function StatusBadge({ status }: { status: LeadStatus }) {
  return (
    <SharedStatusBadge status={status} label={STATUS_LABELS[status]} tone={STATUS_TONES[status]} />
  );
}

function formatDate(value: string) {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function LeadDrawer({
  lead,
  onClose,
}: {
  lead: Lead | null;
  onClose: () => void;
}) {
  const [status, setStatus] = useState<LeadStatus | undefined>();
  const [notes, setNotes] = useState<string | undefined>();
  const update = useUpdateLeadMutation();

  useEffect(() => {
    setStatus(undefined);
    setNotes(undefined);
  }, [lead?.id]);

  const save = async () => {
    if (!lead) return;
    try {
      await update.mutateAsync({
        id: lead.id,
        status: status ?? lead.status,
        adminNotes: notes ?? lead.adminNotes ?? '',
      });
      toast.success('Lead updated');
      onClose();
    } catch {
      toast.error('Could not update this lead. Please try again.');
    }
  };

  return (
    <Sheet open={!!lead} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        {lead && (
          <>
            <SheetHeader>
              <SheetTitle>{lead.name}</SheetTitle>
              <SheetDescription>{lead.email}</SheetDescription>
            </SheetHeader>
            <div className="space-y-6 px-6 pb-6">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
                <div>
                  <dt className="text-muted-foreground">Company</dt>
                  <dd className="mt-1 font-medium">{lead.company || '—'}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Platforms</dt>
                  <dd className="mt-1 font-medium">{lead.platforms || '—'}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Source</dt>
                  <dd className="mt-1 font-medium">{lead.source}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Submitted</dt>
                  <dd className="mt-1 font-medium">
                    {formatDate(lead.createdAt)}
                  </dd>
                </div>
              </dl>
              <div>
                <p className="text-muted-foreground text-sm">
                  What they want to sync
                </p>
                <p className="mt-1 text-sm leading-6 whitespace-pre-wrap">
                  {lead.message || 'No details provided.'}
                </p>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="lead-status">
                  Status
                </label>
                <Select
                  value={status ?? lead.status}
                  onValueChange={(value) => setStatus(value as LeadStatus)}
                >
                  <SelectTrigger id="lead-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(STATUS_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="lead-notes">
                  Internal notes
                </label>
                <Textarea
                  id="lead-notes"
                  value={notes ?? lead.adminNotes ?? ''}
                  onChange={(event) => setNotes(event.target.value)}
                  maxLength={5000}
                  className="field-sizing-fixed min-h-28 min-w-0 [overflow-wrap:anywhere]"
                  placeholder="Add internal context or next steps"
                />
              </div>
            </div>
            <SheetFooter>
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button onClick={save} disabled={update.isPending}>
                {update.isPending ? 'Saving…' : 'Save changes'}
              </Button>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function LeadNotificationSettingsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const settingsQuery = useLeadNotificationSettingsQuery(open);
  const updateSettings = useUpdateLeadNotificationSettingsMutation();
  const [additionalRecipients, setAdditionalRecipients] = useState<string[]>(
    [],
  );
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');

  useEffect(() => {
    if (!open || !settingsQuery.data) return;
    setAdditionalRecipients(settingsQuery.data.additionalRecipients);
    setEmail('');
    setEmailError('');
  }, [open, settingsQuery.data]);

  const addRecipient = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const recipient = email.trim().toLowerCase();

    if (!EMAIL_PATTERN.test(recipient)) {
      setEmailError('Enter a valid email address.');
      return;
    }
    if (settingsQuery.data?.defaultRecipients.includes(recipient)) {
      setEmailError('This active Super Admin already receives notifications.');
      return;
    }
    if (additionalRecipients.includes(recipient)) {
      setEmailError('This email address has already been added.');
      return;
    }
    if (additionalRecipients.length >= 20) {
      setEmailError('You can add up to 20 notification recipients.');
      return;
    }

    setAdditionalRecipients((current) => [...current, recipient].sort());
    setEmail('');
    setEmailError('');
  };

  const save = async () => {
    try {
      await updateSettings.mutateAsync(additionalRecipients);
      toast.success('Lead notification recipients updated');
      onOpenChange(false);
    } catch {
      toast.error(
        'Could not update notification recipients. Please try again.',
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" className="grid-cols-[minmax(0,1fr)] [&>*]:min-w-0">
        <DialogHeader>
          <DialogTitle>Lead notification emails</DialogTitle>
          <DialogDescription>
            Active Super Admins receive new leads only when no additional
            recipients are configured below.
          </DialogDescription>
        </DialogHeader>

        {settingsQuery.isLoading ? (
          <p className="text-muted-foreground text-sm">Loading recipients…</p>
        ) : settingsQuery.isError ? (
          <p className="text-destructive text-sm">
            Could not load notification recipients. Close this dialog and try
            again.
          </p>
        ) : (
          <div className="space-y-5">
            <div className="space-y-2">
              <p className="text-sm font-medium">Fallback recipients</p>
              {settingsQuery.data?.defaultRecipients.length ? (
                <ul className="text-muted-foreground space-y-1 text-sm">
                  {settingsQuery.data.defaultRecipients.map((recipient) => (
                    <li key={recipient}>{recipient}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground text-sm">
                  No active Super Admin email addresses are available for the
                  fallback list.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">Notification recipients</p>
              <form className="flex gap-2" onSubmit={addRecipient}>
                <Input
                  type="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setEmailError('');
                  }}
                  placeholder="name@company.com"
                  aria-describedby={
                    emailError ? 'lead-recipient-error' : undefined
                  }
                  aria-invalid={Boolean(emailError)}
                />
                <Button
                  type="submit"
                  variant="outline"
                  disabled={!email.trim()}
                >
                  <Plus />
                  Add
                </Button>
              </form>
              {emailError && (
                <p
                  id="lead-recipient-error"
                  className="text-destructive text-sm"
                >
                  {emailError}
                </p>
              )}

              {additionalRecipients.length > 0 ? (
                <ul className="space-y-2" aria-label="Notification recipients">
                  {additionalRecipients.map((recipient) => (
                    <li
                      key={recipient}
                      className="bg-muted flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm"
                    >
                      <span className="min-w-0 truncate">{recipient}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="shrink-0"
                        onClick={() =>
                          setAdditionalRecipients((current) =>
                            current.filter(
                              (emailAddress) => emailAddress !== recipient,
                            ),
                          )
                        }
                        aria-label={`Remove ${recipient}`}
                      >
                        <X />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground text-sm">
                  No notification recipients configured. Active Super Admins
                  will receive new leads.
                </p>
              )}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={save}
            disabled={
              settingsQuery.isLoading ||
              settingsQuery.isError ||
              updateSettings.isPending
            }
          >
            {updateSettings.isPending ? 'Saving…' : 'Save changes'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function MarketingPage() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [status, setStatus] = useState<LeadStatus | 'all'>('all');
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [notificationSettingsOpen, setNotificationSettingsOpen] =
    useState(false);
  const leadsQuery = useLeadsQuery(
    page,
    pageSize,
    status === 'all' ? undefined : status,
    debouncedSearch || undefined,
  );
  const leads = leadsQuery.data?.data ?? [];
  const total = leadsQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const resetPage = () => setPage(1);
  const hasActiveFilters = !!search.trim() || status !== 'all';
  const isUnfilteredEmpty = leads.length === 0 && !hasActiveFilters;

  useEffect(() => {
    const timeout = window.setTimeout(
      () => setDebouncedSearch(search.trim()),
      300,
    );
    return () => window.clearTimeout(timeout);
  }, [search]);

  const clearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setStatus('all');
    resetPage();
  };

  return (
    <div className="animate-fade-in-up w-full space-y-4">
      <ManagementCardHeader
        title="Marketing"
        subtitle="Demo requests submitted through the marketing website."
        icon={Megaphone}
        count={total}
        countLabel={total === 1 ? 'lead' : 'leads'}
        isLoading={leadsQuery.isLoading}
        action={
          <Button onClick={() => setNotificationSettingsOpen(true)}>
            <Mail aria-hidden />
            Lead email settings
          </Button>
        }
      >
        <ManagementToolbar
          directoryLayout
          filterCount={1}
          searchValue={search}
          onSearchChange={(value) => {
            setSearch(value);
            resetPage();
          }}
          searchPlaceholder="Search demo requests…"
          searchLabel="Search demo requests"
          filters={
            <Select
              value={status}
              onValueChange={(value) => {
                setStatus(value as LeadStatus | 'all');
                resetPage();
              }}
            >
              <SelectTrigger
                size="sm"
                aria-label="Filter leads by status"
                className="border-border/80 bg-card hover:border-foreground/25 dark:bg-card w-full min-w-0 [&_[data-slot=select-value]]:truncate"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {Object.entries(STATUS_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
          filtersTrailing={
            <div className="flex shrink-0 items-center gap-1">
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Clear filters"
                  title="Clear filters"
                  className="text-muted-foreground hover:text-foreground shrink-0 rounded-xl"
                  onClick={clearFilters}
                >
                  <X className="size-3.5" aria-hidden />
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 rounded-xl"
                onClick={() => leadsQuery.refetch()}
                disabled={leadsQuery.isFetching}
              >
                <RefreshCw
                  className={cn(
                    'size-3.5',
                    leadsQuery.isFetching && 'animate-spin',
                  )}
                  aria-hidden
                />
                Refresh
              </Button>
            </div>
          }
        />
      </ManagementCardHeader>

      {leadsQuery.isLoading ? (
        <Card className="overflow-hidden py-0">
          <SkeletonTable rows={8} columns={6} />
        </Card>
      ) : leadsQuery.isError && !leadsQuery.data ? (
        <ErrorState onRetry={() => leadsQuery.refetch()} />
      ) : isUnfilteredEmpty ? (
        <Card className="py-4">
          <EmptyState
            icon={Megaphone}
            title="No demo requests yet"
            description="New website demo requests will appear here."
          />
        </Card>
      ) : leads.length === 0 ? (
        <Card className="py-4">
          <EmptyState
            icon={Megaphone}
            title="No demo requests match your filters"
            description="Try a different search or status filter."
            action={{
              onClick: clearFilters,
              icon: X,
              label: 'Clear filters',
            }}
          />
        </Card>
      ) : (
        <Card className="overflow-hidden py-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Contact</TableHead>
                  <TableHead>Company / platforms</TableHead>
                  <TableHead>Request</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Time</TableHead>
                  <TableHead className="w-20 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {leads.map((lead) => (
                  <TableRow key={lead.id}>
                    <TableCell className="py-2.5">
                      <div className="font-medium">{lead.name}</div>
                      <div className="text-muted-foreground text-sm">
                        {lead.email}
                      </div>
                    </TableCell>
                    <TableCell className="py-2.5">
                      <div>{lead.company || '—'}</div>
                      <div className="text-muted-foreground text-sm">
                        {lead.platforms || '—'}
                      </div>
                    </TableCell>
                    <TableCell className="max-w-72 py-2.5">
                      <p className="line-clamp-2">{lead.message || '—'}</p>
                    </TableCell>
                    <TableCell className="py-2.5 whitespace-nowrap">
                      <StatusBadge status={lead.status} />
                    </TableCell>
                    <TableCell className="text-muted-foreground py-2.5 text-sm whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3.5" aria-hidden />
                        {formatDate(lead.createdAt)}
                      </span>
                    </TableCell>
                    <TableCell className="py-2.5 text-right">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => setSelectedLead(lead)}
                        aria-label={`View ${lead.name}`}
                      >
                        <Eye className="size-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      {total > 0 && (
        <PaginationBar
          page={page}
          totalPages={totalPages}
          total={total}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            resetPage();
          }}
          disabled={leadsQuery.isFetching}
        />
      )}

      <LeadDrawer lead={selectedLead} onClose={() => setSelectedLead(null)} />
      <LeadNotificationSettingsDialog
        open={notificationSettingsOpen}
        onOpenChange={setNotificationSettingsOpen}
      />
    </div>
  );
}
