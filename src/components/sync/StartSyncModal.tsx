import { Info, XIcon } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

import type { SyncRunDirection } from '@/api/jobs';
import { ChoiceCardItem } from '@/components/form/ChoiceCard';
import StatusBadge from '@/components/shared/StatusBadge';
import LimitSyncModal from '@/components/sync/LimitSyncModal';
import RunConfirmModal from '@/components/sync/RunConfirmModal';
import SyncAllTab from '@/components/sync/SyncAllTab';
import InfoTip from '@/components/shared/InfoTip';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { RadioGroup } from '@/components/ui/radio-group';
import type { ExtJob } from '@/features/jobs/hooks/useJobDetail';
import type { ProjectEnvironment, SyncRun } from '@/types';

interface StartSyncModalProps {
  projectId: string;
  jobId: string;
  job: ExtJob;
  hasBaseline: boolean;
  environment?: ProjectEnvironment;
  sourcePlatformId?: string | null;
  pipelineRequired?: boolean;
  pipelineConfigured?: boolean;
  onGoToPipeline: () => void;
  onClose: () => void;
  onViewDetails?: (runId?: string) => void;
  onRunNow: () => void;
  onLimitSyncStarted?: () => void;
  onLimitSyncDone: () => void;
  onSyncAll: (range: {
    startDate?: string;
    endDate?: string;
    startingCustomerId?: number;
    direction?: SyncRunDirection;
  }) => void;
  disabled?: boolean;
  /** Renders the same run workflow directly inside a parent surface. */
  embedded?: boolean;
  /** Active limited sync run in progress — keeps Run Sync showing live progress across reloads. */
  activeLimitRun?: SyncRun | null;
}

function ManualSyncContent({
  projectId,
  jobId,
  job,
  hasBaseline,
  environment,
  sourcePlatformId,
  pipelineRequired = false,
  pipelineConfigured = true,
  onGoToPipeline,
  onClose,
  onViewDetails,
  onRunNow,
  onLimitSyncStarted,
  onLimitSyncDone,
  onSyncAll,
  disabled = false,
  embedded = false,
  activeLimitRun = null,
  onFooterChange,
}: StartSyncModalProps & { onFooterChange?: (footer: ReactNode) => void }) {
  const isSandbox = environment === 'sandbox';
  const [runType, setRunType] = useState<'all' | 'limited'>(
    activeLimitRun || !hasBaseline ? 'limited' : 'all',
  );
  const [limitSyncStep, setLimitSyncStep] = useState<
    'config' | 'running' | 'done'
  >(activeLimitRun ? 'running' : 'config');

  useEffect(() => {
    if (activeLimitRun) {
      setRunType('limited');
    }
  }, [activeLimitRun]);
  const [showIncrementalRun, setShowIncrementalRun] = useState(false);
  // Two-way jobs: a manual run syncs one leg only, chosen here.
  const isTwoWay = job?.syncDirection === 'two_way';
  const [direction, setDirection] = useState<SyncRunDirection>('a_to_b');

  const isLimitRunningOrDone =
    runType === 'limited' && limitSyncStep !== 'config';

  return (
    <div className="space-y-3 p-3">
      {!job?.isEnabled && !isLimitRunningOrDone && (
        <Alert className="border-primary/30 bg-primary/5 text-foreground px-3 py-2">
          <Info className="text-primary size-4 shrink-0" />
          <AlertDescription className="flex items-center gap-1.5 text-xs">
            <strong className="text-foreground font-semibold">
              Starting this sync activates the job
            </strong>
            <InfoTip>
              This sync job is currently inactive. Starting the sync activates
              it automatically so records can move between your platforms.
            </InfoTip>
          </AlertDescription>
        </Alert>
      )}

      {!isLimitRunningOrDone && (
        <div className="space-y-1.5">
          <p className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
            What records do you want to sync?
          </p>

          <RadioGroup
            value={runType}
            onValueChange={(value) => setRunType(value as 'all' | 'limited')}
            className="grid gap-2 sm:grid-cols-2"
          >
            <ChoiceCardItem
              value="limited"
              id="manual-run-limited"
              title="Limited run"
              description={
                !hasBaseline && isSandbox
                  ? 'Recommended for first test run'
                  : 'Sync a controlled number of records'
              }
              disabled={disabled}
            />
            <ChoiceCardItem
              value="all"
              id="manual-run-all"
              title="All records"
              description={
                !hasBaseline
                  ? 'Initial sync: import all historical records'
                  : 'Sync all available records'
              }
              disabled={disabled}
            />
          </RadioGroup>
        </div>
      )}

      {isTwoWay && !isLimitRunningOrDone && (
        <div className="space-y-1.5">
          <p className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
            Which direction?
          </p>
          <RadioGroup
            value={direction}
            onValueChange={(value) => setDirection(value as SyncRunDirection)}
            className="grid gap-2 sm:grid-cols-2"
          >
            <ChoiceCardItem
              value="a_to_b"
              id="manual-run-a_to_b"
              title={`${job.sourceObject} → ${job.destObject}`}
              description="Source to destination"
              disabled={disabled}
            />
            <ChoiceCardItem
              value="b_to_a"
              id="manual-run-b_to_a"
              title={`${job.destObject} → ${job.sourceObject}`}
              description="Destination back to source"
              disabled={disabled}
            />
          </RadioGroup>
          <p className="text-muted-foreground text-xs">
            Manual runs only create and update records — they never delete or
            deactivate anything.
          </p>
        </div>
      )}

      <div className="min-w-0">
        {runType === 'all' ? (
          <div className="space-y-3">
            <SyncAllTab
              projectId={projectId}
              jobId={jobId}
              job={job}
              sourcePlatformId={sourcePlatformId}
              direction={isTwoWay ? direction : undefined}
              onConfirm={(range) =>
                onSyncAll(isTwoWay ? { ...range, direction } : range)
              }
              onClose={onClose}
              onViewOverview={embedded ? onClose : undefined}
              pipelineRequired={pipelineRequired}
              pipelineConfigured={pipelineConfigured}
              onGoToPipeline={onGoToPipeline}
              disabled={disabled}
              onFooterChange={onFooterChange}
            />
          </div>
        ) : (
          <LimitSyncModal
            embedded
            compact
            environment={environment}
            sourcePlatformId={sourcePlatformId}
            projectId={projectId}
            jobId={jobId}
            job={job}
            onClose={onClose}
            onViewDetails={onViewDetails}
            onStarted={onLimitSyncStarted}
            onDone={onLimitSyncDone}
            onStepChange={setLimitSyncStep}
            pipelineRequired={pipelineRequired}
            pipelineConfigured={pipelineConfigured}
            onGoToPipeline={onGoToPipeline}
            disabled={disabled}
            onFooterChange={onFooterChange}
            activeRun={activeLimitRun}
            direction={isTwoWay ? direction : undefined}
          />
        )}
      </div>

      {showIncrementalRun && (
        <RunConfirmModal
          mode="runNow"
          projectId={projectId}
          jobId={jobId}
          job={job}
          environment={environment}
          onClose={() => setShowIncrementalRun(false)}
          onConfirm={() => {
            setShowIncrementalRun(false);
            onRunNow();
          }}
          pipelineRequired={pipelineRequired}
          pipelineConfigured={pipelineConfigured}
          onGoToPipeline={onGoToPipeline}
        />
      )}
    </div>
  );
}

export default function StartSyncModal(props: StartSyncModalProps) {
  const [footerContent, setFooterContent] = useState<ReactNode>(null);
  const isSandbox = props.environment === 'sandbox';

  if (props.embedded) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ManualSyncContent {...props} onFooterChange={setFooterContent} />
        </div>
        {footerContent && (
          <div className="border-border/60 bg-muted/20 mt-3 flex shrink-0 flex-col-reverse gap-2 border-t px-5 py-3 sm:flex-row sm:justify-end">
            {footerContent}
          </div>
        )}
      </div>
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent
        size="md"
        padding="none"
        showCloseButton={false}
        className="flex max-h-[90vh] flex-col gap-0 overflow-hidden rounded-3xl sm:rounded-4xl"
      >
        <DialogHeader className="shrink-0 flex-row items-center justify-between gap-4 border-b px-5 py-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <DialogTitle className="text-base leading-tight font-semibold">
                Run manually
              </DialogTitle>
              {props.environment && (
                <StatusBadge
                  status={props.environment}
                  label={isSandbox ? 'Test' : 'Live'}
                  title={
                    isSandbox
                      ? 'Test mode — your real customer data is never changed'
                      : 'Live sync active'
                  }
                  size="sm"
                />
              )}
            </div>
            <DialogDescription className="text-muted-foreground text-xs">
              Sync data now without changing the automatic schedule.
            </DialogDescription>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            className="bg-secondary shrink-0"
            onClick={props.onClose}
          >
            <XIcon />
            <span className="sr-only">Close</span>
          </Button>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <ManualSyncContent {...props} onFooterChange={setFooterContent} />
        </div>

        {footerContent && (
          <DialogFooter className="bg-muted/20 flex shrink-0 flex-col-reverse gap-2 border-t px-5 py-3 sm:flex-row sm:justify-end">
            {footerContent}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
