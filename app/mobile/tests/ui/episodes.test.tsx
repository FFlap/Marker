import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockRefreshWatching = jest.fn().mockResolvedValue(null);
const mockPush = jest.fn();
let mockSettings: { rateOnWatch: boolean } = { rateOnWatch: true };
// The ticked episode, as its season's saved state reads once the tick has saved.
const mockSaved = [{ season: 2, episode: 62, watched: true, tags: [], timesWatched: 1 }];
const mockSetEpisode = jest.fn().mockResolvedValue(undefined);
const mockOverview = {
  watching: [
    {
      itemId: 'one-piece',
      title: 'One Piece',
      genres: ['Anime'],
      season: 2,
      seasonName: 'Grand Line Arc',
      episode: 62,
      name: 'The First Line of Defense',
      runtime: 24,
      airDate: '2001-05-27',
      overview: 'The crew reaches the Grand Line.',
      tags: [],
    },
  ],
  favorites: [
    {
      itemId: 'kaguya',
      title: 'Kaguya-sama: Love Is War',
      genres: ['Anime'],
      season: 2,
      episode: 3,
      name: 'Miyuki Shirogane Wants to Gaze at the Moon',
      runtime: 24,
      airDate: '2020-04-25',
      overview: 'The student council spends an evening beneath the moon.',
      rating: 5,
      tags: ['Comedy'],
    },
    {
      itemId: 'frieren',
      title: 'Frieren',
      genres: ['Anime'],
      season: 1,
      episode: 1,
      name: 'The Journey’s End',
      runtime: 24,
      airDate: '2023-09-29',
      overview: 'A new journey begins.',
      rating: 4,
      tags: ['Fantasy'],
    },
  ],
};

jest.mock('convex/react', () => ({
  useQuery: (ref: string) =>
    ref === 'library/items:listItems'
      ? []
      : ref === 'settings.getSettings'
        ? mockSettings
        : ref === 'resolvedMetadata.reads.getEpisodeView'
          ? { chunkIndex: 0 }
          : ref === 'library/episodes:listEpisodes'
            ? mockSaved
            : mockOverview,
  useMutation: (ref: string) =>
    ref === 'episodeHub.refreshWatching' ? mockRefreshWatching : mockSetEpisode,
}));
jest.mock('@marker/shared/api', () => ({
  api: {
    episodeHub: {
      overview: 'episodeHub.overview',
      refreshWatching: 'episodeHub.refreshWatching',
    },
    library: {
      episodes: {
        setEpisodeState: 'library/episodes:setEpisodeState',
        listEpisodes: 'library/episodes:listEpisodes',
      },
      items: { listItems: 'library/items:listItems' },
    },
    resolvedMetadata: { reads: { getEpisodeView: 'resolvedMetadata.reads.getEpisodeView' } },
    settings: { getSettings: 'settings.getSettings' },
  },
}));
jest.mock('expo-router', () => ({
  router: { push: (href: string) => mockPush(href), replace: jest.fn() },
}));
jest.mock('../../src/components/AppDrawer', () => ({
  AppDrawer: () => null,
}));
jest.mock('expo-image', () => ({ Image: require('react-native').Image }));
jest.mock('../../src/components/ui/drawer', () => {
  const React = require('react');
  const { Text, View } = require('react-native');
  const CloseContext = React.createContext(() => undefined);
  const container = ({ children }: { children: React.ReactNode }) => <View>{children}</View>;
  return {
    Drawer: ({
      children,
      onOpenChange,
    }: {
      children: React.ReactNode;
      onOpenChange: (open: boolean) => void;
    }) => (
      <CloseContext.Provider value={() => onOpenChange(false)}>
        <View>{children}</View>
      </CloseContext.Provider>
    ),
    DrawerClose: ({ children }: { children: React.ReactElement }) =>
      React.cloneElement(children, { onPress: React.useContext(CloseContext) }),
    DrawerContent: container,
    DrawerHeader: container,
    DrawerTitle: ({ children }: { children: React.ReactNode }) => <Text>{children}</Text>,
    DrawerTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    DrawerScrollView: require('react-native').ScrollView,
  };
});

import EpisodesScreen from '../../src/app/(tabs)/episodes';
import { ToastProvider } from '../../src/components/ui/Toast';

beforeEach(() => {
  mockRefreshWatching.mockReset().mockResolvedValue(null);
  mockSetEpisode.mockReset().mockResolvedValue(undefined);
  mockPush.mockReset();
  mockSettings = { rateOnWatch: true };
});

it('opens an episode’s page from its row and ticks the next episode from the circle', async () => {
  // With the sheet switched off, a tick offers Undo instead.
  mockSettings = { rateOnWatch: false };
  const view = await render(
    <ToastProvider>
      <EpisodesScreen />
    </ToastProvider>,
  );
  expect(view.getByText(/^· S\d+ E\d+$/)).toBeTruthy();
  expect(view.getByText('The First Line of Defense')).toBeTruthy();
  expect(view.queryByText('E62')).toBeNull();
  expect(view.queryByText('24 min')).toBeNull();
  // As on series pages, the row starts the synopsis beside the still: one-line name, two lines.
  expect(view.getByText('The First Line of Defense').props.numberOfLines).toBe(1);
  expect(view.getByText('The crew reaches the Grand Line.').props.numberOfLines).toBe(2);

  // The row opens the episode's own page, where its entry is edited.
  await fireEvent.press(view.getByLabelText(/^View One Piece, season 2 episode 62,/));
  expect(mockPush).toHaveBeenCalledWith('/episode/one-piece/2/62');
  expect(mockSetEpisode).not.toHaveBeenCalled();

  await fireEvent.press(view.getByLabelText('Mark One Piece season 2 episode 62 watched'));
  await waitFor(() =>
    expect(mockSetEpisode).toHaveBeenCalledWith({
      itemId: 'one-piece',
      season: 2,
      episode: 62,
      seasonName: 'Grand Line Arc',
      name: 'The First Line of Defense',
      overview: 'The crew reaches the Grand Line.',
      runtime: 24,
      airDate: '2001-05-27',
      watched: true,
      activityDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    }),
  );
  // A mistap in Up next can be undone from the toast.
  expect(await view.findByText('One Piece · S2 E62 marked watched')).toBeTruthy();
  await fireEvent.press(view.getByRole('button', { name: 'Undo' }));
  await waitFor(() =>
    expect(mockSetEpisode).toHaveBeenLastCalledWith(
      expect.objectContaining({ itemId: 'one-piece', season: 2, episode: 62, watched: false }),
    ),
  );
  await fireEvent.press(view.getByRole('tab', { name: 'Favorites' }));
  expect(view.getByText('Miyuki Shirogane Wants to Gaze at the Moon')).toBeTruthy();
  expect(view.getByLabelText('Rated 5 out of 5 stars')).toBeTruthy();
  expect(view.getByText('The student council spends an evening beneath the moon.')).toBeTruthy();
  await fireEvent.press(view.getByLabelText(/^View Kaguya-sama: Love Is War, season 2 episode 3,/));
  expect(mockPush).toHaveBeenLastCalledWith('/episode/kaguya/2/3');
  expect(view.getByLabelText('Search favorites episodes')).toBeTruthy();
  expect(view.getByLabelText('Filter favorites episodes')).toBeTruthy();
  await fireEvent.press(view.getByLabelText('Tag, Any tag'));
  expect(view.getByRole('radio', { name: 'Comedy' })).toBeTruthy();
});

it('opens the episode’s sheet to rate or tag it once a tick has saved', async () => {
  const view = await render(
    <ToastProvider>
      <EpisodesScreen />
    </ToastProvider>,
  );
  expect(view.queryByText('One Piece · S2 E62 · 24 min')).toBeNull();
  await fireEvent.press(view.getByLabelText('Mark One Piece season 2 episode 62 watched'));
  expect(await view.findByText('One Piece · S2 E62 · 24 min')).toBeTruthy();
  expect(view.getByRole('switch', { name: 'Watched' }).props.accessibilityState.checked).toBe(true);
  // The sheet's Watched switch is the undo, so no toast competes with it.
  expect(view.queryByText('One Piece · S2 E62 marked watched')).toBeNull();

  await fireEvent.press(view.getByLabelText('Rate 4 stars'));
  await waitFor(() =>
    expect(mockSetEpisode).toHaveBeenLastCalledWith({
      itemId: 'one-piece',
      season: 2,
      episode: 62,
      rating: 4,
    }),
  );
  await fireEvent.changeText(view.getByPlaceholderText('Add a tag'), 'Hype');
  await fireEvent.press(view.getByLabelText('Create tag Hype'));
  await waitFor(() =>
    expect(mockSetEpisode).toHaveBeenLastCalledWith({
      itemId: 'one-piece',
      season: 2,
      episode: 62,
      tags: ['Hype'],
    }),
  );
});

it('still reports a save that fails after its sheet has closed', async () => {
  const view = await render(
    <ToastProvider>
      <EpisodesScreen />
    </ToastProvider>,
  );
  await fireEvent.press(view.getByLabelText('Mark One Piece season 2 episode 62 watched'));
  expect(await view.findByText('One Piece · S2 E62 · 24 min')).toBeTruthy();
  let failTag!: (error: Error) => void;
  mockSetEpisode.mockImplementationOnce(
    () => new Promise<void>((_resolve, reject) => (failTag = reject)),
  );
  await fireEvent.changeText(view.getByPlaceholderText('Add a tag'), 'Hype');
  await fireEvent.press(view.getByLabelText('Create tag Hype'));
  // The filter sheet has a Done too; the episode's sheet is the last one.
  await fireEvent.press(view.getAllByText('Done').at(-1)!);
  failTag(new Error('offline'));
  expect(await view.findByText('Couldn’t update this episode')).toBeTruthy();
});

it('reports a refresh failure without repeatedly scheduling repair', async () => {
  mockRefreshWatching.mockClear().mockRejectedValueOnce(new Error('offline'));
  const view = await render(
    <ToastProvider>
      <EpisodesScreen />
    </ToastProvider>,
  );
  await waitFor(() => expect(view.getByText('Couldn’t refresh your episodes')).toBeTruthy());
  expect(mockRefreshWatching).toHaveBeenCalledTimes(1);
  expect(view.getByText(/^· S\d+ E\d+$/)).toBeTruthy();
});
