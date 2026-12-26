import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';

const flags = vi.hoisted(() => ({ LANDING_LAYOUT: 'dive' }));
vi.mock('../config/features', () => flags);
vi.mock('../components/IcebergLanding/IcebergLanding', () => ({
  default: ({ layout }: { layout?: { className: string } }) => <main className={layout?.className} />,
}));

import Homepage from './Homepage';

const page = () => renderToStaticMarkup(<MemoryRouter><Homepage /></MemoryRouter>);

beforeEach(() => { flags.LANDING_LAYOUT = 'dive'; });

it('lays the landing out as the full-width dive', () => {
  expect(page()).toContain('lay-dive');
});

it('goes back to the page from before with one setting', () => {
  flags.LANDING_LAYOUT = 'classic';
  expect(page()).not.toContain('lay-dive');
});
