import { cleanup, render, userEvent } from '@testing-library/react-native';

const mockSetSettings = jest.fn().mockResolvedValue(null);
const mockPush = jest.fn();

jest.mock('convex/react', () => ({
  useQuery: (query: string) =>
    query === 'getSettings'
      ? {
          defaultView: 'posters',
          gridColumns: 4,
          listTextSize: 'medium',
          listColumns: 1,
          activityRatings: true,
          activityWatching: true,
          activityWatched: true,
          confirmWatchedMove: true,
          airingInWatching: true,
        }
      : query === 'me'
        ? { username: 'marker' }
        : undefined,
  useMutation: () => mockSetSettings,
}));
jest.mock('convex/server', () => ({ getFunctionName: (query: string) => query }));
jest.mock('@marker/shared/api', () => ({
  api: {
    settings: { getSettings: 'getSettings', setSettings: 'setSettings' },
    profiles: { me: 'me' },
  },
}));
jest.mock('@clerk/expo', () => ({ useClerk: () => ({ signOut: jest.fn(), user: { id: 'u' } }) }));
jest.mock('expo-router', () => ({
  router: { push: (href: string) => mockPush(href), back: jest.fn(), canGoBack: () => true },
}));
jest.mock('../../src/hooks/useAccountLoading', () => ({
  useAccountLoading: () => ({ profileReady: true }),
}));

import Settings from '../../src/app/(tabs)/settings';
import PreferenceSettings from '../../src/app/settings/preferences';

afterEach(async () => {
  await cleanup();
  mockPush.mockClear();
  mockSetSettings.mockClear();
});

it('keeps the switches on their own Preferences page', async () => {
  const view = await render(<Settings />);
  expect(view.queryByLabelText('Ask before marking watched')).toBeNull();
  expect(view.queryByLabelText('Automatically add to Watching')).toBeNull();
  await userEvent.setup().press(view.getByLabelText(/^Preferences/));
  expect(mockPush).toHaveBeenCalledWith('/settings/preferences');
});

it('saves a preference from the Preferences page', async () => {
  const view = await render(<PreferenceSettings />);
  const automatic = view.getByLabelText('Automatically add to Watching');
  expect(automatic).toBeChecked();
  await userEvent.setup().press(automatic);
  expect(mockSetSettings).toHaveBeenCalledWith(
    expect.objectContaining({ airingInWatching: false, today: expect.any(String) }),
  );
  expect(view.getByLabelText('Ask before marking watched')).toBeChecked();
});

it('switches off the sheet that opens when an episode is ticked watched', async () => {
  const view = await render(<PreferenceSettings />);
  const rate = view.getByLabelText('Rate after marking watched');
  expect(rate).toBeChecked();
  await userEvent.setup().press(rate);
  expect(mockSetSettings).toHaveBeenCalledWith({ rateOnWatch: false });
});
