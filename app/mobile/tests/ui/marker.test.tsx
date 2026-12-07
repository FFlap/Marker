import { localDateKey } from '@/hooks/use-local-today';
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockReorderItem = jest.fn();
const mockUseMutation = jest.fn(() => mockReorderItem);
const mockMoveItemToWatched = jest.fn();
const mockRefreshWatching = jest.fn(async () => null);
let mockQueryShouldThrow = false;
let mockDropTargetMeasured = true;
const mockUseQuery = jest.fn((ref: unknown) =>
  mockQueryShouldThrow
    ? (() => {
        throw new Error('query failed');
      })()
    : String(ref).includes('getSettings')
      ? { defaultView: 'list' }
      : items,
);

const items = [
  {
    _id: 'a',
    _creationTime: 1,
    userId: 'u',
    tmdbId: 299534,
    mediaType: 'movie',
    isAnime: false,
    title: 'Avengers: Endgame',
    releaseDate: '2019-04-24',
    status: 'watched',
    rating: 5,
    timesWatched: 1,
    tags: ['hero'],
    rank: 1,
    createdAt: 1,
    updatedAt: 1,
  },
  {
    _id: 'b',
    _creationTime: 1,
    userId: 'u',
    tmdbId: 61889,
    mediaType: 'tv',
    isAnime: false,
    title: 'Daredevil',
    status: 'watching',
    timesWatched: 0,
    tags: ['hero'],
    rank: 1,
    createdAt: 1,
    updatedAt: 1,
  },
  {
    _id: 'c',
    _creationTime: 1,
    userId: 'u',
    tmdbId: 83121,
    mediaType: 'tv',
    title: 'Kaguya-sama: Love Is War',
    status: 'watchlist',
    timesWatched: 0,
    tags: [],
    genres: ['Animation'],
    isAnime: true,
    rank: 1,
    createdAt: 1,
    updatedAt: 1,
  },
  {
    _id: 'd',
    _creationTime: 1,
    userId: 'u',
    tmdbId: 1422,
    mediaType: 'tv',
    isAnime: false,
    title: 'The Middle',
    status: 'watched',
    rating: 4,
    timesWatched: 1,
    tags: ['comedy'],
    rank: 2,
    createdAt: 1,
    updatedAt: 1,
  },
  {
    _id: 'e',
    _creationTime: 1,
    userId: 'u',
    tmdbId: 203737,
    mediaType: 'tv',
    isAnime: true,
    title: 'Oshi no Ko',
    status: 'watched',
    rating: 4.25,
    timesWatched: 1,
    tags: ['anime'],
    rank: 3,
    createdAt: 1,
    updatedAt: 1,
  },
  {
    _id: 'f',
    _creationTime: 1,
    userId: 'u',
    tmdbId: 154391,
    mediaType: 'tv',
    isAnime: true,
    title: "Shikimori's Not Just a Cutie",
    status: 'watching',
    timesWatched: 0,
    tags: ['anime'],
    rank: 2,
    createdAt: 1,
    updatedAt: 1,
  },
  {
    _id: 'g',
    _creationTime: 1,
    userId: 'u',
    tmdbId: 1399,
    mediaType: 'tv',
    isAnime: false,
    title: 'Game of Thrones',
    status: 'dropped',
    timesWatched: 0,
    tags: ['fantasy'],
    rank: 1,
    createdAt: 1,
    updatedAt: 1,
  },
  {
    _id: 'h',
    _creationTime: 1,
    userId: 'u',
    tmdbId: 12225,
    mediaType: 'tv',
    title: 'Peppa Pig',
    status: 'watchlist',
    timesWatched: 0,
    tags: [],
    genres: ['Animation', 'Kids'],
    isAnime: false,
    rank: 2,
    createdAt: 1,
    updatedAt: 1,
  },
];
const mockDragEnds = new Map<
  string,
  (event: { data: typeof items; from: number; to: number }) => void
>();
const mockDragBegins = new Map<
  string,
  (event: { item: (typeof items)[number]; index: number }) => void
>();
const mockDragMoves = new Map<
  string,
  (event: { absoluteX: number; absoluteY: number; scrollOffset: number }) => void
>();
jest.mock('convex/react', () => ({
  useQuery: (...args: [unknown]) => mockUseQuery(...args),
  useMutation: (ref: unknown) =>
    String(ref).includes('refreshWatching') ? mockRefreshWatching : mockUseMutation(),
  useAction: (ref: unknown) =>
    String(ref).includes('moveItemToWatched') ? mockMoveItemToWatched : jest.fn(),
}));
jest.mock('@marker/shared/api', () => ({
  api: {
    library: {
      items: { listItems: 'library/items:listItems' },
      ordering: { reorderItem: 'library/ordering:reorderItem' },
      seasonWatched: { moveItemToWatched: 'library/seasonWatched:moveItemToWatched' },
    },
    settings: { getSettings: 'settings.getSettings' },
    profiles: { me: 'profiles.me' },
    episodeHub: { refreshWatching: 'episodeHub.refreshWatching' },
  },
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/components/NativeDraggableGrid', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    NativeDraggableGrid: ({
      data,
      leading = [],
      renderItem,
      onDragEnd,
      onDragBegin,
      onDragMove,
      onDropTarget,
    }: {
      onDragBegin: (event: { item: (typeof items)[number]; index: number }) => void;
      onDragMove: (event: { absoluteX: number; absoluteY: number; scrollOffset: number }) => void;
      onDropTarget: (target: (() => { index: number; distance: number }) | undefined) => void;
      data: typeof items;
      leading?: { key: string; element: React.ReactNode }[];
      renderItem: (event: {
        item: (typeof items)[number];
        index: number;
        isActive: boolean;
      }) => React.ReactNode;
      onDragEnd: (event: { data: typeof items; from: number; to: number }) => void;
    }) => {
      React.useEffect(() => {
        onDropTarget(() => ({
          index: 1,
          distance: data[0]?.status === 'watched' ? (mockDropTargetMeasured ? 0 : Infinity) : 999,
        }));
        return () => onDropTarget(undefined);
      }, [onDropTarget, data]);
      return (
        <View>
          {(() => {
            const key = data.map((item) => item._id).join(',');
            mockDragBegins.set(key, onDragBegin);
            mockDragMoves.set(key, onDragMove);
            mockDragEnds.set(key, onDragEnd);
            return null;
          })()}
          {leading.map((cell) => (
            <View key={`leading-${cell.key}`} testID={`leading-${cell.key}`}>
              {cell.element}
            </View>
          ))}
          {data.map((item, index) => (
            <View key={item._id}>{renderItem({ item, index, isActive: false })}</View>
          ))}
        </View>
      );
    },
  };
});
jest.mock('expo-image', () => ({ Image: require('react-native').Image }));
jest.mock('../../src/components/ui/drawer', () => {
  const React = require('react');
  const { Text, View } = require('react-native');
  const Passthrough = ({ children }: { children: React.ReactNode }) => <>{children}</>;
  const Container = ({ children }: { children: React.ReactNode }) => <View>{children}</View>;
  const Label = ({ children }: { children: React.ReactNode }) => <Text>{children}</Text>;
  return {
    Drawer: (props: { children: React.ReactNode; onOpenChange?: (open: boolean) => void }) => (
      <View {...props} testID="confirmation-drawer" />
    ),
    DrawerClose: Passthrough,
    DrawerContent: Container,
    DrawerHeader: Container,
    DrawerTitle: Label,
    DrawerTrigger: ({ children }: { children: React.ReactNode }) => children,
    DrawerScrollView: require('react-native').ScrollView,
  };
});
import { AccountLoadingContext } from '../../src/hooks/useAccountLoading';

/** Opens a filter row in the sheet, picks an option, and returns to the list of filters. */
async function chooseFilter(
  q: Awaited<ReturnType<typeof render>>,
  section: string,
  option: string,
  role: 'radio' | 'checkbox' = 'radio',
) {
  await fireEvent.press(q.getByLabelText(new RegExp(`^${section}, `)));
  await fireEvent.press(q.getByRole(role, { name: option }));
  await fireEvent.press(q.getByLabelText('Back to sort & filter'));
}
import Library from '../../src/app/(tabs)/index';
import { ToastProvider } from '../../src/components/ui/Toast';

describe('Marker library', () => {
  beforeEach(() => {
    mockReorderItem.mockReset();
    mockMoveItemToWatched.mockReset();
    (jest.requireMock('expo-router').router.push as jest.Mock).mockReset();
    mockDragEnds.clear();
    mockDragBegins.clear();
    mockDragMoves.clear();
    mockQueryShouldThrow = false;
    mockDropTargetMeasured = true;
    mockUseQuery.mockImplementation((ref: unknown) => {
      if (mockQueryShouldThrow) throw new Error('query failed');
      if (String(ref).includes('getSettings')) return { defaultView: 'list' };
      if (String(ref).includes('profiles.me')) return { username: 'markerfan', isPublic: false };
      return items;
    });
  });
  it('shows a retry boundary when the library query throws', async () => {
    mockQueryShouldThrow = true;
    const consoleError = console.error as jest.Mock;
    const errorImplementation = consoleError.getMockImplementation();
    consoleError.mockImplementation(() => {});
    const q = await render(
      <ToastProvider>
        <Library />
      </ToastProvider>,
    );
    expect(q.getByText('Couldn’t load your library.')).toBeTruthy();
    mockQueryShouldThrow = false;
    await fireEvent.press(q.getByText('Retry'));
    expect(q.getByText('Avengers: Endgame')).toBeTruthy();
    consoleError.mockImplementation(errorImplementation);
  });
  it('renders an empty library for a newly provisioned account', async () => {
    mockUseQuery.mockImplementation((ref: unknown) => {
      if (String(ref).includes('getSettings')) return { defaultView: 'list' };
      if (String(ref).includes('profiles.me')) return { username: 'newviewer', isPublic: false };
      return [];
    });

    const q = await render(
      <ToastProvider>
        <Library />
      </ToastProvider>,
    );

    expect(q.queryByText('Couldn’t load your library.')).toBeNull();
    expect(q.getAllByText('No titles yet')).toHaveLength(4);
    expect(q.getByLabelText('Add title')).toBeTruthy();
  });
  const view = () =>
    render(
      <ToastProvider>
        <Library />
      </ToastProvider>,
    );
  it('separates movies, TV shows, and anime without changing the stored media type', async () => {
    const q = await view();
    await chooseFilter(q, 'Type', 'TV shows');
    expect(q.queryByText('Avengers: Endgame')).toBeNull();
    expect(q.getByText('Daredevil')).toBeTruthy();
    expect(q.queryByText('Kaguya-sama: Love Is War')).toBeNull();
    await chooseFilter(q, 'Type', 'Anime');
    expect(q.getByText('Kaguya-sama: Love Is War')).toBeTruthy();
    expect(q.getByText('Oshi no Ko')).toBeTruthy();
    expect(q.queryByText('Daredevil')).toBeNull();
    expect(q.queryByText('Peppa Pig')).toBeNull();
  });

  it('filters by entry status and only shows the selected status section', async () => {
    const q = await view();
    await chooseFilter(q, 'Status', 'Watching');
    expect(q.getByText('Daredevil')).toBeTruthy();
    expect(q.getByText("Shikimori's Not Just a Cutie")).toBeTruthy();
    expect(q.queryByText('Avengers: Endgame')).toBeNull();
    expect(q.queryByText('Game of Thrones')).toBeNull();
    expect(q.queryAllByText('Watched', { exact: true })).toHaveLength(0);
    expect(q.getAllByText('Watching', { exact: true })).toHaveLength(2);
    await chooseFilter(q, 'Status', 'Dropped');
    expect(q.getByText('Game of Thrones')).toBeTruthy();
    expect(q.queryByText('Daredevil')).toBeNull();
    expect(q.getAllByText('Dropped', { exact: true })).toHaveLength(2);
  });

  it('also lists a watched show with a new episode out under Watching', async () => {
    const airing = {
      _id: 'airing',
      _creationTime: 1,
      userId: 'u',
      tmdbId: 120089,
      mediaType: 'tv',
      isAnime: true,
      title: 'SPY x FAMILY',
      status: 'watched',
      timesWatched: 1,
      tags: [],
      rank: 9,
      createdAt: 1,
      updatedAt: 1,
      nextEpisode: { season: 1, episode: 3, chunkIndex: 0, airDate: '2000-01-01' },
    } as unknown as (typeof items)[number];
    items.push(airing);
    try {
      const q = await view();
      // Ranked under Watched, and first in the Watching grid.
      expect(q.getAllByText('SPY x FAMILY')).toHaveLength(2);
      expect(q.getByTestId('leading-airing')).toBeTruthy();
      await chooseFilter(q, 'Status', 'Watching');
      expect(q.getAllByText('SPY x FAMILY')).toHaveLength(1);
      expect(q.getByText('Daredevil')).toBeTruthy();
    } finally {
      items.pop();
    }
  });

  it('filters rating and tags', async () => {
    const q = await view();
    await chooseFilter(q, 'Rating', '5★ only');
    expect(q.getByText('Avengers: Endgame')).toBeTruthy();
    expect(q.queryByText('Oshi no Ko')).toBeNull();
    await chooseFilter(q, 'Rating', 'Any rating');
    await chooseFilter(q, 'Tags', 'anime', 'checkbox');
    expect(q.getByText('Oshi no Ko')).toBeTruthy();
    expect(q.queryByText('The Middle')).toBeNull();
  });
  it('search narrows the library', async () => {
    const q = await view();
    await fireEvent.changeText(q.getByTestId('library-search'), 'Dare');
    expect(q.getByText('Daredevil')).toBeTruthy();
    expect(q.queryByText('Avengers: Endgame')).toBeNull();
  });

  it('resets hidden controls when reduced motion toggles before the next scroll', async () => {
    let emit: (enabled: boolean) => void = () => undefined;
    const originalSubscribe = jest
      .mocked(AccessibilityInfo.addEventListener)
      .getMockImplementation();
    const originalRead = jest
      .mocked(AccessibilityInfo.isReduceMotionEnabled)
      .getMockImplementation();
    const subscription = jest
      .spyOn(AccessibilityInfo, 'addEventListener')
      .mockImplementation((_event, listener) => {
        emit = listener;
        return { remove: jest.fn() };
      });
    const initial = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    try {
      const q = await view();
      await fireEvent.scroll(q.getByTestId('library-scroll'), {
        nativeEvent: { contentOffset: { y: 80 } },
      });
      expect(q.getByTestId('library-toolbar-motion').props.pointerEvents).toBe('none');
      await act(() => emit(true));
      expect(q.getByTestId('library-toolbar-motion').props.pointerEvents).toBe('auto');
      await act(() => emit(false));
      await fireEvent.scroll(q.getByTestId('library-scroll'), {
        nativeEvent: { contentOffset: { y: 81 } },
      });
      expect(q.getByTestId('library-toolbar-motion').props.pointerEvents).toBe('auto');
      await q.unmount();
    } finally {
      subscription.mockRestore();
      initial.mockRestore();
      if (originalSubscribe) subscription.mockImplementation(originalSubscribe);
      if (originalRead) initial.mockImplementation(originalRead);
    }
  });

  it('disables the hidden toolbar and Add button while scrolled away from the top', async () => {
    const q = await view();
    const scroll = q.getByTestId('library-scroll');
    await act(async () => {
      fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { y: 80 } } });
      await Promise.resolve();
    });
    expect(q.getByTestId('library-toolbar-motion').props.pointerEvents).toBe('none');
    // Faded out, it takes no touches and screen readers skip it.
    expect(q.getByTestId('library-add', { includeHiddenElements: true }).props.pointerEvents).toBe(
      'none',
    );
    expect(q.queryByRole('button', { name: 'Add title' })).toBeNull();
    await act(async () => {
      fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { y: 0 } } });
      await Promise.resolve();
    });
    expect(q.getByTestId('library-toolbar-motion').props.pointerEvents).toBe('auto');
    expect(q.getByTestId('library-add').props.pointerEvents).toBe('auto');
    expect(q.getByRole('button', { name: 'Add title' })).toBeTruthy();
  });

  it.each([
    ['start', ['e', 'a', 'd'], 2, 0, { itemId: 'e', afterId: 'a' }],
    ['middle', ['a', 'e', 'd'], 2, 1, { itemId: 'e', beforeId: 'a', afterId: 'd' }],
    ['end', ['d', 'e', 'a'], 0, 2, { itemId: 'a', beforeId: 'e' }],
  ])('reorders an item to the %s with exact neighbors', async (_label, ids, from, to, payload) => {
    await view();
    const onDragEnd = mockDragEnds.get('a,d,e');
    expect(onDragEnd).toBeDefined();
    await act(async () => {
      onDragEnd?.({ data: ids.map((id) => items.find((item) => item._id === id)!), from, to });
    });
    expect(mockReorderItem).toHaveBeenCalledWith(payload);
  });

  it('shows a toast when reorder fails', async () => {
    mockReorderItem.mockRejectedValueOnce(new Error('nope'));
    const q = await view();
    await act(async () => {
      mockDragEnds.get('a,d,e')?.({ data: [items[3], items[4], items[0]], from: 0, to: 2 });
    });
    expect(await q.findByText('Couldn’t save order')).toBeTruthy();
  });

  it('keeps the dropped order until query acknowledgement, then accepts later server orders', async () => {
    let finish!: () => void;
    mockReorderItem.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const q = await view();
    await act(async () => {
      mockDragEnds.get('a,d,e')?.({ data: [items[3], items[4], items[0]], from: 0, to: 2 });
    });
    const titles = () =>
      q
        .getAllByRole('button')
        .map((node) => String(node.props.accessibilityLabel ?? '').replace(/^\d+\. /, ''))
        .filter((label) => ['Avengers: Endgame', 'The Middle', 'Oshi no Ko'].includes(label));
    expect(titles()).toEqual(['The Middle', 'Oshi no Ko', 'Avengers: Endgame']);
    await act(async () => finish());
    expect(titles()).toEqual(['The Middle', 'Oshi no Ko', 'Avengers: Endgame']);
    const query = mockUseQuery.getMockImplementation()!;
    mockUseQuery.mockImplementation((ref) =>
      String(ref).includes('listItems')
        ? items.map((item) => ({ ...item, rank: ['d', 'e', 'a'].indexOf(item._id) }))
        : query(ref),
    );
    await q.rerender(
      <ToastProvider>
        <Library />
      </ToastProvider>,
    );
    expect(titles()).toEqual(['The Middle', 'Oshi no Ko', 'Avengers: Endgame']);
    mockUseQuery.mockImplementation(query);
    await q.rerender(
      <ToastProvider>
        <Library />
      </ToastProvider>,
    );
    expect(titles()).toEqual(['Avengers: Endgame', 'The Middle', 'Oshi no Ko']);
  });

  it.each(['succeeds', 'fails'])(
    'keeps a rapid reverse reorder until the latest save %s',
    async (outcome) => {
      let finishFirst!: () => void;
      let finishLatest!: () => void;
      mockReorderItem
        .mockImplementationOnce(
          () =>
            new Promise<void>((resolve) => {
              finishFirst = resolve;
            }),
        )
        .mockImplementationOnce(
          () =>
            new Promise<void>((resolve, reject) => {
              finishLatest =
                outcome === 'succeeds' ? resolve : () => reject(new Error('Save failed'));
            }),
        );
      let serverItems = items;
      const query = mockUseQuery.getMockImplementation()!;
      mockUseQuery.mockImplementation((ref) =>
        String(ref).includes('listItems') ? serverItems : query(ref),
      );
      const q = await view();
      const original = ['Avengers: Endgame', 'The Middle', 'Oshi no Ko'];
      const earlier = ['The Middle', 'Oshi no Ko', 'Avengers: Endgame'];
      const titles = () =>
        q
          .getAllByRole('button')
          .map((node) => String(node.props.accessibilityLabel ?? '').replace(/^\d+\. /, ''))
          .filter((label) => original.includes(label));
      const refresh = () =>
        q.rerender(
          <ToastProvider>
            <Library />
          </ToastProvider>,
        );
      await act(async () => {
        mockDragEnds.get('a,d,e')?.({ data: [items[3], items[4], items[0]], from: 0, to: 2 });
      });
      await act(async () => {
        mockDragEnds.get('d,e,a')?.({ data: [items[0], items[3], items[4]], from: 2, to: 0 });
      });
      expect(titles()).toEqual(original);
      await act(async () => finishFirst());
      const firstSaved = items.map((item) => ({ ...item, rank: item._id === 'a' ? 4 : item.rank }));
      serverItems = firstSaved;
      await refresh();
      expect(titles()).toEqual(original);
      await act(async () => finishLatest());
      expect(titles()).toEqual(outcome === 'succeeds' ? original : earlier);
      serverItems = items;
      await refresh();
      expect(titles()).toEqual(original);
      serverItems = firstSaved;
      await refresh();
      expect(titles()).toEqual(earlier);
    },
  );

  it.each(['added', 'removed', 'replaced'])(
    'acknowledges a reorder when a title was %s before the saved query rendered',
    async (change) => {
      mockReorderItem.mockResolvedValueOnce(4);
      let serverItems = items;
      const query = mockUseQuery.getMockImplementation()!;
      mockUseQuery.mockImplementation((ref) =>
        String(ref).includes('listItems') ? serverItems : query(ref),
      );
      const q = await view();
      await act(async () => {
        mockDragEnds.get('a,d,e')?.({ data: [items[3], items[4], items[0]], from: 0, to: 2 });
      });
      serverItems = items
        .filter((item) => change === 'added' || item._id !== 'e')
        .map((item) => ({
          ...item,
          status: item._id === 'b' && change !== 'removed' ? 'watched' : item.status,
          rank: item._id === 'a' ? 4 : item.rank,
        }));
      const titles = () => {
        const watched = new Set(
          serverItems.filter((item) => item.status === 'watched').map((item) => item.title),
        );
        return q
          .getAllByRole('button')
          .map((node) => String(node.props.accessibilityLabel ?? '').replace(/^\d+\. /, ''))
          .filter((label) => watched.has(label));
      };
      const savedTitles = () =>
        serverItems
          .filter((item) => item.status === 'watched')
          .sort((left, right) => left.rank - right.rank)
          .map((item) => item.title);
      const refresh = () =>
        q.rerender(
          <ToastProvider>
            <Library />
          </ToastProvider>,
        );
      await refresh();
      expect(titles()).toEqual(savedTitles());
      serverItems = serverItems.map((item) => ({ ...item, rank: -item.rank }));
      await refresh();
      expect(titles()).toEqual(savedTitles());
    },
  );

  it('reorders with accessibility move actions using exact neighbors', async () => {
    mockReorderItem.mockImplementationOnce(() => new Promise(() => {}));
    const q = await view();
    await act(async () => {
      fireEvent(q.getByLabelText(/^(\d+\. )?The Middle$/), 'accessibilityAction', {
        nativeEvent: { actionName: 'moveUp' },
      });
      await Promise.resolve();
    });
    expect(mockReorderItem).toHaveBeenCalledWith({
      itemId: 'd',
      afterId: 'a',
      beforeId: undefined,
    });

    mockReorderItem.mockClear();
    await act(async () => {
      fireEvent(q.getByLabelText(/^(\d+\. )?The Middle$/), 'accessibilityAction', {
        nativeEvent: { actionName: 'moveDown' },
      });
      await Promise.resolve();
    });
    expect(mockReorderItem).toHaveBeenCalledWith({
      itemId: 'd',
      beforeId: 'a',
      afterId: 'e',
    });
  });

  it('confirms watched category moves and applies the watched action', async () => {
    const q = await view();
    await act(async () => {
      fireEvent(q.getByLabelText('Daredevil'), 'accessibilityAction', {
        nativeEvent: { actionName: 'moveTo:watched' },
      });
    });
    expect(q.getByText('Mark as watched?')).toBeTruthy();
    expect(q.getByText(/released episodes will be marked watched/)).toBeTruthy();
    await act(async () => {
      fireEvent.press(q.getByText('Mark watched'));
      await Promise.resolve();
    });
    expect(mockMoveItemToWatched).toHaveBeenCalledWith({
      activityDate: localDateKey(),
      itemId: 'b',
      beforeId: 'e',
    });
  });

  it('moves straight to Watched without a sheet when confirmation is turned off', async () => {
    mockUseQuery.mockImplementation((ref: unknown) => {
      if (String(ref).includes('getSettings'))
        return { defaultView: 'list', confirmWatchedMove: false };
      if (String(ref).includes('profiles.me')) return { username: 'markerfan', isPublic: false };
      return items;
    });
    let finish!: () => void;
    mockMoveItemToWatched.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const q = await view();
    await act(async () => {
      fireEvent(q.getByLabelText('Daredevil'), 'accessibilityAction', {
        nativeEvent: { actionName: 'moveTo:watched' },
      });
      await Promise.resolve();
    });
    // Saving is still in flight, and no confirmation appeared for it.
    expect(mockMoveItemToWatched).toHaveBeenCalledTimes(1);
    expect(q.queryByText('Mark as watched?')).toBeNull();
    await act(async () => finish());
    expect(q.queryByText('Mark as watched?')).toBeNull();
  });

  it('preserves a cross-status insertion through watched confirmation and saving', async () => {
    let finish!: () => void;
    mockMoveItemToWatched.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const q = await view();
    await act(() => mockDragBegins.get('b,f')!({ item: items[1], index: 0 }));
    await act(() => mockDragMoves.get('b,f')!({ absoluteX: 150, absoluteY: 100, scrollOffset: 0 }));
    await act(() => mockDragEnds.get('b,f')!({ data: [items[1], items[5]], from: 0, to: 0 }));
    expect(q.getByText('Mark as watched?')).toBeTruthy();
    expect(mockMoveItemToWatched).not.toHaveBeenCalled();
    // Keep the dropped title between its destination neighbors during confirmation.
    expect(mockDragBegins.has('a,b,d,e')).toBe(true);
    expect(mockDragBegins.has('f')).toBe(true);
    await act(async () => {
      fireEvent.press(q.getByText('Mark watched'));
      await Promise.resolve();
    });
    expect(q.getByText('Marking…')).toBeTruthy();
    expect(mockMoveItemToWatched).toHaveBeenCalledTimes(1);
    expect(mockMoveItemToWatched).toHaveBeenCalledWith({
      itemId: 'b',
      beforeId: 'a',
      afterId: 'd',
      activityDate: localDateKey(),
    });
    await act(async () => {
      finish();
    });
    await waitFor(() => expect(q.queryByText('Mark as watched?')).toBeNull());
    const titles = () =>
      q
        .getAllByRole('button')
        .map((node) => String(node.props.accessibilityLabel ?? '').replace(/^\d+\. /, ''))
        .filter((title) => items.some((item) => item.title === title));
    expect(titles().slice(0, 4)).toEqual([
      'Avengers: Endgame',
      'Daredevil',
      'The Middle',
      'Oshi no Ko',
    ]);
    // The successful action can resolve before the subscribed query updates.
    const query = mockUseQuery.getMockImplementation()!;
    mockUseQuery.mockImplementation((ref) =>
      String(ref).includes('listItems')
        ? items.map((item) => (item._id === 'b' ? { ...item, status: 'watched', rank: 1.5 } : item))
        : query(ref),
    );
    await q.rerender(
      <ToastProvider>
        <Library />
      </ToastProvider>,
    );
    expect(titles().slice(0, 4)).toEqual([
      'Avengers: Endgame',
      'Daredevil',
      'The Middle',
      'Oshi no Ko',
    ]);
    mockUseQuery.mockImplementation(query);
    await q.rerender(
      <ToastProvider>
        <Library />
      </ToastProvider>,
    );
    expect(titles().slice(0, 3)).toEqual(['Avengers: Endgame', 'The Middle', 'Oshi no Ko']);
  });

  it('restores the source position when a Watched drop is cancelled', async () => {
    const q = await view();
    const titles = () =>
      q
        .getAllByRole('button')
        .map((node) => String(node.props.accessibilityLabel ?? '').replace(/^\d+\. /, ''))
        .filter((title) => items.some((item) => item.title === title));
    const before = titles();
    await act(() => mockDragBegins.get('b,f')!({ item: items[1], index: 0 }));
    await act(() => mockDragMoves.get('b,f')!({ absoluteX: 150, absoluteY: 100, scrollOffset: 0 }));
    await act(() => mockDragEnds.get('b,f')!({ data: [items[1], items[5]], from: 0, to: 0 }));
    expect(titles().slice(0, 4)).toEqual([
      'Avengers: Endgame',
      'Daredevil',
      'The Middle',
      'Oshi no Ko',
    ]);
    await fireEvent(
      q.getAllByTestId('confirmation-drawer').find((node) => node.props.open)!,
      'openChange',
      false,
    );
    expect(titles()).toEqual(before);
    await waitFor(() => expect(q.queryByText('Mark as watched?')).toBeNull());
    expect(mockMoveItemToWatched).not.toHaveBeenCalled();
  });

  it('does not save a reorder in the gap outside the nearest source section', async () => {
    const q = await view();
    await fireEvent(
      q
        .getAllByText('Watched')
        .map((node) => {
          let current: typeof node | null = node;
          while (current && !current.props.onLayout) current = current.parent;
          return current;
        })
        .find((node) => node?.props.onLayout)!,
      'layout',
      {
        nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 100 } },
      },
    );
    await act(() => mockDragBegins.get('a,d,e')!({ item: items[0], index: 0 }));
    await act(() => {
      expect(
        mockDragMoves.get('a,d,e')!({ absoluteX: 150, absoluteY: 10000, scrollOffset: 0 }),
      ).toBe(false);
    });
    await act(() =>
      mockDragEnds.get('a,d,e')!({ data: [items[3], items[4], items[0]], from: 0, to: 2 }),
    );
    expect(mockReorderItem).not.toHaveBeenCalled();
  });

  it('cancels an unmeasured cross-status drop without reordering the source', async () => {
    mockDropTargetMeasured = false;
    await view();
    await act(() => mockDragBegins.get('b,f')!({ item: items[1], index: 0 }));
    await act(() => mockDragMoves.get('b,f')!({ absoluteX: 150, absoluteY: 100, scrollOffset: 0 }));
    await act(() => mockDragEnds.get('b,f')!({ data: [items[5], items[1]], from: 0, to: 1 }));
    expect(mockMoveItemToWatched).not.toHaveBeenCalled();
    expect(mockReorderItem).not.toHaveBeenCalled();
  });

  it('moves directly into non-watched categories', async () => {
    const q = await view();
    await act(async () => {
      fireEvent(q.getByLabelText('Kaguya-sama: Love Is War'), 'accessibilityAction', {
        nativeEvent: { actionName: 'moveTo:dropped' },
      });
      await Promise.resolve();
    });
    expect(mockReorderItem).toHaveBeenCalledWith({
      itemId: 'c',
      beforeId: 'g',
      status: 'dropped',
    });
  });

  it('uses the saved poster view and reorders tiles with accessibility actions', async () => {
    mockUseQuery.mockImplementation((ref: unknown) =>
      String(ref).includes('getSettings') ? { defaultView: 'posters' } : items,
    );
    const q = await view();
    const tile = q.getByLabelText(/The Middle$/);
    await act(async () => {
      fireEvent(tile, 'accessibilityAction', {
        nativeEvent: { actionName: 'moveUp' },
      });
      await Promise.resolve();
    });
    expect(mockReorderItem).toHaveBeenCalledWith({
      itemId: 'd',
      afterId: 'a',
      beforeId: undefined,
    });
  });

  it('persists drag-and-drop ordering from poster view', async () => {
    mockUseQuery.mockImplementation((ref: unknown) =>
      String(ref).includes('getSettings') ? { defaultView: 'posters' } : items,
    );
    await view();
    await act(async () => {
      mockDragEnds.get('a,d,e')?.({
        data: [items[3], items[0], items[4]],
        from: 0,
        to: 1,
      });
    });
    expect(mockReorderItem).toHaveBeenCalledWith({
      itemId: 'a',
      beforeId: 'd',
      afterId: 'e',
    });
  });
});

it('loads navigation, profile, and library in place without querying before auth is ready', async () => {
  mockUseMutation.mockClear();
  mockUseQuery.mockImplementation((ref: unknown, args: unknown) => {
    if (args === 'skip') return undefined;
    if (String(ref).includes('getSettings')) return { defaultView: 'list' };
    if (String(ref).includes('profiles.me')) return { username: 'markerfan' };
    return items;
  });
  const screen = (profileReady: boolean, libraryReady: boolean) => (
    <AccountLoadingContext.Provider value={{ profileReady, libraryReady }}>
      <ToastProvider>
        <Library />
      </ToastProvider>
    </AccountLoadingContext.Provider>
  );
  const q = await render(screen(false, false));
  expect(q.getByRole('tab', { name: 'Library' })).toBeTruthy();
  expect(q.getByLabelText('Loading profile')).toBeTruthy();
  expect(q.getByTestId('library-loading')).toBeTruthy();
  expect(q.queryByText('Avengers: Endgame')).toBeNull();
  expect(mockUseMutation).not.toHaveBeenCalled();
  expect(q.getByLabelText('Add title')).toBeDisabled();
  await fireEvent.changeText(q.getByTestId('library-search'), 'Avengers');
  await chooseFilter(q, 'Type', 'Movies');
  await q.rerender(screen(true, false));
  expect(q.queryByLabelText('Loading profile')).toBeNull();
  expect(q.getByTestId('library-loading')).toBeTruthy();
  expect(mockUseMutation).not.toHaveBeenCalled();
  await q.rerender(screen(true, true));
  expect(q.queryByTestId('library-loading')).toBeNull();
  expect(q.getByText('Avengers: Endgame')).toBeTruthy();
  expect(q.getByTestId('library-search').props.value).toBe('Avengers');
  expect(q.getByLabelText('Type, Movies')).toBeTruthy();
  expect(q.queryByText('Daredevil')).toBeNull();
  expect(mockUseMutation).toHaveBeenCalled();
  expect(q.getByLabelText('Add title')).not.toBeDisabled();
});
