import { useQuery } from '@tanstack/react-query';
import { platformAnalyticsApi } from '@/api/platformAnalytics';
import type { AnalyticsFilters } from '@/types/platformAnalytics';

export function usePlatformAnalytics(
  filters: AnalyticsFilters,
  enabled = true,
  opts?: { refetchIntervalMs?: number },
) {
  return useQuery({
    queryKey: ['superAdmin', 'platform', 'analytics', 'v1', filters],
    queryFn: () => platformAnalyticsApi.overview(filters),
    enabled,
    staleTime: 15_000,
    refetchInterval: (query) => {
      if (opts?.refetchIntervalMs != null) return opts.refetchIntervalMs;
      const running =
        query.state.data?.sections.processing?.totals.running ?? 0;
      return running > 0 ? 10_000 : 30_000;
    },
    refetchIntervalInBackground: false,
  });
}
