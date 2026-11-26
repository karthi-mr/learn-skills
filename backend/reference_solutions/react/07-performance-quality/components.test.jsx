import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { getVisibleRange, Tabs, VirtualList } from './components.jsx';

test('visible range includes overscan', () => {
  expect(getVisibleRange(100, 100, 10, 1000, 2)).toEqual({ start: 8, end: 22 });
});

test('tabs switch with the keyboard', async () => {
  const user = userEvent.setup();
  render(<Tabs label="Docs" tabs={[{ id: 'a', label: 'One', content: 'first' }, { id: 'b', label: 'Two', content: 'second' }]} />);
  await user.tab();
  await user.keyboard('{ArrowRight}');
  expect(screen.getByRole('tab', { name: 'Two' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('tabpanel')).toHaveTextContent('second');
});

test('virtual list renders a window of rows', () => {
  const items = Array.from({ length: 500 }, (_, i) => ({ id: i, label: `Item ${i}` }));
  render(<VirtualList items={items} itemHeight={10} height={50} overscan={1} renderItem={(it) => it.label} />);
  expect(screen.getAllByRole('listitem')).toHaveLength(6);
  const list = screen.getByRole('list');
  list.scrollTop = 1000;
  fireEvent.scroll(list);
  expect(screen.getByText('Item 100')).toBeInTheDocument();
});
