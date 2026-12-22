import { LifeBuoy, Mail, User } from 'lucide-react';
import { useParams } from 'react-router-dom';

import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import StatusBadge from '@/components/shared/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import OrganisationNotesCard from '@/pages/superadmin/organisations/OrganisationNotesCard';
import { useSuperAdminOrganisationQuery } from '@/queries/useSuperAdmin';

export default function OrganisationSupportPage() {
  const { organisationId } = useParams<{ organisationId: string }>();
  const orgQuery = useSuperAdminOrganisationQuery(organisationId);

  if (!organisationId) {
    return (
      <EmptyState
        icon={LifeBuoy}
        title="Missing organisation id"
        description="This route requires an organisation identifier in the URL."
      />
    );
  }

  if (orgQuery.isLoading) {
    return (
      <div className="flex min-h-64 items-center justify-center">
        <Spinner className="size-5" />
      </div>
    );
  }

  if (orgQuery.isError) {
    return (
      <ErrorState
        title="Could not load support details"
        error={orgQuery.error}
        onRetry={() => orgQuery.refetch()}
      />
    );
  }

  const org = orgQuery.data;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[21rem_minmax(0,1fr)] lg:items-start">
        <Card size="sm">
          <CardHeader visualLevel="section">
            <CardTitle className="flex items-center gap-2.5 text-sm font-semibold">
              <span className="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-xl">
                <LifeBuoy className="size-4" aria-hidden="true" />
              </span>
              Support &amp; Escalation
            </CardTitle>
            <CardDescription className="text-xs">
              Tenant escalation contact and operational standing
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="border-border/60 bg-muted/20 space-y-3 rounded-xl border p-3.5">
              <span className="text-muted-foreground block text-[11px] font-semibold tracking-wider uppercase">
                Primary Contact
              </span>
              {org?.owner ? (
                <div className="space-y-3">
                  <div className="flex items-start gap-2.5">
                    <span className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-lg">
                      <User className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-foreground truncate text-sm font-semibold">
                        {org.owner.fullName || 'Workspace Owner'}
                      </p>
                      <p className="text-muted-foreground break-all text-xs">
                        {org.owner.email}
                      </p>
                    </div>
                  </div>
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="h-8 w-full gap-1.5 text-xs"
                  >
                    <a
                      href={`mailto:${org.owner.email}?subject=Synkazo Support for ${encodeURIComponent(org.name)}`}
                    >
                      <Mail className="size-3.5" aria-hidden="true" />
                      Email Customer
                    </a>
                  </Button>
                </div>
              ) : (
                <p className="text-muted-foreground text-xs">
                  No primary contact assigned.
                </p>
              )}
            </div>

            <div className="border-border/60 bg-muted/20 space-y-2.5 rounded-xl border p-3.5">
              <span className="text-muted-foreground block text-[11px] font-semibold tracking-wider uppercase">
                Account Overview
              </span>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Support Tier</span>
                <Badge variant="secondary" size="sm">
                  {org?.plan.name ?? 'Standard'}
                </Badge>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Account Status</span>
                {org && <StatusBadge status={org.status} size="sm" />}
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Work Execution</span>
                <StatusBadge
                  status={org?.syncHealth?.isWorkHeld ? 'paused' : 'active'}
                  label={org?.syncHealth?.isWorkHeld ? 'Held' : 'Active'}
                  size="sm"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Billing Standing</span>
                <StatusBadge
                  status={org?.paymentHoldActive ? 'error' : 'active'}
                  label={org?.paymentHoldActive ? 'Payment hold' : 'Good standing'}
                  size="sm"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <div>
          <OrganisationNotesCard
            organisationId={organisationId}
            category="support"
          />
        </div>
      </div>
    </div>
  );
}
