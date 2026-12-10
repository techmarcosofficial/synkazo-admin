import { useState, type ReactNode } from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncRun } from '@/types';
import { useGuideStore } from '@/features/guide';
import LimitSyncModal from './LimitSyncModal';

const mocks = vi.hoisted(() => ({
  status: 'completed' as SyncRun['status'],
  close: vi.fn(),
  viewDetails: vi.fn(),
}));
vi.mock('@/api/jobs', () => ({
  jobsApi: {
    toggleJob: vi.fn().mockResolvedValue(undefined),
    limitSync: vi.fn().mockResolvedValue(undefined),
    stopJob: vi.fn().mockResolvedValue(undefined),
  },
}));
vi.mock('@/api/syncLogs', () => ({
  syncLogsApi: {
    listRunLogs: vi.fn(async () => {
      const run: SyncRun = {
        id: 'run-1',
        jobId: 'job-1',
        status: mocks.status,
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        createdCount: mocks.status === 'completed' ? 5 : 0,
        failedCount: mocks.status === 'failed' ? 1 : 0,
        totalFetched: 5,
        totalPages: 1,
      };
      return { data: [run] };
    }),
  },
}));
vi.mock('@/lib/sseClient', () => ({
  sseClient: { on: vi.fn(() => () => undefined) },
}));
vi.mock('@/components/shared/UpgradeRequiredDialog', () => ({
  default: () => null,
}));

function ManualRun() {
  const [footer, setFooter] = useState<ReactNode>(null);
  return (
    <>
      <LimitSyncModal
        embedded
        compact
        projectId="project-1"
        jobId="job-1"
        onClose={mocks.close}
        onViewDetails={mocks.viewDetails}
        onFooterChange={setFooter}
      />
      <div role="group" aria-label="Manual run actions">
        {footer}
      </div>
    </>
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.status = 'completed';
  useGuideStore.setState({ status: 'idle', projectId: null, jobId: null });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('Manual run progress', () => {
  it.each(['completed', 'success'] as const)(
    'shows progress directly in its parent and Done after %s',
    async (status) => {
      mocks.status = status;
      localStorage.setItem('synkazo:sync-summary-dismissed:job-1', 'run-1');
      render(<ManualRun />);
      fireEvent.click(
        screen.getByRole('button', { name: 'Activate & Start Sync' }),
      );
      const done = await screen.findByRole(
        'button',
        { name: 'Done' },
        { timeout: 2000 },
      );
      const summary = screen.getByRole('region', { name: 'Sync completed' });
      expect(summary.closest('[data-slot="card"]')).toBeNull();
      expect(
        within(summary).queryByRole('button', { name: 'Dismiss sync summary' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Close' }),
      ).not.toBeInTheDocument();
      fireEvent.click(done);
      expect(mocks.close).toHaveBeenCalledOnce();
      expect(localStorage.getItem('synkazo:sync-summary-dismissed:job-1')).toBe(
        'run-1',
      );
    },
  );
  it('keeps unsuccessful progress visible and offers a return to Overview', async () => {
    mocks.status = 'failed';
    render(<ManualRun />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Activate & Start Sync' }),
    );
    expect(
      await screen.findByRole(
        'region',
        { name: 'Sync failed' },
        { timeout: 2000 },
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Done' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Close' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to overview' }));
    expect(mocks.close).toHaveBeenCalledOnce();
  });

  it('shows View details instead of Done on tour sync completion and routes to run details', async () => {
    useGuideStore.setState({
      status: 'active',
      projectId: 'project-1',
      jobId: 'job-1',
    });
    mocks.status = 'completed';
    render(<ManualRun />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Activate & Start Sync' }),
    );
    const viewDetails = await screen.findByRole(
      'button',
      { name: 'View details' },
      { timeout: 2000 },
    );
    expect(
      screen.queryByRole('button', { name: 'Done' }),
    ).not.toBeInTheDocument();
    fireEvent.click(viewDetails);
    expect(mocks.viewDetails).toHaveBeenCalledWith('run-1');
    expect(mocks.close).not.toHaveBeenCalled();
  });

  it('defaults Records per batch to 10 below 100 records and 100 at or above 100 records', () => {
    render(<ManualRun />);
    fireEvent.click(
      screen.getByRole('button', { name: /Advanced \(page & batch size\)/i }),
    );
    const batchInput = screen.getByLabelText(
      'Records per batch',
    ) as HTMLInputElement;
    // Fresh job starts at 5 records -> batch size 10.
    expect(batchInput.value).toBe('10');

    // Selecting 50 records (< 100) keeps batch size 10.
    fireEvent.click(screen.getByRole('button', { name: '50 Records' }));
    expect(batchInput.value).toBe('10');

    // Selecting 100 records switches batch size to 100.
    fireEvent.click(screen.getByRole('button', { name: '100 Records' }));
    expect(batchInput.value).toBe('100');

    // Typing > 100 records keeps batch size 100, and dropping back below 100 restores 10.
    const limitInput = screen.getByLabelText(
      'Number of records',
    ) as HTMLInputElement;
    fireEvent.change(limitInput, { target: { value: '250' } });
    expect(batchInput.value).toBe('100');
    fireEvent.change(limitInput, { target: { value: '40' } });
    expect(batchInput.value).toBe('10');
  });

  it('restores live Sync in progress view across reload while activeRun is running', () => {
    const runningRun: SyncRun = {
      id: 'run-live-1',
      jobId: 'job-1',
      status: 'running',
      startedAt: new Date().toISOString(),
      createdCount: 2,
      updatedCount: 1,
      skippedCount: 0,
      failedCount: 0,
      totalFetched: 3,
      totalPages: 1,
      recordLimit: 50,
      triggeredBy: 'limit_sync',
    };

    render(
      <LimitSyncModal
        embedded
        compact
        projectId="project-1"
        jobId="job-1"
        activeRun={runningRun}
        onClose={mocks.close}
      />,
    );

    expect(
      screen.getByRole('region', { name: 'Sync in progress' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/3 of 50 records/i)).toBeInTheDocument();
  });
});
