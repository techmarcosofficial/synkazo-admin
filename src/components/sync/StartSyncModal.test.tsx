import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import StartSyncModal from './StartSyncModal';

import { jobsApi } from '@/api/jobs';
import type { ExtJob } from '@/features/jobs/hooks/useJobDetail';

describe('StartSyncModal', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it.each([true, false])(
    'keeps the selected start date in the manual all-records dialog (hasBaseline: %s)',
    (hasBaseline) => {
      const onSyncAll = vi.fn();
      render(
        <StartSyncModal
          projectId="project-1"
          jobId="job-1"
          job={{ id: 'job-1', syncDirection: 'one_way' } as ExtJob}
          hasBaseline={hasBaseline}
          onGoToPipeline={vi.fn()}
          onClose={vi.fn()}
          onRunNow={vi.fn()}
          onLimitSyncDone={vi.fn()}
          onSyncAll={onSyncAll}
        />,
      );

      if (!hasBaseline) {
        fireEvent.click(screen.getByText('All records'));
      }

      const startTrigger = screen.getByRole('button', { name: /start date/i });
      fireEvent.click(startTrigger);
      const calendar = document.querySelector('[data-slot="calendar"]');
      expect(calendar).not.toBeNull();
      const dateButton = Array.from(
        within(calendar as HTMLElement).getAllByRole('button'),
      ).find(
        (button) =>
          button.hasAttribute('data-day') && !button.hasAttribute('disabled'),
      );
      expect(dateButton).toBeDefined();
      fireEvent.click(dateButton!);

      expect(startTrigger).not.toHaveTextContent('Start date');
      fireEvent.click(screen.getByRole('button', { name: /run sync now/i }));
      expect(onSyncAll).toHaveBeenCalledWith({
        startDate: expect.any(String),
        endDate: expect.any(String),
      });
    },
  );

  it('requires a date for ServiceTitan Customer Contacts limited runs', async () => {
    const limitSync = vi
      .spyOn(jobsApi, 'limitSync')
      .mockResolvedValue({ alreadyRunning: true });
    render(
      <StartSyncModal
        projectId="project-1"
        jobId="job-1"
        job={
          { id: 'job-1', sourceObject: 'contacts', isEnabled: true } as ExtJob
        }
        sourcePlatformId="servicetitan"
        hasBaseline={false}
        onGoToPipeline={vi.fn()}
        onClose={vi.fn()}
        onRunNow={vi.fn()}
        onLimitSyncDone={vi.fn()}
        onSyncAll={vi.fn()}
      />,
    );

    const filter = screen.getByRole('checkbox', {
      name: /filter by date range/i,
    });
    expect(filter).toBeChecked();
    expect(filter).toBeDisabled();
    fireEvent.click(
      screen.getByRole('button', { name: /start limited sync/i }),
    );
    expect(screen.getByText(/start date is required/i)).toBeInTheDocument();
    expect(limitSync).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /^start date$/i }));
    const calendar = document.querySelector('[data-slot="calendar"]');
    const dateButton = Array.from(
      within(calendar as HTMLElement).getAllByRole('button'),
    ).find(
      (button) =>
        button.hasAttribute('data-day') && !button.hasAttribute('disabled'),
    );
    fireEvent.click(dateButton!);
    fireEvent.click(
      screen.getByRole('button', { name: /start limited sync/i }),
    );
    await waitFor(() =>
      expect(limitSync).toHaveBeenCalledWith(
        'project-1',
        'job-1',
        expect.objectContaining({ limit: 5, startDate: expect.any(String) }),
      ),
    );
  });

  it('offers no direction choice on a one-way job', () => {
    render(
      <StartSyncModal
        projectId="project-1"
        jobId="job-1"
        job={{ id: 'job-1', syncDirection: 'one_way' } as ExtJob}
        hasBaseline
        onGoToPipeline={vi.fn()}
        onClose={vi.fn()}
        onRunNow={vi.fn()}
        onLimitSyncDone={vi.fn()}
        onSyncAll={vi.fn()}
      />,
    );
    expect(screen.queryByText(/which direction/i)).not.toBeInTheDocument();
  });

  it('sends the chosen reverse direction with a two-way limited run', async () => {
    const limitSync = vi
      .spyOn(jobsApi, 'limitSync')
      .mockResolvedValue({ alreadyRunning: true });
    render(
      <StartSyncModal
        projectId="project-1"
        jobId="job-1"
        job={
          {
            id: 'job-1',
            syncDirection: 'two_way',
            sourceObject: 'customers',
            destObject: 'companies',
            isEnabled: true,
          } as ExtJob
        }
        hasBaseline={false}
        onGoToPipeline={vi.fn()}
        onClose={vi.fn()}
        onRunNow={vi.fn()}
        onLimitSyncDone={vi.fn()}
        onSyncAll={vi.fn()}
      />,
    );

    const reverse = document.getElementById('manual-run-b_to_a');
    expect(reverse).not.toBeNull();
    fireEvent.click(reverse!);
    fireEvent.click(
      screen.getByRole('button', { name: /start limited sync/i }),
    );
    await waitFor(() =>
      expect(limitSync).toHaveBeenCalledWith(
        'project-1',
        'job-1',
        expect.objectContaining({ direction: 'b_to_a' }),
      ),
    );
  });

  it('leaves the date filter optional for other limited runs', () => {
    render(
      <StartSyncModal
        projectId="project-1"
        jobId="job-1"
        job={{ id: 'job-1', sourceObject: 'jobs', isEnabled: true } as ExtJob}
        sourcePlatformId="servicetitan"
        hasBaseline={false}
        onGoToPipeline={vi.fn()}
        onClose={vi.fn()}
        onRunNow={vi.fn()}
        onLimitSyncDone={vi.fn()}
        onSyncAll={vi.fn()}
      />,
    );
    const filter = screen.getByRole('checkbox', {
      name: /filter by date range/i,
    });
    expect(filter).not.toBeChecked();
    expect(filter).not.toBeDisabled();
    fireEvent.click(filter);
    expect(filter).toBeChecked();
    expect(
      screen.getByRole('button', { name: /^start date$/i }),
    ).toBeInTheDocument();
  });

  it('replaces date filter with Starting Customer ID for Dataforma customers limited and all-records runs', async () => {
    const limitSync = vi
      .spyOn(jobsApi, 'limitSync')
      .mockResolvedValue({ alreadyRunning: true });
    const onSyncAll = vi.fn();

    render(
      <StartSyncModal
        projectId="project-1"
        jobId="job-1"
        job={
          {
            id: 'job-1',
            syncDirection: 'one_way',
            sourceObject: 'customers',
            isEnabled: true,
          } as ExtJob
        }
        sourcePlatformId="dataforma"
        hasBaseline={false}
        onGoToPipeline={vi.fn()}
        onClose={vi.fn()}
        onRunNow={vi.fn()}
        onLimitSyncDone={vi.fn()}
        onSyncAll={onSyncAll}
      />,
    );

    expect(
      screen.queryByRole('checkbox', { name: /filter by date range/i }),
    ).not.toBeInTheDocument();

    const limitedIdInput = screen.getByLabelText(/starting customer id/i);
    fireEvent.change(limitedIdInput, { target: { value: '1200' } });
    fireEvent.click(
      screen.getByRole('button', { name: /start limited sync/i }),
    );
    await waitFor(() =>
      expect(limitSync).toHaveBeenCalledWith(
        'project-1',
        'job-1',
        expect.objectContaining({ limit: 5, startingCustomerId: 1200 }),
      ),
    );
    expect(limitSync.mock.calls[0][2]).not.toHaveProperty('startDate');
    expect(limitSync.mock.calls[0][2]).not.toHaveProperty('endDate');

    fireEvent.click(screen.getByText('All records'));
    expect(
      screen.queryByRole('button', { name: /start date/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /end date/i }),
    ).not.toBeInTheDocument();

    const allIdInput = screen.getByLabelText(/starting customer id/i);
    fireEvent.change(allIdInput, { target: { value: '2500' } });
    fireEvent.click(screen.getByRole('button', { name: /run sync now/i }));
    expect(onSyncAll).toHaveBeenCalledWith({ startingCustomerId: 2500 });
  });

  it('keeps date filters for Dataforma contacts and reverse-leg two-way customers runs', () => {
    render(
      <StartSyncModal
        projectId="project-1"
        jobId="job-1"
        job={
          {
            id: 'job-1',
            syncDirection: 'two_way',
            sourceObject: 'customers',
            destObject: 'companies',
            isEnabled: true,
          } as ExtJob
        }
        sourcePlatformId="dataforma"
        hasBaseline={false}
        onGoToPipeline={vi.fn()}
        onClose={vi.fn()}
        onRunNow={vi.fn()}
        onLimitSyncDone={vi.fn()}
        onSyncAll={vi.fn()}
      />,
    );

    // Forward leg shows Starting Customer ID
    expect(screen.getByLabelText(/starting customer id/i)).toBeInTheDocument();

    // Switching to reverse leg (HubSpot Companies -> Dataforma Customers) restores date filter
    fireEvent.click(document.getElementById('manual-run-b_to_a')!);
    expect(
      screen.queryByLabelText(/starting customer id/i),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: /filter by date range/i }),
    ).toBeInTheDocument();
  });

  it('keeps the live limited-run progress open across reloads even when hasBaseline is true', () => {
    render(
      <StartSyncModal
        embedded
        projectId="project-1"
        jobId="job-1"
        job={
          {
            id: 'job-1',
            syncDirection: 'one_way',
            sourceObject: 'projects',
            destObject: 'projects',
            isEnabled: true,
          } as ExtJob
        }
        hasBaseline={true}
        activeLimitRun={{
          id: 'run-active-1',
          jobId: 'job-1',
          status: 'running',
          startedAt: new Date().toISOString(),
          createdCount: 0,
          updatedCount: 0,
          skippedCount: 0,
          failedCount: 0,
          totalFetched: 0,
          totalPages: 1,
          recordLimit: 5,
          triggeredBy: 'limit_sync',
        }}
        onGoToPipeline={vi.fn()}
        onClose={vi.fn()}
        onRunNow={vi.fn()}
        onLimitSyncDone={vi.fn()}
        onSyncAll={vi.fn()}
      />,
    );

    expect(
      screen.getByRole('region', { name: 'Sync in progress' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/What records do you want to sync\?/i),
    ).not.toBeInTheDocument();
  });

  it('validates inverted time ranges and supports calendar month/year dropdowns without text date inputs in Limited run', async () => {
    const user = userEvent.setup();
    const limitSync = vi
      .spyOn(jobsApi, 'limitSync')
      .mockResolvedValue({ alreadyRunning: true });
    render(
      <StartSyncModal
        projectId="project-1"
        jobId="job-1"
        job={{ id: 'job-1', sourceObject: 'jobs', isEnabled: true } as ExtJob}
        sourcePlatformId="servicetitan"
        hasBaseline={false}
        onGoToPipeline={vi.fn()}
        onClose={vi.fn()}
        onRunNow={vi.fn()}
        onLimitSyncDone={vi.fn()}
        onSyncAll={vi.fn()}
      />,
    );

    fireEvent.click(
      screen.getByRole('checkbox', { name: /filter by date range/i }),
    );

    expect(
      screen.queryByLabelText('Start Date (YYYY-MM-DD)'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText('Start time (HH:mm)'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Format: YYYY-MM-DD/i)).not.toBeInTheDocument();

    const startTimeInput = screen.getByLabelText('Start time');
    const endTimeInput = screen.getByLabelText('End time');

    // Pick Start Date: 2023-04-10 via calendar dropdowns + next month
    await user.click(screen.getByRole('button', { name: /^start date$/i }));
    await user.selectOptions(screen.getByLabelText(/choose the year/i), '2023');
    await user.selectOptions(screen.getByLabelText(/choose the month/i), '2');
    await user.click(screen.getByRole('button', { name: /next month/i }));
    const startDayBtn = Array.from(
      within(screen.getByRole('grid')).getAllByRole('button'),
    ).find((b) => b.hasAttribute('data-day') && b.textContent === '10');
    expect(startDayBtn).toBeDefined();
    await user.click(startDayBtn!);
    expect(
      screen.getByRole('button', { name: /apr 10, 2023/i }),
    ).toBeInTheDocument();
    await user.keyboard('{Escape}');

    // Pick End Date: 2023-04-10 and set End time <= Start time -> range error blocks submit
    await user.click(screen.getByRole('button', { name: /^end date$/i }));
    await user.selectOptions(screen.getByLabelText(/choose the year/i), '2023');
    await user.selectOptions(screen.getByLabelText(/choose the month/i), '3');
    const endDaySameBtn = Array.from(
      within(screen.getByRole('grid')).getAllByRole('button'),
    ).find((b) => b.hasAttribute('data-day') && b.textContent === '10');
    expect(endDaySameBtn).toBeDefined();
    await user.click(endDaySameBtn!);

    fireEvent.change(startTimeInput, { target: { value: '09:30' } });
    fireEvent.change(endTimeInput, { target: { value: '09:30' } });
    expect(
      screen.getByText('End Date & time must be after Start Date & time'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /start limited sync/i }),
    ).toBeDisabled();

    // Set valid time window and submit
    fireEvent.change(startTimeInput, { target: { value: '08:15' } });
    fireEvent.change(endTimeInput, { target: { value: '17:45' } });
    fireEvent.click(
      screen.getByRole('button', { name: /start limited sync/i }),
    );

    const expectedStart = new Date(2023, 3, 10, 8, 15, 0, 0).toISOString();
    const expectedEnd = new Date(2023, 3, 10, 17, 45, 0, 0).toISOString();
    await waitFor(() =>
      expect(limitSync).toHaveBeenCalledWith(
        'project-1',
        'job-1',
        expect.objectContaining({
          startDate: expectedStart,
          endDate: expectedEnd,
        }),
      ),
    );
  });
});
