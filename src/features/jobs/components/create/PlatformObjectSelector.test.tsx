import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TooltipProvider } from '@/components/ui/tooltip';
import { PlatformObjectSelectorView } from './PlatformObjectSelector';

describe('PlatformObjectSelector', () => {
  afterEach(cleanup);

  const defaultProps = {
    label: 'Destination',
    platformId: 'hubspot',
    platformLabel: 'HubSpot',
    objects: [
      { id: 'contacts', label: 'Contacts' },
      { id: 'companies', label: 'Companies' },
    ],
    object: '',
    onObjectChange: vi.fn(),
    policy: {
      objectTierAllowed: () => true,
    },
  };

  it('renders validation error message when error prop is passed', () => {
    render(
      <TooltipProvider>
        <PlatformObjectSelectorView
          {...defaultProps}
          error="Destination object is required"
        />
      </TooltipProvider>,
    );

    expect(screen.getByText('Destination object is required')).toBeInTheDocument();
  });
});
