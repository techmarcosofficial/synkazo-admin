import PageContextAlert from '@/components/shared/PageContextAlert';
import { usePlanQuery } from '@/queries/useBilling';
import type { OverLimitResource, OverLimitSummary } from '@/types/billing';

function isResourceOverLimit(resource?: OverLimitResource | null): boolean {
  return (
    !!resource?.over &&
    (resource.limit == null || resource.count > resource.limit)
  );
}

/** True only when at least one tracked resource strictly exceeds its plan limit. */
export function hasOverLimitResource(
  over?: OverLimitSummary | null,
): boolean {
  if (!over?.isOverLimit) return false;
  return (
    isResourceOverLimit(over.projects) ||
    isResourceOverLimit(over.jobs) ||
    isResourceOverLimit(over.teamMembers)
  );
}

/**
 * Soft-lock notice shown when an org holds more resources than its current plan allows
 * (e.g. after a downgrade). Backend already blocks new creation / extra runs; this just
 * tells the user why and how to resolve it.
 */
export default function OverLimitBanner() {
  const { data } = usePlanQuery();
  if (!hasOverLimitResource(data?.overLimit)) return null;
  const over = data!.overLimit!;

  const parts: string[] = [];
  if (isResourceOverLimit(over.projects))
    parts.push(
      `${over.projects.count} projects (limit ${over.projects.limit})`,
    );
  if (isResourceOverLimit(over.jobs))
    parts.push(`${over.jobs.count} sync jobs (limit ${over.jobs.limit})`);
  if (isResourceOverLimit(over.teamMembers))
    parts.push(
      `${over.teamMembers.count} team members (limit ${over.teamMembers.limit})`,
    );

  if (parts.length === 0) return null;

  return (
    <PageContextAlert
      variant="warning"
      dismissKey="account:over-plan-limit"
      title={`You're over your ${data!.planName} plan limit`}
      description={
        <>
          You currently have {parts.join(', ')}. New creation and syncing on the
          extra items are paused.{' '}
          <a
            href={`${import.meta.env.VITE_FRONTEND_URL}/pricing`}
            className="text-primary hover:underline"
          >
            Upgrade
          </a>{' '}
          or remove the extras to resume.
        </>
      }
    />
  );
}
