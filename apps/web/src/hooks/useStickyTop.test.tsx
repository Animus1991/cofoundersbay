import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useStickyTop } from './useStickyTop';

function Sticky({ height }: { height: number }) {
  const ref = useStickyTop<HTMLDivElement>();
  return <div ref={ref} data-testid="sticky" data-height={height} />;
}

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get() {
      return Number((this as HTMLElement).dataset.height ?? 0);
    },
  });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 900 });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLElement.prototype, 'offsetHeight');
});

describe('useStickyTop', () => {
  it('keeps the header offset when the column fits', () => {
    const { getByTestId } = render(<Sticky height={400} />);
    expect(getByTestId('sticky').style.getPropertyValue('--sticky-top')).toBe('80px');
  });

  it('holds the bottom of a column taller than the window', () => {
    const { getByTestId } = render(<Sticky height={1200} />);
    expect(getByTestId('sticky').style.getPropertyValue('--sticky-top')).toBe('-324px');
  });

  it('recomputes the offset when the window resizes', () => {
    const { getByTestId } = render(<Sticky height={1200} />);
    Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 1000 });
    act(() => window.dispatchEvent(new Event('resize')));
    expect(getByTestId('sticky').style.getPropertyValue('--sticky-top')).toBe('-224px');
  });
});
