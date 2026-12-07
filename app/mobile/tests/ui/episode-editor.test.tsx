import React from 'react';
import { act, cleanup, render } from '@testing-library/react-native';
import type { Id } from '@marker/shared/dataModel';

const mockSetEpisodeState = jest.fn();

jest.mock('convex/react', () => ({
  useMutation: () => mockSetEpisodeState,
}));
jest.mock('@marker/shared/api', () => ({
  api: { library: { episodes: { setEpisodeState: 'setEpisodeState' } } },
}));

import {
  useEpisodeEditor,
  type EpisodeEditor,
  type SavedEpisode,
} from '../../src/features/title/hooks/useEpisodeEditor';
import { ToastProvider } from '../../src/components/ui/Toast';

let editor: EpisodeEditor;
let saved: SavedEpisode | undefined;

function Harness({ itemId }: { itemId: Id<'items'> }) {
  editor = useEpisodeEditor(itemId);
  return null;
}

// Each item gets its own editor, as a new show page would.
const screen = (itemId = 'item') => (
  <React.StrictMode>
    <ToastProvider>
      <Harness key={itemId} itemId={itemId as Id<'items'>} />
    </ToastProvider>
  </React.StrictMode>
);

describe('episode editor', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(async () => {
    await cleanup();
    jest.useRealTimers();
    mockSetEpisodeState.mockReset();
  });

  const setup = async () => {
    saved = { watched: true, rating: 2, tags: [] };
    const requests: { reject: (error: Error) => void; resolve: () => void }[] = [];
    mockSetEpisodeState.mockImplementation(
      () => new Promise<void>((resolve, reject) => requests.push({ resolve, reject })),
    );
    const view = await render(screen());
    const draft = (season = 1, episode = 1) => editor.draftFor(season, episode, saved);
    const patch = async (field: 'rating' | 'tags', value: number | undefined | string[]) => {
      await act(async () => editor.patch(1, 1, field, value));
    };
    const publish = async (rating: number | undefined, tags: string[] = []) => {
      saved = { watched: true, rating, tags };
      await view.rerender(screen());
    };
    const fail = async (index: number) => {
      await act(async () => requests[index].reject(new Error('offline')));
    };
    return { view, draft, patch, publish, requests, fail };
  };

  it('releases a successful no-op write before later remote changes', async () => {
    const { draft, patch, publish, requests } = await setup();
    await patch('rating', 2);
    await act(async () => requests[0].resolve());
    await publish(5);
    expect(draft().rating).toBe(5);
  });

  it('releases a successful tag write after the backend normalizes it', async () => {
    const { draft, patch, publish, requests } = await setup();
    await patch('tags', [' favorite ', 'favorite']);
    await publish(2, ['favorite']);
    await act(async () => requests[0].resolve());
    expect(draft().tags).toEqual(['favorite']);
    await publish(2, ['remote']);
    expect(draft().tags).toEqual(['remote']);
  });

  it('keeps a reverse edit pending when an unrelated snapshot matches its value', async () => {
    const { draft, patch, publish, requests } = await setup();
    await patch('rating', 3);
    await patch('rating', 2);
    await publish(2, ['remote']);
    await publish(3, ['remote']);
    await act(async () => requests[0].resolve());
    expect(draft().rating).toBe(2);
    await publish(2, ['remote']);
    await act(async () => requests[1].resolve());
    await publish(5);
    expect(draft().rating).toBe(5);
  });

  it('ignores an old failure after acknowledgment and a new edit', async () => {
    const { draft, patch, publish, fail } = await setup();
    await patch('rating', 3);
    await publish(3);
    await patch('rating', 4);
    await fail(0);
    expect(draft().rating).toBe(4);
    await fail(1);
    expect(draft().rating).toBe(3);
    await publish(5);
    expect(draft().rating).toBe(5);
  });

  it('preserves rapid edits and clears while earlier mutations fail out of order', async () => {
    const { draft, publish, fail, requests } = await setup();
    await act(async () => {
      editor.patch(1, 1, 'rating', 3);
      editor.patch(1, 1, 'rating', 4);
      editor.patch(1, 1, 'rating', undefined);
    });
    expect(mockSetEpisodeState).toHaveBeenLastCalledWith({
      itemId: 'item',
      season: 1,
      episode: 1,
      clearRating: true,
    });
    await fail(1);
    await fail(0);
    expect(draft().rating).toBeUndefined();
    await publish(undefined);
    await act(async () => requests[2].resolve());
    await publish(5);
    expect(draft().rating).toBe(5);
  });

  it('keeps the latest draft through older server updates and mutation completion', async () => {
    const { draft, patch, publish, requests } = await setup();
    await patch('rating', 3);
    await patch('rating', 4);
    await act(async () => requests[0].resolve());
    await publish(3);
    expect(draft().rating).toBe(4);
    await publish(4);
    await act(async () => requests[1].resolve());
    expect(draft().rating).toBe(4);
    await publish(1);
    expect(draft().rating).toBe(1);
  });

  it('releases acknowledged fields independently while another field is pending', async () => {
    const { draft, patch, publish, fail, requests } = await setup();
    await patch('rating', 4);
    await patch('tags', ['favorite']);
    await publish(4);
    await act(async () => requests[0].resolve());
    await publish(3, ['external']);
    expect(draft()).toEqual({ rating: 3, tags: ['favorite'], timesWatched: 1 });
    await fail(1);
    expect(draft()).toEqual({ rating: 3, tags: ['external'], timesWatched: 1 });
    await patch('tags', ['new']);
    await publish(3, ['new']);
    await act(async () => requests[2].resolve());
    await publish(1, ['remote']);
    expect(draft()).toEqual({ rating: 1, tags: ['remote'], timesWatched: 1 });
  });

  it('keeps an edit to one episode off every other, in any season', async () => {
    const { draft, patch, publish, requests } = await setup();
    await patch('rating', 4);
    expect(editor.draftFor(2, 1, { watched: true, rating: 1, tags: [] }).rating).toBe(1);
    expect(draft().rating).toBe(4);
    await publish(4);
    await act(async () => requests[0].resolve());
    await publish(5);
    expect(draft().rating).toBe(5);
  });

  it('does not apply old completions to the next item’s editor', async () => {
    const { view, draft, patch, fail } = await setup();
    // Accepted writes report failures after their view's observers are disposed.
    const report = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await patch('rating', 4);
    await view.rerender(screen('item-b'));
    await patch('rating', 5);
    await fail(0);
    expect(draft().rating).toBe(5);
    await view.unmount();
    await fail(1);
    expect(report).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenCalledWith('Unexpected client operation failure');
    report.mockRestore();
  });

  it('marks an episode watched once at a time and reports back only when it saves', async () => {
    const { requests } = await setup();
    const onSaved = jest.fn();
    const episode = { season: 1, episode: 2, name: 'Second', overview: 'x'.repeat(401) };
    await act(async () => void editor.toggle(episode, undefined, 'Season 1', onSaved));
    expect(mockSetEpisodeState).toHaveBeenLastCalledWith(
      expect.objectContaining({
        itemId: 'item',
        season: 1,
        episode: 2,
        watched: true,
        seasonName: 'Season 1',
        name: 'Second',
        overview: `${'x'.repeat(399)}…`,
      }),
    );
    expect(editor.isPending(1, 2)).toBe(true);
    // A second tap while it saves does nothing.
    await act(async () => void editor.toggle(episode, undefined, 'Season 1', onSaved));
    expect(mockSetEpisodeState).toHaveBeenCalledTimes(1);
    await act(async () => requests[0].resolve());
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(editor.isPending(1, 2)).toBe(false);

    await act(async () => void editor.toggle(episode, undefined, 'Season 1', onSaved));
    await act(async () => requests[1].reject(new Error('offline')));
    expect(onSaved).toHaveBeenCalledTimes(1);
  });
});
