import { localDateKey } from '@/hooks/use-local-today';
import React from 'react';
import { act, cleanup, render, userEvent, waitFor } from '@testing-library/react-native';

const mockTouchItemView = jest.fn().mockResolvedValue(undefined);
const mockTouchTitle = jest.fn().mockResolvedValue(undefined);
const mockUpdateItem = jest.fn().mockResolvedValue(undefined);
const mockRemoveItem = jest.fn().mockResolvedValue(undefined);
const mockSetEpisodeState = jest.fn().mockResolvedValue(undefined);
const mockSetSeasonWatched = jest.fn().mockResolvedValue(undefined);
const mockMoveItemToWatched = jest.fn().mockResolvedValue(undefined);
const mockLoadMore = jest.fn();
const mockPush = jest.fn();
let itemView: any;
let mockSeasonView: any;
let savedEpisodes: any[] | undefined = [];
let episodeProgressOverride: any[] | undefined;
let queryShouldThrow = false;
let mockLoadedSeasonPages: Record<number, number> = {};
let mockParams = { id: 'item' };
const episodeData = (view: ReturnType<typeof render>) => {
  let node: any = view.getByTestId('episode-list');
  while (node && !Array.isArray(node.props?.data)) node = node.parent;
  return node?.props.data as unknown[] | undefined;
};

const item = {
  _id: 'item',
  tmdbId: 61889,
  mediaType: 'tv' as const,
  title: 'Daredevil',
  status: 'watching' as const,
  rating: undefined,
  timesWatched: 0,
  tags: [],
  rank: 1,
};
const title = {
  tmdbId: 61889,
  title: 'Daredevil',
  mediaType: 'tv',
  metadataProvider: 'tvdb',
  orderEpoch: 7,
  genres: ['Drama'],
  cast: [{ name: 'Charlie Cox', character: 'Matt Murdock' }],
  seasons: [
    { season: 1, name: 'Season 1', episodeCount: 1, episodeCountVerified: true },
    { season: 2, name: 'Season 2', episodeCount: 1, episodeCountVerified: true },
  ],
};
const seasonOne = {
  season: 1,
  metadataProvider: 'tvdb' as const,
  orderEpoch: 7,
  episodes: [{ season: 1, episode: 1, name: 'Into the Ring' }],
};
const seasonTwo = {
  season: 2,
  metadataProvider: 'tvdb' as const,
  orderEpoch: 7,
  episodes: [{ season: 2, episode: 1, name: 'Cut Man' }],
};

let mockSettings: { airingInWatching: boolean; rateOnWatch?: boolean } | undefined;
let mockSavedLoading = false;
let mockSeasonUpcoming: { upcoming: number; watchedUpcoming: number } | null | undefined;
const mockUseQuery = jest.fn((ref: string, args?: any) => {
  if (queryShouldThrow) throw new Error('query failed');
  if (ref === 'getItemView') return itemView;
  if (ref === 'getTitleRequestState') return itemView?.requestState?.title;
  if (ref === 'getSeasonRequestState') return mockSeasonView?.[args?.season]?.requestState;
  // A longer page count loads like a new query: nothing until its result arrives.
  if (ref === 'listEpisodes')
    return mockSavedLoading && args?.pageCount > 1 ? undefined : savedEpisodes;
  if (ref === 'listEpisodeProgress')
    return (
      episodeProgressOverride ??
      Object.values(
        (savedEpisodes ?? []).reduce<
          Record<number, { season: number; watchedCount: number; total: number }>
        >((summaries, episode) => {
          const summary = summaries[episode.season] ?? {
            season: episode.season,
            watchedCount: 0,
            total: 0,
          };
          summary.total += 1;
          if (episode.watched) summary.watchedCount += 1;
          summaries[episode.season] = summary;
          return summaries;
        }, {}),
      ).map((summary) => ({
        ...summary,
        currentWatchedCount: summary.watchedCount,
        currentTotal: summary.total,
        identityStale: false,
      }))
    );
  if (ref === 'listItems') return [itemView?.item ?? item];
  if (ref === 'getSettings') return mockSettings;
  if (ref === 'getSeasonUpcoming') return mockSeasonUpcoming;
  return undefined;
});

jest.mock('convex/react', () => ({
  useQuery: (...args: any[]) => mockUseQuery(...args),
  usePaginatedQuery: (_ref: string, args: any) => {
    if (args === 'skip') return { results: [], status: 'LoadingFirstPage', loadMore: mockLoadMore };
    const value = mockSeasonView?.[args?.season];
    if (value == null) return { results: [], status: 'LoadingFirstPage', loadMore: mockLoadMore };
    const row = value.season;
    const pageCount = mockLoadedSeasonPages[args.season] ?? 1;
    const chunks = Array.from({ length: pageCount }, (_, index) => ({
      season: row.season,
      metadataProvider: row.metadataProvider,
      orderEpoch: row.orderEpoch,
      totalCount: row.episodes.length,
      chunkIndex: index,
      episodes: row.episodes.slice(index * 120, (index + 1) * 120),
    })).filter((page) => page.episodes.length > 0 || row.episodes.length === 0);
    return {
      results: chunks,
      status: pageCount * 120 < row.episodes.length ? 'CanLoadMore' : 'Exhausted',
      loadMore: (count: number) => {
        mockLoadedSeasonPages[args.season] = pageCount + count;
        mockLoadMore(count);
      },
    };
  },
  useMutation: (ref: string) =>
    ref === 'touchItemView'
      ? mockTouchItemView
      : ref === 'touchTitle'
        ? mockTouchTitle
        : ref === 'updateItem'
          ? mockUpdateItem
          : ref === 'removeItem'
            ? mockRemoveItem
            : ref === 'setEpisodeState'
              ? mockSetEpisodeState
              : ref === 'setSeasonWatched'
                ? mockSetSeasonWatched
                : jest.fn(),
  useAction: (ref: string) =>
    ref === 'setSeasonWatched'
      ? mockSetSeasonWatched
      : ref === 'moveItemToWatched'
        ? mockMoveItemToWatched
        : jest.fn().mockResolvedValue([]),
}));
jest.mock('@marker/shared/api', () => ({
  api: {
    settings: { getSettings: 'getSettings' },
    library: {
      items: {
        listItems: 'listItems',
        listTagSuggestions: 'listTagSuggestions',
        updateItem: 'updateItem',
        removeItem: 'removeItem',
      },
      episodes: {
        listEpisodes: 'listEpisodes',
        listEpisodeProgress: 'listEpisodeProgress',
        getSeasonUpcoming: 'getSeasonUpcoming',
        setEpisodeState: 'setEpisodeState',
      },
      seasonWatched: {
        setSeasonWatched: 'setSeasonWatched',
        moveItemToWatched: 'moveItemToWatched',
      },
    },
    resolvedMetadata: {
      reads: {
        getItemView: 'getItemView',
        getSeasonView: 'getSeasonView',
        getSeasonRequestState: 'getSeasonRequestState',
        getTitleRequestState: 'getTitleRequestState',
        getTitleView: 'getTitleView',
      },
      touch: {
        touchTitle: 'touchTitle',
        touchItemView: 'touchItemView',
      },
    },
  },
}));
jest.mock('expo-router', () => ({
  router: {
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
    push: (href: unknown) => mockPush(href),
  },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('expo-image', () => ({ Image: require('react-native').Image }));
jest.mock('../../src/components/ui/drawer', () => {
  const React = require('react');
  const { Pressable, Text, View } = require('react-native');
  const DrawerContext = React.createContext({ open: false, onOpenChange: undefined });
  const drawer = ({
    children,
    onOpenChange,
    open,
  }: {
    children: React.ReactNode;
    onOpenChange?: (open: boolean) => void;
    open?: boolean;
  }) => (
    <DrawerContext.Provider value={{ open: open === true, onOpenChange }}>
      <View>
        {children}
        {open === true && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss drawer"
            onPress={() => onOpenChange?.(false)}
          />
        )}
      </View>
    </DrawerContext.Provider>
  );
  const container = ({ children }: { children: React.ReactNode }) => <View>{children}</View>;
  const Content = ({ children }: { children: React.ReactNode }) =>
    React.useContext(DrawerContext).open ? <View>{children}</View> : null;
  const Trigger = ({ children }: { children: React.ReactElement }) => {
    const context = React.useContext(DrawerContext);
    return React.cloneElement(children, {
      onPress: () => context.onOpenChange?.(!context.open),
    });
  };
  const label = ({ children }: { children: React.ReactNode }) => <Text>{children}</Text>;
  return {
    Drawer: drawer,
    DrawerClose: container,
    DrawerContent: Content,
    DrawerHeader: container,
    DrawerTitle: label,
    DrawerTrigger: Trigger,
    DrawerScrollView: require('react-native').ScrollView,
  };
});

import ItemDetail from '../../src/app/item/[id]';
import { ToastProvider } from '../../src/components/ui/Toast';

describe('item detail metadata subscriptions', () => {
  afterEach(() => jest.useRealTimers());
  beforeEach(() => {
    itemView = { item, title, requestState: { title: { state: 'succeeded' } } };
    mockParams = { id: 'item' };
    mockSeasonView = { 1: { season: seasonOne, requestState: { state: 'succeeded' } } };
    savedEpisodes = [];
    episodeProgressOverride = undefined;
    queryShouldThrow = false;
    mockLoadedSeasonPages = {};
    mockLoadMore.mockClear();
    mockPush.mockClear();
    mockUseQuery.mockClear();
    mockSettings = undefined;
    mockSeasonUpcoming = { upcoming: 0, watchedUpcoming: 0 };
    mockSavedLoading = false;
    mockTouchItemView.mockClear();
    mockTouchTitle.mockClear();
    mockUpdateItem.mockClear();
    mockRemoveItem.mockReset().mockResolvedValue(undefined);
    mockSetEpisodeState.mockReset().mockResolvedValue(undefined);
    mockSetSeasonWatched.mockReset().mockResolvedValue(undefined);
    mockMoveItemToWatched.mockReset().mockResolvedValue(undefined);
  });

  const renderScreen = async () =>
    await render(
      <ToastProvider>
        <ItemDetail />
      </ToastProvider>,
    );

  it('cancels removal without changing the entry', async () => {
    const user = userEvent.setup();
    const view = await renderScreen();
    await user.press(view.getByRole('button', { name: 'Edit entry' }));
    await user.press(view.getByRole('button', { name: 'Remove from library' }));
    expect(view.getByText('Remove title?')).toBeTruthy();
    expect(mockRemoveItem).not.toHaveBeenCalled();
    await user.press(view.getByRole('button', { name: 'Cancel' }));
    expect(view.queryByText('Remove title?')).toBeNull();
    // The sheet title is still showing alongside the docked button.
    expect(view.getAllByText('Edit entry')).toHaveLength(2);
    expect(mockRemoveItem).not.toHaveBeenCalled();
    expect(mockUpdateItem).not.toHaveBeenCalled();
  });

  it('keeps the confirmation open for retry after failure and removes only on confirmation', async () => {
    jest.useFakeTimers();
    let resolveRemoval!: () => void;
    mockRemoveItem.mockRejectedValueOnce(new Error('offline')).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveRemoval = resolve;
        }),
    );
    const user = userEvent.setup();
    const view = await renderScreen();
    await user.press(view.getByRole('button', { name: 'Edit entry' }));
    await user.press(view.getByRole('button', { name: 'Remove from library' }));
    await user.press(view.getByRole('button', { name: 'Remove' }));
    await waitFor(() =>
      expect(view.getByText('Couldn’t remove this title. Please try again.')).toBeTruthy(),
    );
    expect(view.getByText('Remove title?')).toBeTruthy();
    await user.press(view.getByRole('button', { name: 'Remove' }));
    for (const button of view.getAllByRole('button', { name: 'Removing…' })) {
      expect(button).toBeDisabled();
    }
    expect(view.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(mockRemoveItem).toHaveBeenCalledTimes(2);
    expect(mockRemoveItem).toHaveBeenLastCalledWith({ itemId: 'item' });
    await act(async () => resolveRemoval());
    expect(require('expo-router').router.replace).toHaveBeenCalledWith('/(tabs)');
    await view.unmount();
    jest.useRealTimers();
  });

  it('trusts a missing item view instead of falling back to the library subscription', async () => {
    itemView = null;
    const view = await renderScreen();
    expect(view.getByText('Title not found')).toBeTruthy();
    expect(mockUseQuery).not.toHaveBeenCalledWith('listItems');
    expect(mockUseQuery).toHaveBeenCalledWith('listTagSuggestions', 'skip');
  });

  it('selects the lowest regular season and keeps unknown counts and specials available', async () => {
    itemView = {
      ...itemView,
      title: {
        ...title,
        seasons: [
          { season: 5, name: 'Season 5', episodeCount: 1, episodeCountVerified: true },
          { season: 0, name: 'Specials', episodeCount: 1, episodeCountVerified: true },
          { season: 1, name: 'Season 1', episodeCount: 0, episodeCountVerified: true },
          { season: 2, name: 'Season 2', episodeCount: 0, episodeCountVerified: false },
          { season: 3, name: 'Season 3', episodeCount: 0, episodeCountVerified: true },
        ],
      },
    };
    mockSeasonView = { 2: { season: seasonTwo, requestState: { state: 'succeeded' } } };
    const view = await renderScreen();
    const user = userEvent.setup();
    expect(view.getByText('Cut Man')).toBeTruthy();
    expect(mockTouchItemView).toHaveBeenCalledWith({ itemId: 'item', season: 2 });
    await user.press(view.getByLabelText('Choose season, current Season 2'));
    expect(view.getByLabelText('Select Season 2')).toBeTruthy();
    expect(view.getByText('Episodes pending')).toBeTruthy();
    expect(view.queryByLabelText('Select Season 1')).toBeNull();
    expect(view.queryByLabelText('Select Season 3')).toBeNull();
    await user.press(view.getByLabelText('Select Specials'));
    expect(mockTouchItemView).toHaveBeenLastCalledWith({ itemId: 'item', season: 0 });
  });

  it('uses the server-side whole-show action when the entry status becomes Watched', async () => {
    const view = await renderScreen();
    const user = userEvent.setup();
    await user.press(view.getByText('Edit entry'));
    expect(view.queryByLabelText('Increase times watched')).toBeNull();
    const watchedLabels = view.getAllByText('Watched', { exact: true });
    expect(watchedLabels.length).toBeGreaterThan(0);
    await user.press(watchedLabels[watchedLabels.length - 1]);
    expect(
      view.getByText('Marking this show as Watched will mark all released episodes as watched.'),
    ).toBeTruthy();
    await user.press(view.getByLabelText('Increase times watched'));
    await user.press(view.getByRole('button', { name: 'Dismiss drawer' }));

    await waitFor(() =>
      expect(mockMoveItemToWatched).toHaveBeenCalledWith({
        itemId: 'item',
        activityDate: localDateKey(),
      }),
    );
    expect(mockSetSeasonWatched).not.toHaveBeenCalled();
    expect(mockUpdateItem).toHaveBeenCalledWith(
      expect.not.objectContaining({ status: expect.anything() }),
    );
    expect(mockUpdateItem).toHaveBeenCalledWith(
      expect.objectContaining({ itemId: 'item', timesWatched: 2 }),
    );
    await user.press(view.getByText('Edit entry'));
    expect(view.queryByLabelText('Increase times watched')).toBeNull();
    await user.press(view.getByRole('button', { name: 'Dismiss drawer' }));
    expect(mockUpdateItem).toHaveBeenCalledTimes(1);
  });

  it('keeps an already-watched show in place when only its details change', async () => {
    itemView = {
      item: { ...item, status: 'watched', timesWatched: 1 },
      title,
      requestState: { title: { state: 'succeeded' } },
    };
    // With the automatic setting off, a watched show can be kept in Watching by hand.
    mockSettings = { airingInWatching: false };
    const view = await renderScreen();
    const user = userEvent.setup();
    await user.press(view.getByText('Edit entry'));
    await user.press(view.getByRole('switch', { name: 'Also in Watching' }));
    await user.press(view.getByLabelText('Rate 4 stars'));
    await user.press(view.getByRole('button', { name: 'Dismiss drawer' }));

    await waitFor(() =>
      expect(mockUpdateItem).toHaveBeenCalledWith(
        expect.objectContaining({
          itemId: 'item',
          status: 'watched',
          rating: 4,
          alsoWatching: true,
        }),
      ),
    );
    expect(mockMoveItemToWatched).not.toHaveBeenCalled();
  });

  it('hides "Also in Watching" while new episodes decide it automatically', async () => {
    itemView = {
      item: { ...item, status: 'watched', timesWatched: 1 },
      title,
      requestState: { title: { state: 'succeeded' } },
    };
    const view = await renderScreen();
    const user = userEvent.setup();
    await user.press(view.getByText('Edit entry'));
    expect(view.queryByRole('switch', { name: 'Also in Watching' })).toBeNull();
  });

  it('touches the selected season and forces refresh from pull-to-refresh', async () => {
    const view = await renderScreen();
    const user = userEvent.setup();
    await user.press(view.getByLabelText('Choose season, current Season 1'));
    await user.press(view.getByLabelText('Select Season 2'));
    expect(mockTouchItemView).toHaveBeenCalledWith({ itemId: 'item', season: 2 });
    const scroll = view.getByTestId('episode-list');
    await act(async () => scroll.props.refreshControl.props.onRefresh());
    expect(mockTouchItemView).toHaveBeenCalledWith({ itemId: 'item', season: 2, force: true });
  });

  it('keeps pull-to-refresh active until the metadata request finishes', async () => {
    const view = await renderScreen();
    let finishRefresh!: () => void;
    mockTouchItemView.mockImplementationOnce(
      () => new Promise<void>((resolve) => (finishRefresh = resolve)),
    );
    let refreshPromise!: Promise<void>;

    await act(async () => {
      refreshPromise = view.getByTestId('episode-list').props.refreshControl.props.onRefresh();
      await Promise.resolve();
    });
    expect(view.getByTestId('episode-list').props.refreshControl.props.refreshing).toBe(true);

    await act(async () => {
      finishRefresh();
      await refreshPromise;
    });
    expect(view.getByTestId('episode-list').props.refreshControl.props.refreshing).toBe(false);
  });

  it('offers a retry when an item refresh fails before request state is published', async () => {
    itemView = { item, title: null, requestState: { title: undefined } };
    mockSeasonView = {};
    mockTouchItemView.mockRejectedValueOnce(new Error('offline'));
    const view = await renderScreen();
    await waitFor(() => expect(view.getByText('Title details couldn’t be loaded.')).toBeTruthy());
    await userEvent.setup().press(view.getAllByText('Retry')[0]);
    expect(mockTouchItemView).toHaveBeenLastCalledWith({
      itemId: 'item',
      season: 1,
      force: true,
    });
    expect(view.queryByText('Title details couldn’t be loaded.')).toBeNull();
  });

  it('shows a non-blocking failure note when cached metadata exists', async () => {
    itemView = {
      item,
      title,
      requestState: { title: { state: 'failed' } },
    };
    mockSeasonView = { 1: { season: seasonOne, requestState: { state: 'failed' } } };
    const view = await renderScreen();
    expect(view.getAllByText('Couldn’t update. Pull to retry.')).toHaveLength(2);
    expect(view.queryByText('Title details couldn’t be loaded.')).toBeNull();
  });

  it('reserves cast space while empty cached metadata refreshes and clears it when no cast is found', async () => {
    itemView = {
      item,
      title: { ...title, cast: [] },
      requestState: { title: { state: 'inFlight' } },
    };
    const view = await renderScreen();
    expect(view.getByText('Cast')).toBeTruthy();
    expect(view.getByLabelText('Loading cast')).toBeTruthy();

    itemView = { ...itemView, requestState: { title: { state: 'succeeded' } } };
    await view.rerender(
      <ToastProvider>
        <ItemDetail />
      </ToastProvider>,
    );
    expect(view.queryByText('Cast')).toBeNull();
    expect(view.queryByLabelText('Loading cast')).toBeNull();
  });

  it('shows a skeleton on a cold title and renders when the subscription delivers', async () => {
    itemView = { item, title: null, requestState: { title: undefined } };
    mockSeasonView = { 1: null };
    const view = await renderScreen();
    expect(view.getByLabelText('Loading')).toBeTruthy();
    itemView = { item, title, requestState: { title: { state: 'succeeded' } } };
    mockSeasonView = { 1: { season: seasonOne, requestState: { state: 'succeeded' } } };
    await act(async () =>
      view.rerender(
        <ToastProvider>
          <ItemDetail />
        </ToastProvider>,
      ),
    );
    await waitFor(() => expect(view.getByText('Into the Ring')).toBeTruthy());
  });

  it('discards a returned season row whose identity does not match the active argument', async () => {
    mockSeasonView = {
      1: {
        season: seasonTwo,
        requestState: { state: 'succeeded' },
      },
    };
    const view = await renderScreen();
    expect(view.queryByText('Cut Man')).toBeNull();
    expect(view.getByLabelText('Loading')).toBeTruthy();
  });

  it('asks before marking a whole season unwatched', async () => {
    episodeProgressOverride = [
      {
        season: 1,
        watchedCount: 1,
        total: 1,
        currentWatchedCount: 1,
        currentTotal: 1,
        identityStale: false,
      },
    ];
    const view = await renderScreen();
    const user = userEvent.setup();
    await user.press(view.getByText('Mark season unwatched'));
    expect(view.getByText('Mark season unwatched?')).toBeTruthy();
    expect(mockSetSeasonWatched).not.toHaveBeenCalled();
    await user.press(view.getByRole('button', { name: 'Mark unwatched' }));
    await waitFor(() =>
      expect(mockSetSeasonWatched).toHaveBeenCalledWith(
        expect.objectContaining({ season: 1, watched: false }),
      ),
    );
  });

  it('judges an airing season by its whole-season aired count, not the loaded episodes', async () => {
    // Two listed episodes; the server reports one still to air and the aired one is watched.
    mockSeasonView = {
      1: {
        season: {
          ...seasonOne,
          episodes: [...seasonOne.episodes, { season: 1, episode: 2, name: 'Next week' }],
        },
        requestState: { state: 'succeeded' },
      },
    };
    mockSeasonUpcoming = { upcoming: 1, watchedUpcoming: 0 };
    episodeProgressOverride = [
      {
        season: 1,
        watchedCount: 1,
        total: 1,
        currentWatchedCount: 1,
        currentTotal: 2,
        identityStale: false,
      },
    ];
    const view = await renderScreen();
    const user = userEvent.setup();
    await user.press(view.getByText('Mark season unwatched'));
    expect(
      view.getByText('The watched episode in Season 1 will be marked unwatched.'),
    ).toBeTruthy();
  });

  it('reads None for an entry with no rating or tags', async () => {
    const view = await renderScreen();
    expect(view.getAllByText('None')).toHaveLength(2);
    expect(view.queryByText('Not rated')).toBeNull();
    expect(view.queryByText('No tags')).toBeNull();
  });

  it('shows an episode’s circle only once its saved state has loaded', async () => {
    savedEpisodes = undefined;
    const view = await renderScreen();
    // Its circle can't tell watched from unwatched yet, so screen readers skip it for now.
    expect(view.queryByRole('checkbox', { name: /^Mark episode 1 / })).toBeNull();
    savedEpisodes = [];
    await act(async () =>
      view.rerender(
        <ToastProvider>
          <ItemDetail />
        </ToastProvider>,
      ),
    );
    expect(view.getByRole('checkbox', { name: 'Mark episode 1 watched' })).toBeTruthy();
  });

  it('holds back the season action until its counts arrive', async () => {
    mockSeasonUpcoming = undefined;
    const view = await renderScreen();
    expect(view.queryByRole('button', { name: 'Mark season watched' })).toBeNull();
  });

  it('has nothing to mark while none of an airing season has aired', async () => {
    mockSeasonUpcoming = { upcoming: 1, watchedUpcoming: 0 };
    const view = await renderScreen();
    expect(view.getByText('No episodes aired yet')).toBeTruthy();
    expect(view.queryByRole('button', { name: 'No episodes aired yet' })).toBeNull();
  });

  it('derives season progress and mark-watched state from current identity counts', async () => {
    episodeProgressOverride = [
      {
        season: 1,
        watchedCount: 1,
        total: 1,
        currentWatchedCount: 0,
        currentTotal: 0,
        identityStale: true,
      },
    ];
    const view = await renderScreen();
    expect(view.getByText('0 / 1 watched')).toBeTruthy();
    const user = userEvent.setup();
    await user.press(view.getByText('Mark season watched'));
    await waitFor(() =>
      expect(mockSetSeasonWatched).toHaveBeenCalledWith({
        activityDate: localDateKey(),
        itemId: 'item',
        season: 1,
        watched: true,
        orderEpoch: 7,
        metadataProvider: 'tvdb',
      }),
    );
  });

  it('refreshes with a specific toast when the observed season epoch is stale', async () => {
    mockSetSeasonWatched.mockRejectedValueOnce(
      new Error('Season metadata changed; reload before marking the season watched'),
    );
    const view = await renderScreen();
    const user = userEvent.setup();
    await user.press(view.getByText('Mark season watched'));
    await waitFor(() => expect(view.getByText('Season data changed — refreshing')).toBeTruthy());
    expect(mockTouchItemView).toHaveBeenLastCalledWith({
      itemId: 'item',
      season: 1,
      force: true,
    });
  });

  it('subscribes saved episode state only for the selected season', async () => {
    mockSeasonView[2] = { season: seasonTwo, requestState: { state: 'succeeded' } };
    const view = await renderScreen();
    expect(mockUseQuery).toHaveBeenCalledWith('listEpisodes', {
      itemId: 'item',
      season: 1,
      pageCount: 1,
    });
    const user = userEvent.setup();
    await user.press(view.getByLabelText('Choose season, current Season 1'));
    await user.press(view.getByLabelText('Select Season 2'));
    expect(mockUseQuery).toHaveBeenCalledWith('listEpisodes', {
      itemId: 'item',
      season: 2,
      pageCount: 1,
    });
  });

  it('shows the start of a synopsis on the row and opens the episode page from it', async () => {
    mockSeasonView[1] = {
      ...mockSeasonView[1],
      season: {
        ...seasonOne,
        episodes: [{ ...seasonOne.episodes[0], overview: 'Twilight takes on a new mission.' }],
      },
    };
    const view = await renderScreen();
    expect(view.getByText('Twilight takes on a new mission.')).toBeTruthy();
    await userEvent.setup().press(view.getByLabelText(/^Episode 1, /));
    expect(mockPush).toHaveBeenCalledWith('/episode/item/1/1');
    // The row only opens the page: it neither ticks nor edits the episode.
    expect(mockSetEpisodeState).not.toHaveBeenCalled();
    expect(view.queryByRole('switch', { name: 'Watched' })).toBeNull();
  });

  it('opens the sheet to rate an episode once ticking it watched saves', async () => {
    mockSeasonView[1] = {
      ...mockSeasonView[1],
      season: {
        ...seasonOne,
        episodes: [{ ...seasonOne.episodes[0], overview: 'x'.repeat(401) }],
      },
    };
    const view = await renderScreen();
    const user = userEvent.setup();
    let resolveTick!: () => void;
    mockSetEpisodeState.mockImplementationOnce(
      () => new Promise<void>((resolve) => (resolveTick = resolve)),
    );
    await user.press(view.getByLabelText('Mark episode 1 watched'));
    expect(mockSetEpisodeState).toHaveBeenCalledWith(
      expect.objectContaining({
        itemId: 'item',
        season: 1,
        episode: 1,
        watched: true,
        activityDate: localDateKey(),
        seasonName: 'Season 1',
        overview: `${'x'.repeat(399)}…`,
      }),
    );
    // The sheet waits for the save, so it opens on the episode as watched.
    expect(view.queryByRole('switch', { name: 'Watched' })).toBeNull();
    savedEpisodes = [{ season: 1, episode: 1, watched: true, tags: [] }];
    await act(async () =>
      view.rerender(
        <ToastProvider>
          <ItemDetail />
        </ToastProvider>,
      ),
    );
    await act(async () => resolveTick());
    expect(view.getByRole('switch', { name: 'Watched' }).props.accessibilityState.checked).toBe(
      true,
    );
    expect(view.getByLabelText('Mark episode 1 unwatched')).toBeTruthy();
    let resolveFirst!: () => void;
    let resolveRating!: () => void;
    mockSetEpisodeState
      .mockImplementationOnce(() => new Promise<void>((resolve) => (resolveFirst = resolve)))
      .mockImplementationOnce(() => new Promise<void>((resolve) => (resolveRating = resolve)));
    // A second tap on the same star takes off half a star.
    await user.press(view.getByLabelText('Rate 4 stars'));
    // The selected star now says what it sets: half a star less.
    await user.press(view.getByLabelText('Rate 3.5 stars'));
    expect(mockSetEpisodeState).toHaveBeenLastCalledWith({
      itemId: 'item',
      season: 1,
      episode: 1,
      rating: 3.5,
    });
    expect(view.getByLabelText('Current rating').props.accessibilityValue.text).toBe(
      '3.5 out of 5 stars',
    );
    savedEpisodes = [{ season: 1, episode: 1, watched: true, rating: 3.5, tags: [] }];
    await act(async () => {
      resolveFirst();
      resolveRating();
    });
    await user.press(view.getByLabelText('Increase times watched'));
    expect(mockSetEpisodeState).toHaveBeenLastCalledWith({
      itemId: 'item',
      season: 1,
      episode: 1,
      timesWatched: 2,
    });
    await user.press(view.getByLabelText('Clear rating'));
    expect(mockSetEpisodeState).toHaveBeenLastCalledWith({
      itemId: 'item',
      season: 1,
      episode: 1,
      clearRating: true,
    });
    await user.press(view.getByLabelText('Dismiss drawer'));
    expect(view.queryByRole('switch', { name: 'Watched' })).toBeNull();
  });

  it('keeps an open sheet on its episode when a second tick saves', async () => {
    mockSeasonView[1] = {
      ...mockSeasonView[1],
      season: {
        ...seasonOne,
        episodes: [...seasonOne.episodes, { season: 1, episode: 2, name: 'Cut Man' }],
      },
    };
    const view = await renderScreen();
    const user = userEvent.setup();
    let resolveFirst!: () => void;
    let resolveSecond!: () => void;
    mockSetEpisodeState
      .mockImplementationOnce(() => new Promise<void>((resolve) => (resolveFirst = resolve)))
      .mockImplementationOnce(() => new Promise<void>((resolve) => (resolveSecond = resolve)));
    await user.press(view.getByLabelText('Mark episode 1 watched'));
    await user.press(view.getByLabelText('Mark episode 2 watched'));
    savedEpisodes = [
      { season: 1, episode: 1, watched: true, tags: [] },
      { season: 1, episode: 2, watched: true, tags: [] },
    ];
    await act(async () =>
      view.rerender(
        <ToastProvider>
          <ItemDetail />
        </ToastProvider>,
      ),
    );
    await act(async () => resolveFirst());
    expect(view.getByRole('switch', { name: 'Watched' })).toBeTruthy();
    await act(async () => resolveSecond());
    // Still episode 1's sheet: its rating goes to episode 1.
    await user.press(view.getByLabelText('Rate 4 stars'));
    expect(mockSetEpisodeState).toHaveBeenLastCalledWith({
      itemId: 'item',
      season: 1,
      episode: 1,
      rating: 4,
    });
  });

  it('opens no sheet for a tick that saves after the season changes', async () => {
    mockSeasonView[2] = { season: seasonTwo, requestState: { state: 'succeeded' } };
    const view = await renderScreen();
    const user = userEvent.setup();
    let resolveTick!: () => void;
    mockSetEpisodeState.mockImplementationOnce(
      () => new Promise<void>((resolve) => (resolveTick = resolve)),
    );
    await user.press(view.getByLabelText('Mark episode 1 watched'));
    await user.press(view.getByLabelText('Choose season, current Season 1'));
    await user.press(view.getByLabelText('Select Season 2'));
    await user.press(view.getByLabelText('Dismiss drawer'));
    await act(async () => resolveTick());
    expect(view.queryByRole('switch', { name: 'Watched' })).toBeNull();
    // Nor does it hold back the sheet for a tick in the season now shown.
    await user.press(view.getByLabelText('Mark episode 1 watched'));
    expect(mockSetEpisodeState).toHaveBeenLastCalledWith(
      expect.objectContaining({ season: 2, episode: 1, watched: true }),
    );
    expect(view.getByRole('switch', { name: 'Watched' })).toBeTruthy();
  });

  it('ticks without the sheet when it is switched off, and never opens it to untick', async () => {
    mockSettings = { airingInWatching: true, rateOnWatch: false };
    const view = await renderScreen();
    const user = userEvent.setup();
    await user.press(view.getByLabelText('Mark episode 1 watched'));
    expect(mockSetEpisodeState).toHaveBeenLastCalledWith(
      expect.objectContaining({ episode: 1, watched: true }),
    );
    expect(view.queryByRole('switch', { name: 'Watched' })).toBeNull();

    mockSettings = { airingInWatching: true, rateOnWatch: true };
    savedEpisodes = [{ season: 1, episode: 1, watched: true, tags: [] }];
    await act(async () =>
      view.rerender(
        <ToastProvider>
          <ItemDetail />
        </ToastProvider>,
      ),
    );
    await user.press(view.getByLabelText('Mark episode 1 unwatched'));
    expect(mockSetEpisodeState).toHaveBeenLastCalledWith(
      expect.objectContaining({ episode: 1, watched: false }),
    );
    expect(view.queryByRole('switch', { name: 'Watched' })).toBeNull();
  });

  it('resets the selected season before touching a cold item on route reuse', async () => {
    const titleWithSeasonFive = {
      ...title,
      seasons: [
        ...title.seasons,
        { season: 5, name: 'Season 5', episodeCount: 1, episodeCountVerified: true },
      ],
    };
    itemView = {
      item,
      title: titleWithSeasonFive,
      requestState: { title: { state: 'succeeded' } },
    };
    mockSeasonView[5] = {
      season: {
        season: 5,
        metadataProvider: 'tvdb',
        orderEpoch: 7,
        episodes: [{ season: 5, episode: 1, name: 'Far Future' }],
      },
      requestState: { state: 'succeeded' },
    };
    const view = await renderScreen();
    const user = userEvent.setup();
    await user.press(view.getByLabelText('Choose season, current Season 1'));
    await user.press(view.getByLabelText('Select Season 5'));
    await waitFor(() => expect(view.getByText('Far Future')).toBeTruthy());

    mockTouchItemView.mockClear();
    mockParams = { id: 'item-b' };
    itemView = {
      item: { ...item, _id: 'item-b', tmdbId: 999, title: 'Cold B' },
      title: null,
      requestState: { title: { state: 'inFlight' } },
    };
    mockSeasonView = {};
    await act(async () =>
      view.rerender(
        <ToastProvider>
          <ItemDetail />
        </ToastProvider>,
      ),
    );
    expect(mockTouchItemView).toHaveBeenCalledWith({ itemId: 'item-b', season: 1 });
    expect(mockTouchItemView).not.toHaveBeenCalledWith({ itemId: 'item-b', season: 5 });
  });

  it('resets pending item and episode drafts synchronously on route reuse', async () => {
    // Ticking saves; every edit after it stays pending.
    mockSetEpisodeState
      .mockImplementation(() => new Promise(() => undefined))
      .mockImplementationOnce(() => Promise.resolve());
    const view = await renderScreen();
    const user = userEvent.setup();
    await user.press(view.getByLabelText('Mark episode 1 watched'));
    savedEpisodes = [{ season: 1, episode: 1, watched: true, rating: undefined, tags: [] }];
    await act(async () =>
      view.rerender(
        <ToastProvider>
          <ItemDetail />
        </ToastProvider>,
      ),
    );
    await user.press(view.getByLabelText('Rate 4 stars'));
    await user.press(view.getByRole('switch', { name: 'Watched' }));
    expect(view.getByLabelText('Current rating').props.accessibilityValue.text).toBe(
      '4 out of 5 stars',
    );
    expect(view.getByRole('switch', { name: 'Watched' }).props.accessibilityState.disabled).toBe(
      true,
    );

    mockParams = { id: 'item-b' };
    itemView = {
      item: { ...item, _id: 'item-b', tmdbId: 999, title: 'Item B', rating: 1.5 },
      title: { ...title, tmdbId: 999, title: 'Item B' },
      requestState: { title: { state: 'succeeded' } },
    };
    mockSeasonView = { 1: { season: seasonOne, requestState: { state: 'succeeded' } } };
    savedEpisodes = [];
    await act(async () =>
      view.rerender(
        <ToastProvider>
          <ItemDetail />
        </ToastProvider>,
      ),
    );

    expect(view.getByText('★ 1.5')).toBeTruthy();
    // The new item opens with no sheet and nothing pending.
    expect(view.queryByRole('switch', { name: 'Watched' })).toBeNull();
    mockSetEpisodeState.mockReset().mockResolvedValue(undefined);
    await user.press(view.getByLabelText('Mark episode 1 watched'));
    savedEpisodes = [{ season: 1, episode: 1, watched: true, rating: undefined, tags: [] }];
    await act(async () =>
      view.rerender(
        <ToastProvider>
          <ItemDetail />
        </ToastProvider>,
      ),
    );
    expect(view.getByRole('switch', { name: 'Watched' }).props.accessibilityState.disabled).toBe(
      false,
    );
    expect(view.getByLabelText('Current rating').props.accessibilityValue.text).toBe('Not rated');
  });

  it('keeps loaded episodes ticked while the next page of saved state loads', async () => {
    mockSeasonView[1] = {
      ...mockSeasonView[1],
      season: {
        ...mockSeasonView[1].season,
        episodes: Array.from({ length: 121 }, (_, index) => ({
          season: 1,
          episode: index + 1,
          name: `Episode ${index + 1}`,
        })),
      },
    };
    savedEpisodes = [{ season: 1, episode: 1, watched: true, tags: [] }];
    mockSavedLoading = true;
    const view = await renderScreen();
    const user = userEvent.setup();
    await user.press(view.getByText('Load more episodes'));
    await act(async () =>
      view.rerender(
        <ToastProvider>
          <ItemDetail />
        </ToastProvider>,
      ),
    );
    const first = view.getByRole('checkbox', { name: 'Mark episode 1 unwatched' });
    expect(first.props.accessibilityState).toMatchObject({ checked: true, disabled: false });
  });

  it('renders the first season page and loads more episodes', async () => {
    mockSeasonView[1] = {
      ...mockSeasonView[1],
      season: {
        ...mockSeasonView[1].season,
        episodes: Array.from({ length: 121 }, (_, index) => ({
          season: 1,
          episode: index + 1,
          name: `Episode ${index + 1}`,
        })),
      },
    };
    const view = await renderScreen();
    expect(view.getByText('Episode 1')).toBeTruthy();
    expect(episodeData(view)).toHaveLength(120);
    const user = userEvent.setup();
    await user.press(view.getByText('Load more episodes'));
    expect(mockLoadMore).toHaveBeenCalledWith(1);
    await act(async () =>
      view.rerender(
        <ToastProvider>
          <ItemDetail />
        </ToastProvider>,
      ),
    );
    expect(episodeData(view)).toHaveLength(121);
  });
});
