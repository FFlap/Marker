import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ExpandableOverview } from '../../src/components/ExpandableOverview';

const text = 'A spy, an assassin and a telepath come together to pose as a family.';
const lines = (count: number) => ({
  nativeEvent: { lines: Array.from({ length: count }, () => ({ text: 'line' })) },
});

it('expands from a tap anywhere on a clamped description and collapses again', async () => {
  const view = await render(<ExpandableOverview text={text} style={{}} testID="overview" />);
  await fireEvent(
    view.getByTestId('overview-measure', { includeHiddenElements: true }),
    'textLayout',
    lines(5),
  );
  expect(view.getByTestId('overview').props.numberOfLines).toBe(4);
  expect(view.getByText('Read more')).toBeTruthy();

  // The text itself is part of the target, not only the small label under it.
  await fireEvent.press(view.getByTestId('overview'));
  expect(view.getByTestId('overview').props.numberOfLines).toBeUndefined();
  expect(view.getByText('Read less')).toBeTruthy();

  await fireEvent.press(view.getByText('Read less'));
  expect(view.getByTestId('overview').props.numberOfLines).toBe(4);
});

it('is plain text when the description fits', async () => {
  const view = await render(<ExpandableOverview text={text} style={{}} testID="overview" />);
  await fireEvent(
    view.getByTestId('overview-measure', { includeHiddenElements: true }),
    'textLayout',
    lines(2),
  );
  expect(view.queryByText('Read more')).toBeNull();
  expect(view.queryByRole('button')).toBeNull();
});
