import { usersApi } from '@/api/users';

import type { GuideStatus } from './guideStore';

let timer: ReturnType<typeof setTimeout> | null = null;

export function syncGuideToServer(state: {
  status: GuideStatus;
  projectId: string | null;
  jobId: string | null;
}) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    usersApi
      .updateMe({ onboardingState: state })
      .catch(() => {});
  }, 300);
}
