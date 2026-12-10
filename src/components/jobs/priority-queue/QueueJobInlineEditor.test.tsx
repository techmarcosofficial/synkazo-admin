import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import QueueJobInlineEditor, {
  queueJobValuesToPayload,
} from './QueueJobInlineEditor';

beforeAll(() => {
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    value: vi.fn(),
  });
  vi.stubGlobal(
    'ResizeObserver',
    class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(cleanup);
afterAll(() => {
  delete (Element.prototype as { scrollIntoView?: () => void }).scrollIntoView;
  vi.unstubAllGlobals();
});

describe('QueueJobInlineEditor', () => {
  it('applies multiple rows to the queue list without a job badge', () => {
    const onApply = vi.fn();
    render(
      <QueueJobInlineEditor
        open
        onClose={vi.fn()}
        jobs={[
          {
            id: 'job-1',
            name: 'Customers',
            sourceObject: 'customers',
            destObject: 'contacts',
          },
          {
            id: 'job-2',
            name: 'Orders',
            sourceObject: 'orders',
            destObject: 'orders',
          },
        ]}
        existingJobIds={[]}
        editing={null}
        onApply={onApply}
        onUpdate={vi.fn()}
        busy={false}
      />,
    );

    fireEvent.click(
      screen.getByRole('combobox', { name: 'Select job in row 1' }),
    );
    fireEvent.click(screen.getByText('Customers'));
    fireEvent.click(screen.getByRole('button', { name: 'Add queue job row' }));
    fireEvent.click(
      screen.getByRole('combobox', { name: 'Select job in row 2' }),
    );
    fireEvent.click(screen.getByText('Orders'));

    expect(screen.queryByText('New')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('switch', { name: /Override priority scheduling/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByRole('spinbutton', { name: /Records per batch/ }),
    ).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Apply (2)' }));
    expect(onApply).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ jobId: 'job-1', batchSize: '' }),
        expect.objectContaining({ jobId: 'job-2', batchSize: '' }),
      ]),
    );
  });

  it('keeps the batch input visible and editable without an override control', () => {
    render(
      <QueueJobInlineEditor
        open
        onClose={vi.fn()}
        jobs={[
          {
            id: 'job-1',
            name: 'Customers',
            sourceObject: 'customers',
            destObject: 'contacts',
          },
        ]}
        existingJobIds={[]}
        editing={null}
        onApply={vi.fn()}
        onUpdate={vi.fn()}
        busy={false}
      />,
    );
    const batchInput = screen.getByRole('spinbutton', {
      name: 'Records per batch for row 1',
    });
    expect(batchInput).toBeEnabled();
    expect(
      screen.queryByRole('switch', { name: /Override priority scheduling/ }),
    ).not.toBeInTheDocument();
  });

  it('always sends a batch override and defaults empty input to 100 records', () => {
    expect(
      queueJobValuesToPayload({
        jobId: 'job-1',
        executionWindowMinutes: 30,
        enabled: true,
        baselineMode: null,
        baselineCustomAt: '',
        baselineTimezone: 'UTC',
        batchSize: '',
      }).overrideSyncConfig,
    ).toEqual({ batchSize: 100 });
  });

  it('offers High-watermark ID option only for Dataforma customers', () => {
    const onUpdate = vi.fn();
    render(
      <QueueJobInlineEditor
        open
        sourcePlatformId="dataforma"
        onClose={vi.fn()}
        jobs={[
          {
            id: 'job-cust',
            name: 'Customers -> Companies',
            sourceObject: 'customers',
            destObject: 'companies',
            dataformaStartingCustomerId: 5365,
            dataformaCustomerIdCursor: 6200,
          },
        ]}
        existingJobIds={['job-cust']}
        editing={{
          id: 'qj-1',
          queueId: 'q-1',
          jobId: 'job-cust',
          position: 0,
          enabled: true,
          executionWindowSec: 1800,
          consecutiveFailures: 0,
          blocked: false,
        }}
        onApply={vi.fn()}
        onUpdate={onUpdate}
        busy={false}
      />,
    );

    expect(
      screen.getByRole('spinbutton', { name: 'Starting customer ID for row 1' }),
    ).toHaveValue(5365);

    fireEvent.click(
      screen.getByRole('combobox', { name: 'Record baseline for row 1' }),
    );
    fireEvent.click(screen.getByText('High-watermark ID (6200)'));

    expect(
      screen.queryByRole('spinbutton', {
        name: 'Starting customer ID for row 1',
      }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onUpdate).toHaveBeenCalledWith(
      'qj-1',
      expect.objectContaining({
        jobId: 'job-cust',
        startingCustomerId: null,
        customerBaselineMode: 'high_watermark',
      }),
      expect.any(Function),
    );
  });

  it('keeps standard date baselines for ServiceTitan/Texada jobs', () => {
    render(
      <QueueJobInlineEditor
        open
        sourcePlatformId="servicetitan"
        onClose={vi.fn()}
        jobs={[
          {
            id: 'job-st',
            name: 'Customers -> Contacts',
            sourceObject: 'customers',
            destObject: 'contacts',
          },
        ]}
        existingJobIds={['job-st']}
        editing={{
          id: 'qj-st',
          queueId: 'q-1',
          jobId: 'job-st',
          position: 0,
          enabled: true,
          executionWindowSec: 1800,
          consecutiveFailures: 0,
          blocked: false,
        }}
        onApply={vi.fn()}
        onUpdate={vi.fn()}
        busy={false}
      />,
    );

    fireEvent.click(
      screen.getByRole('combobox', { name: 'Record baseline for row 1' }),
    );
    expect(
      screen.queryByText(/High-watermark ID/i),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Last 24 hours')).toBeInTheDocument();
  });

  it('preserves toggled Custom customer ID when parent re-renders with cloned job objects', () => {
    const onUpdate = vi.fn();
    const editing = {
      id: 'qj-1',
      queueId: 'q-1',
      jobId: 'job-cust',
      position: 0,
      enabled: true,
      executionWindowSec: 1800,
      consecutiveFailures: 0,
      blocked: false,
    };
    const makeJobs = () => [
      {
        id: 'job-cust',
        name: 'Customers -> Companies',
        sourceObject: 'customers',
        destObject: 'companies',
        dataformaStartingCustomerId: null,
        dataformaCustomerIdCursor: 6200,
      },
    ];

    const { rerender } = render(
      <QueueJobInlineEditor
        open
        sourcePlatformId="dataforma"
        onClose={vi.fn()}
        jobs={makeJobs()}
        existingJobIds={['job-cust']}
        editing={editing}
        onApply={vi.fn()}
        onUpdate={onUpdate}
        busy={false}
      />,
    );

    fireEvent.click(
      screen.getByRole('combobox', { name: 'Record baseline for row 1' }),
    );
    fireEvent.click(screen.getByText('Custom customer ID'));
    const input = screen.getByRole('spinbutton', {
      name: 'Starting customer ID for row 1',
    });
    fireEvent.change(input, { target: { value: '5370' } });

    // Simulate PriorityQueuePanel background poll creating a fresh job object reference.
    rerender(
      <QueueJobInlineEditor
        open
        sourcePlatformId="dataforma"
        onClose={vi.fn()}
        jobs={makeJobs()}
        existingJobIds={['job-cust']}
        editing={{ ...editing }}
        onApply={vi.fn()}
        onUpdate={onUpdate}
        busy={false}
      />,
    );

    expect(
      screen.getByRole('spinbutton', { name: 'Starting customer ID for row 1' }),
    ).toHaveValue(5370);

    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onUpdate).toHaveBeenCalledWith(
      'qj-1',
      expect.objectContaining({
        jobId: 'job-cust',
        startingCustomerId: 5370,
        customerBaselineMode: 'custom',
      }),
      expect.any(Function),
    );
  });
});
