import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import PageHeader from './PageHeader';

vi.mock('@/components/layout/workspace-kind-context', () => ({
  useWorkspaceKind: () => 'platform',
}));

vi.mock('@/stores/useHeaderStore', () => ({
  useHeaderStore: (selector: (state: { actions: null }) => null) =>
    selector({ actions: null }),
}));

describe('PageHeader', () => {
  afterEach(() => {
    cleanup();
  });

  it('places the description InfoTip inline next to the greeting text', () => {
    render(
      <MemoryRouter>
        <PageHeader
          greeting="Good morning"
          title="Sahil"
          description="An overview of your integrations and recent sync activity."
          showAccountContextAlert={false}
        />
      </MemoryRouter>,
    );

    const greetingText = screen.getByText('Good morning,');
    const infoButton = screen.getByRole('button', { name: 'More information' });
    expect(greetingText.parentElement).toContainElement(infoButton);
    expect(greetingText.parentElement?.className).toContain('inline-flex');
    expect(screen.getByText('Sahil')).toBeInTheDocument();
  });
});
