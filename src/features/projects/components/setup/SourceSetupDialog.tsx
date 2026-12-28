import { CheckCircle2, CircleHelp } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { PlatformIcon } from '@/components/platform';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  PlatformPairField,
  SyncModeField,
} from '@/features/projects/components/create';
import { usePlatforms } from '@/features/projects/hooks';
import { useSynkazoAuth } from '@/lib/synkazoAuth';
import { useGuideStore } from '@/features/guide';
import { showToast } from '@/lib/toast';
import {
  useProjectsQuery,
  useUpdateProjectMutation,
} from '@/queries/useProjects';
import type { PlatformId } from '@/types/connection';
import type { ProjectSyncMode } from '@/types/project';

/**
 * Non-closable, one-time source-platform picker. Shown to an org admin as soon as
 * they land anywhere in the app with a project that has a HubSpot destination but
 * no source platform yet — i.e. a fresh HubSpot Marketplace install, after pricing
 * / checkout / login. The user MUST pick a source before doing anything else; on
 * Continue the choice is persisted (source is immutable thereafter) and they're
 * dropped onto that project's Connections tab to enter the source credentials.
 *
 * Mounted once in AppLayout.
 */
export default function SourceSetupDialog() {
  const { hasRole } = useSynkazoAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const canManage = hasRole('org_admin');
  const guidePaused = useGuideStore((s) => s.paused);
  const setSourceSetupOpen = useGuideStore((s) => s.setSourceSetupOpen);
  const checkoutParams = new URLSearchParams(location.search);
  const billingTourStarting =
    location.pathname.startsWith('/organization/billing') &&
    checkoutParams.get('checkout') === 'success' &&
    checkoutParams.get('first_checkout') === 'true';

  const { data: projects = [] } = useProjectsQuery({ enabled: canManage });
  const { data: platforms = [], isLoading: platformsLoading } = usePlatforms();
  const updateProject = useUpdateProjectMutation();

  const [source, setSource] = useState<PlatformId | ''>('');
  const [syncMode, setSyncMode] = useState<ProjectSyncMode | ''>('');
  const [completedProjectIds, setCompletedProjectIds] = useState<string[]>([]);

  // The first project still awaiting a source. Destination is always HubSpot, so
  // a missing source is the only thing that can be unset at this stage.
  const pendingProject = useMemo(
    () =>
      projects.find(
        (p) => !p.sourcePlatformId && !completedProjectIds.includes(p.id),
      ),
    [projects, completedProjectIds],
  );
  const showDialog =
    canManage && !!pendingProject && !guidePaused && !billingTourStarting;
  useEffect(() => {
    setSourceSetupOpen(showDialog);
    return () => setSourceSetupOpen(false);
  }, [showDialog, setSourceSetupOpen]);

  const platformOptions = useMemo(
    () => platforms.map((p) => ({ platformId: p.platformId, label: p.label })),
    [platforms],
  );
  // Many sources -> one HubSpot destination: source options exclude HubSpot,
  // destination is the single fixed HubSpot entry (already connected by install).
  const sourcePlatformOptions = useMemo(
    () => platformOptions.filter((p) => p.platformId !== 'hubspot'),
    [platformOptions],
  );
  const destPlatformOptions = useMemo(() => {
    const hubspot = platformOptions.find((p) => p.platformId === 'hubspot');
    return [hubspot ?? { platformId: 'hubspot' as const, label: 'HubSpot' }];
  }, [platformOptions]);

  if (!showDialog || !pendingProject) return null;

  const handleFinish = () => {
    if (!source || !syncMode) return;
    const projectId = pendingProject.id;
    updateProject.mutate(
      { id: projectId, data: { sourcePlatformId: source, syncMode } },
      {
        onSuccess: () => {
          setCompletedProjectIds((prev) =>
            prev.includes(projectId) ? prev : [...prev, projectId],
          );
          showToast.success('Source platform set.');
          navigate(`/projects/${projectId}?tab=connections`);
        },
        onError: () =>
          showToast.error(
            "Couldn't set the source platform. Please try again.",
          ),
      },
    );
  };

  return (
    <Dialog open>
      <DialogContent
        size="xl"
        showCloseButton={false}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-1.5">
            Choose your source platform
            <TooltipProvider delayDuration={150}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    className="text-muted-foreground hover:text-foreground"
                    aria-label="About choosing your source platform"
                  >
                    <CircleHelp className="size-4" aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent
                  side="right"
                  className="max-w-xs px-3.5 py-2.5 text-xs leading-relaxed font-normal"
                >
                  <p className="text-left">
                    HubSpot is connected as your destination. Pick the platform
                    synkazo should read records from to finish setting up{' '}
                    <span className="font-semibold">{pendingProject.name}</span>
                    . This choice is permanent.
                  </p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </DialogTitle>
          <DialogDescription className="sr-only">
            HubSpot is connected as your destination. Pick the platform synkazo
            should read records from to finish setting up {pendingProject.name}.
            This choice is permanent.
          </DialogDescription>
        </DialogHeader>

        <PlatformPairField
          sourceValue={source}
          destValue="hubspot"
          syncMode={syncMode}
          platforms={platformOptions}
          sourcePlatforms={sourcePlatformOptions}
          destPlatforms={destPlatformOptions}
          disabled={platformsLoading}
          destDisabled
          destCardClassName="border-success bg-success/5"
          onSourceChange={(value) => setSource(value)}
          onDestChange={() => {}}
        />

        <SyncModeField
          value={syncMode}
          onChange={setSyncMode}
          disabled={platformsLoading || updateProject.isPending}
        />

        <div className="flex items-center justify-between gap-3">
          <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <PlatformIcon platformId="hubspot" size={16} />
            <CheckCircle2 className="text-success size-3.5" /> HubSpot already
            connected
          </div>
          <Button
            type="button"
            onClick={handleFinish}
            disabled={!source || !syncMode || updateProject.isPending}
          >
            {updateProject.isPending ? 'Saving…' : 'Continue'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
