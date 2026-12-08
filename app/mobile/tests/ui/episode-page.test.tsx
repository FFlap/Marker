import React from 'react';
import { act, render, userEvent, waitFor } from '@testing-library/react-native';

const mockSetEpisodeState = jest.fn();
const mockGetEpisodeCast = jest.fn();
const mockTouchItemView = jest.fn();
let mockEpisodeView: any;
let mockSeasonRequest: any;
let mockShow: any;
let mockSaved: any[] | undefined;

jest.mock('convex/react', () => ({
  useQuery: (ref: string, args: unknown) => {
    if (ref === 'getEpisodeView') return mockEpisodeView;
    if (ref === 'getItemView') return mockShow;
    if (ref === 'getSeasonRequestState') return mockSeasonRequest;
    if (ref === 'listEpisodes') return args === 'skip' ? undefined : mockSaved;
    return undefined;
  },
  useAction: () => mockGetEpisodeCast,
  useMutation: (ref: string) => (ref === 'touchItemView' ? mockTouchItemView : mockSetEpisodeState),
}));
jest.mock('@marker/shared/api', () => ({
  api: {
    episodeCast: { getEpisodeCast: 'getEpisodeCast' },
    library: { episodes: { listEpisodes: 'listEpisodes', setEpisodeState: 'setEpisodeState' } },
    resolvedMetadata: {
      reads: {
        getEpisodeView: 'getEpisodeView',
        getItemView: 'getItemView',
        getSeasonRequestState: 'getSeasonRequestState',
      },
      touch: { touchItemView: 'touchItemView' },
    },
  },
}));
jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), back: jest.fn(), canGoBack: () => true, push: jest.fn() },
  useLocalSearchParams: () => ({ itemId: 'item', season: '1', episode: '3' }),
}));
jest.mock('expo-image', () => ({ Image: require('react-native').Image }));
jest.mock('../../src/components/ui/drawer', () => {
  const { Pressable, ScrollView, Text, View } = require('react-native');
  const drawer = ({
    children,
    onOpenChange,
    open,
  }: {
    children: React.ReactNode;
    onOpenChange?: (open: boolean) => void;
    open?: boolean;
  }) =>
    open ? (
      <View>
        {children}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss drawer"
          onPress={() => onOpenChange?.(false)}
        />
      </View>
    ) : null;
  const container = ({ children }: { children: React.ReactNode }) => <View>{children}</View>;
  const label = ({ children }: { children: React.ReactNode }) => <Text>{children}</Text>;
  return {
    Drawer: drawer,
    DrawerClose: container,
    DrawerContent: container,
    DrawerHeader: container,
    DrawerTitle: label,
    DrawerTrigger: container,
    DrawerScrollView: ScrollView,
  };
});

import EpisodeScreen from '../../src/app/episode/[itemId]/[season]/[episode]';
import { ToastProvider } from '../../src/components/ui/Toast';

const episode = {
  season: 1,
  episode: 3,
  name: 'Morgan versus Luffy!',
  overview: 'Luffy is in the line of fire after saving Zoro.',
  runtime: 25,
  airDate: '1999-11-24',
};

const renderScreen = () =>
  render(
    <ToastProvider>
      <EpisodeScreen />
    </ToastProvider>,
  );

describe('episode page', () => {
  beforeEach(() => {
    mockEpisodeView = { tmdbId: 37854, metadataProvider: 'tvdb', chunkIndex: 0, episode };
    mockShow = {
      item: { _id: 'item', tmdbId: 37854, title: 'One Piece', genres: ['Animation'] },
      title: {
        genres: ['Animation'],
        seasons: [{ season: 1, name: 'Romance Dawn & Orange Island' }],
      },
    };
    mockSaved = [];
    mockSeasonRequest = { state: 'succeeded' };
    mockTouchItemView.mockReset().mockResolvedValue({});
    mockSetEpisodeState.mockReset().mockResolvedValue(undefined);
    mockGetEpisodeCast.mockReset().mockResolvedValue([
      {
        name: 'Mayumi Tanaka',
        character: 'Monkey D. Luffy',
        characterImageUrl: 'https://artworks.thetvdb.com/luffy.jpg',
      },
    ]);
  });

  it('leads with where the episode sits, its name, then when it aired', async () => {
    const view = await renderScreen();
    expect(view.getByText('One Piece')).toBeTruthy();
    expect(view.getByText('Romance Dawn & Orange Island  ·  Episode 3')).toBeTruthy();
    expect(view.getByRole('header', { name: 'Morgan versus Luffy!' })).toBeTruthy();
    expect(view.getByText('25 min  ·  Aired Nov 24, 1999')).toBeTruthy();
    expect(view.getByText('Luffy is in the line of fire after saving Zoro.')).toBeTruthy();
    await waitFor(() => expect(view.getByText('Monkey D. Luffy')).toBeTruthy());
    expect(mockGetEpisodeCast).toHaveBeenCalledWith({ itemId: 'item', season: 1, episode: 3 });
  });

  it('names an untitled episode by its number, under the season alone', async () => {
    mockEpisodeView = { ...mockEpisodeView, episode: { ...episode, name: '' } };
    const view = await renderScreen();
    expect(view.getByText('Romance Dawn & Orange Island')).toBeTruthy();
    expect(view.getByRole('header', { name: 'Episode 3' })).toBeTruthy();
  });

  it('reads None and 0 for an episode not yet watched', async () => {
    const view = await renderScreen();
    // Status, rating and tags.
    expect(view.getAllByText('None')).toHaveLength(3);
    expect(view.getByText('0')).toBeTruthy();
    expect(view.getByRole('button', { name: 'Add entry' })).toBeTruthy();
  });

  it('shows a watched episode’s entry', async () => {
    mockSaved = [
      { season: 1, episode: 3, watched: true, rating: 4, timesWatched: 2, tags: ['Cozy'] },
    ];
    const view = await renderScreen();
    expect(view.getByText('Watched')).toBeTruthy();
    expect(view.getByText('★ 4.0')).toBeTruthy();
    expect(view.getByText('2')).toBeTruthy();
    expect(view.getByText('Cozy')).toBeTruthy();
    expect(view.queryByText('None')).toBeNull();
    expect(view.getByRole('button', { name: 'Edit entry' })).toBeTruthy();
  });

  it('marks the episode watched from Add entry and opens it to rate once that saves', async () => {
    let resolveTick!: () => void;
    mockSetEpisodeState.mockImplementationOnce(
      () => new Promise<void>((resolve) => (resolveTick = resolve)),
    );
    const view = await renderScreen();
    await userEvent.setup().press(view.getByRole('button', { name: 'Add entry' }));
    expect(mockSetEpisodeState).toHaveBeenCalledWith(
      expect.objectContaining({
        itemId: 'item',
        season: 1,
        episode: 3,
        watched: true,
        seasonName: 'Romance Dawn & Orange Island',
        name: 'Morgan versus Luffy!',
      }),
    );
    expect(view.getByRole('button', { name: 'Saving…' })).toBeTruthy();
    expect(view.queryByRole('switch', { name: 'Watched' })).toBeNull();
    await act(async () => resolveTick());
    expect(view.getByRole('switch', { name: 'Watched' })).toBeTruthy();
    expect(view.getByText(/^One Piece · /)).toBeTruthy();
  });

  it('opens nothing when adding the entry fails', async () => {
    mockSetEpisodeState.mockReset().mockRejectedValue(new Error('offline'));
    const view = await renderScreen();
    await userEvent.setup().press(view.getByRole('button', { name: 'Add entry' }));
    expect(await view.findByText('Couldn’t update this episode')).toBeTruthy();
    expect(view.queryByRole('switch', { name: 'Watched' })).toBeNull();
  });

  it('asks for its season and waits while it loads, then loads the cast', async () => {
    mockEpisodeView = null;
    mockSeasonRequest = { state: 'inFlight' };
    const view = await renderScreen();
    expect(mockTouchItemView).toHaveBeenCalledWith({ itemId: 'item', season: 1 });
    expect(view.queryByText('Episode not found')).toBeNull();
    expect(mockGetEpisodeCast).not.toHaveBeenCalled();

    mockEpisodeView = { tmdbId: 37854, metadataProvider: 'tvdb', chunkIndex: 0, episode };
    mockSeasonRequest = { state: 'succeeded' };
    await act(async () =>
      view.rerender(
        <ToastProvider>
          <EpisodeScreen />
        </ToastProvider>,
      ),
    );
    expect(view.getByRole('header', { name: 'Morgan versus Luffy!' })).toBeTruthy();
    await waitFor(() => expect(view.getByText('Monkey D. Luffy')).toBeTruthy());
  });

  it('says so when the episode isn’t there, once asking for its season has settled', async () => {
    mockEpisodeView = null;
    let settle!: () => void;
    mockTouchItemView.mockReturnValue(new Promise<void>((resolve) => (settle = resolve)));
    const view = await renderScreen();
    expect(view.queryByText('Episode not found')).toBeNull();
    await act(async () => settle());
    expect(view.getByText('Episode not found')).toBeTruthy();
  });

  it('loads the cast again when a refresh puts another episode at this number', async () => {
    const view = await renderScreen();
    await waitFor(() => expect(view.getByText('Monkey D. Luffy')).toBeTruthy());
    mockEpisodeView = {
      ...mockEpisodeView,
      episode: { ...episode, name: 'Renumbered', providerEpisodeId: 99 },
    };
    mockGetEpisodeCast.mockResolvedValue([]);
    await act(async () =>
      view.rerender(
        <ToastProvider>
          <EpisodeScreen />
        </ToastProvider>,
      ),
    );
    expect(mockGetEpisodeCast).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(view.queryByText('Monkey D. Luffy')).toBeNull());
  });

  it('shows no cast when loading it fails', async () => {
    mockGetEpisodeCast.mockReset().mockRejectedValue(new Error('offline'));
    const view = await renderScreen();
    await act(async () => undefined);
    expect(view.queryByLabelText('Loading cast')).toBeNull();
    expect(view.queryByText('Cast')).toBeNull();
  });
});
