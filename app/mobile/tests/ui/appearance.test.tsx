import { cleanup, fireEvent, render } from '@testing-library/react-native';

const mockSetSettings = jest.fn().mockResolvedValue(null);

jest.mock('convex/react', () => ({
  useQuery: (query: string) =>
    query === 'getSettings'
      ? {
          defaultView: 'list',
          gridColumns: 3,
          listTextSize: 'medium',
          listColumns: 1,
          listSpacing: 'standard',
          posterLabels: 'beside',
        }
      : query === 'listItems'
        ? []
        : undefined,
  useMutation: () => mockSetSettings,
}));
jest.mock('convex/server', () => ({ getFunctionName: (query: string) => query }));
jest.mock('@marker/shared/api', () => ({
  api: {
    settings: { getSettings: 'getSettings', setSettings: 'setSettings' },
    library: { items: { listItems: 'listItems' } },
  },
}));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
}));
jest.mock('expo-image', () => ({ Image: require('react-native').Image }));

import AppearanceSettings from '../../src/app/settings/appearance';
import { LibraryRow } from '../../src/features/library/components/LibraryItemCards';
import { ToastProvider } from '../../src/components/ui/Toast';

afterEach(async () => {
  await cleanup();
  mockSetSettings.mockClear();
});

it('saves the spacing between titles in the list view', async () => {
  const view = await render(
    <ToastProvider>
      <AppearanceSettings />
    </ToastProvider>,
  );
  const slider = view.getByRole('adjustable', { name: 'List spacing' });
  expect(slider.props.accessibilityValue).toEqual({ text: 'Standard' });
  await fireEvent(slider, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
  expect(mockSetSettings).toHaveBeenLastCalledWith({ listSpacing: 'compact' });
  await fireEvent(slider, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  await fireEvent(slider, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  expect(mockSetSettings).toHaveBeenLastCalledWith({ listSpacing: 'relaxed' });
});

it('sizes list rows by the chosen spacing', async () => {
  const item = {
    _id: 'item',
    title: 'Frieren',
    mediaType: 'tv' as const,
    status: 'watched' as const,
    rank: 1,
    tags: [],
  };
  const heights = [];
  for (const spacing of ['compact', 'standard', 'relaxed'] as const) {
    const view = await render(
      <LibraryRow
        item={item as never}
        rank={1}
        ranked
        disabled
        textSize="medium"
        spacing={spacing}
      />,
    );
    const style = [view.getByRole('button').props.style].flat(Infinity);
    heights.push(Math.max(...style.map((entry) => entry?.minHeight ?? 0)));
    await view.unmount();
  }
  expect(heights).toEqual([24, 44, 56]);
});
