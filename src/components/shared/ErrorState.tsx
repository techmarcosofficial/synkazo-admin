import { AlertTriangle, Lock, RefreshCw } from 'lucide-react';

import EmptyState from '@/components/shared/EmptyState';
import { getUserFriendlyError, isForbiddenError } from '@/lib/errorMessages';

interface ErrorStateProps {
  title?: string;
  description?: string;
  error?: unknown;
  onRetry?: () => void;
}

// Shared "something went wrong" state for failed queries — wraps EmptyState
// so error UI shares the same shell as the empty-state UI.
export default function ErrorState({
  title,
  description,
  error,
  onRetry,
}: ErrorStateProps) {
  const forbidden = isForbiddenError(error);
  const resolvedTitle =
    title ?? (forbidden ? 'Permission required' : 'Something went wrong');
  const resolvedDescription =
    description ??
    (forbidden
      ? getUserFriendlyError(
          error as Parameters<typeof getUserFriendlyError>[0],
        )
      : "We couldn't load this data. Please try again.");

  return (
    <EmptyState
      icon={forbidden ? Lock : AlertTriangle}
      title={resolvedTitle}
      description={resolvedDescription}
      action={
        onRetry && !forbidden
          ? { label: 'Retry', icon: RefreshCw, onClick: onRetry }
          : null
      }
    />
  );
}
