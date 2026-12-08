import { cleanup, render } from '@testing-library/react-native';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-image', () => ({ Image: require('react-native').Image }));

import { LibraryPosterCard } from '../../src/features/library/components/LibraryItemCards';

afterEach(async () => {
  await cleanup();
});

const item = {
  _id: 'frieren' as never,
  title: 'Frieren',
  status: 'watched' as const,
};

it('puts the rank before the title by default', async () => {
  const view = await render(
    <LibraryPosterCard item={item} rank={2} ranked onMove={() => undefined} />,
  );
  expect(view.getByText('2.', { exact: false })).toBeTruthy();
  expect(view.getByText('Frieren', { exact: false })).toBeTruthy();
});

it('can draw the rank on the poster instead', async () => {
  const view = await render(
    <LibraryPosterCard item={item} rank={2} ranked labels="onPoster" onMove={() => undefined} />,
  );
  expect(view.getByText('2')).toBeTruthy();
  expect(view.queryByText('2.', { exact: false })).toBeNull();
  expect(view.getByText('Frieren')).toBeTruthy();
});

it('shows only the poster when labels are hidden', async () => {
  const view = await render(
    <LibraryPosterCard item={item} rank={2} ranked labels="hidden" onMove={() => undefined} />,
  );
  expect(view.queryByText('Frieren', { exact: false })).toBeNull();
  expect(view.queryByText('2', { exact: false })).toBeNull();
  // Still named for screen readers.
  expect(view.getByLabelText('2. Frieren')).toBeTruthy();
});
