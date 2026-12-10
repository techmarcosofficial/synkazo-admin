import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import SyncAllTab from '@/components/sync/SyncAllTab';
import type { Job } from '@/types';

describe('SyncAllTab', () => {
  afterEach(() => {
    cleanup();
  });
  const baseJob: Job = {
    id: 'job-1',
    projectId: 'proj-1',
    name: 'Contacts Sync',
    sourceObject: 'Contact',
    destObject: 'contact',
    syncDirection: 'one_way',
    status: 'active',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };

  it('renders date inputs by default', () => {
    const onConfirm = vi.fn();
    render(
      <SyncAllTab
        projectId="proj-1"
        jobId="job-1"
        job={baseJob}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getAllByText(/Start Date/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/End Date/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /run sync now/i })).toBeInTheDocument();
  });

  it('renders resume alert with inline link when previous sync was interrupted, while keeping date inputs accessible', () => {
    const onConfirm = vi.fn();
    const interruptedJob: Job = {
      ...baseJob,
      syncAllPage: 5,
      syncAllRangeStart: '2026-09-01T00:00:00Z',
      syncAllRangeEnd: '2026-09-27T08:00:00Z',
      syncAllProgressDate: '2026-09-14T12:00:00Z',
    };

    render(
      <SyncAllTab
        projectId="proj-1"
        jobId="job-1"
        job={interruptedJob}
        onConfirm={onConfirm}
      />,
    );

    // Alert content
    expect(screen.getByText(/A previous Sync All ran from/i)).toBeInTheDocument();
    const resumeBtn = screen.getByRole('button', { name: /resume previous sync/i });
    expect(resumeBtn).toBeInTheDocument();

    // Date inputs remain visible and available
    expect(screen.getAllByText(/Start Date/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/End Date/i).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /run sync now/i }).length).toBeGreaterThan(0);

    // Clicking resume triggers onConfirm with empty range (resuming from checkpoint)
    fireEvent.click(resumeBtn);
    expect(onConfirm).toHaveBeenCalledWith({});
  });

  it('shows Starting Customer ID instead of date inputs for Dataforma customers', () => {
    const onConfirm = vi.fn();
    render(
      <SyncAllTab
        projectId="proj-1"
        jobId="job-1"
        job={{ ...baseJob, sourceObject: 'customers' }}
        sourcePlatformId="dataforma"
        onConfirm={onConfirm}
      />,
    );

    expect(screen.queryByText(/Start Date/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/End Date/i)).not.toBeInTheDocument();

    const input = screen.getByLabelText(/Starting Customer ID/i);
    fireEvent.change(input, { target: { value: '450' } });
    fireEvent.click(screen.getByRole('button', { name: /run sync now/i }));
    expect(onConfirm).toHaveBeenCalledWith({ startingCustomerId: 450 });
  });

  it('shows View on Overview and keeps Close on the current tab when onViewOverview is provided', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    const onViewOverview = vi.fn();
    render(
      <SyncAllTab
        projectId="proj-1"
        jobId="job-1"
        job={baseJob}
        onConfirm={onConfirm}
        onClose={onClose}
        onViewOverview={onViewOverview}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /run sync now/i }));
    expect(screen.getByText('Sync started in background')).toBeInTheDocument();

    const overviewBtn = screen.getByRole('button', {
      name: /view on overview/i,
    });
    expect(overviewBtn).toBeInTheDocument();
    fireEvent.click(overviewBtn);
    expect(onViewOverview).toHaveBeenCalledOnce();

    // Clicking Close dismisses the notice without navigating away from Run Sync.
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.queryByText('Sync started in background'),
    ).not.toBeInTheDocument();
  });

  it('syncs Starting Customer ID input when job.dataformaStartingCustomerId changes', () => {
    const onConfirm = vi.fn();
    const { rerender } = render(
      <SyncAllTab
        projectId="proj-1"
        jobId="job-1"
        job={{
          ...baseJob,
          sourceObject: 'customers',
          dataformaStartingCustomerId: 5370,
        }}
        sourcePlatformId="dataforma"
        onConfirm={onConfirm}
      />,
    );

    const input = screen.getByLabelText(/Starting Customer ID/i);
    expect(input).toHaveValue(5370);

    // Toggled to High-watermark ID (null)
    rerender(
      <SyncAllTab
        projectId="proj-1"
        jobId="job-1"
        job={{
          ...baseJob,
          sourceObject: 'customers',
          dataformaStartingCustomerId: null,
        }}
        sourcePlatformId="dataforma"
        onConfirm={onConfirm}
      />,
    );
    expect(screen.getByLabelText(/Starting Customer ID/i)).toHaveValue(null);

    // Toggled back to Custom customer ID (5370)
    rerender(
      <SyncAllTab
        projectId="proj-1"
        jobId="job-1"
        job={{
          ...baseJob,
          sourceObject: 'customers',
          dataformaStartingCustomerId: 5370,
        }}
        sourcePlatformId="dataforma"
        onConfirm={onConfirm}
      />,
    );
    expect(screen.getByLabelText(/Starting Customer ID/i)).toHaveValue(5370);
  });
});
