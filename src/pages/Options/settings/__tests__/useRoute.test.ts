import { describe, it, expect, afterEach } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import useRoute from '../useRoute';

afterEach(cleanup);

/** Changes the address, and waits for the browser to say so. */
async function goTo(hash: string) {
  await act(async () => {
    const told = new Promise((resolve) =>
      window.addEventListener('hashchange', resolve, { once: true })
    );
    window.location.hash = hash;
    await told;
  });
}

const route = () => renderHook(() => useRoute()).result;

describe('useRoute — the page the address asks for', () => {
  it('follows the address', async () => {
    window.location.hash = '#/speed';
    const result = route();
    expect(result.current.section.path).toBe('/speed');

    await goTo('#/network');
    expect(result.current.section.path).toBe('/network');
  });

  it('reads what follows the page', () => {
    window.location.hash = '#/#redirect';
    const { current } = route();
    expect(current.section.path).toBe('/');
    expect(current.anchor).toBe('#redirect');
  });

  it.each([
    ['', '/'],
    ['#/nowhere', '/'],
    ['#/server', '/downloads'],
  ])('shows for "%s" the page %s, and corrects the address', (hash, path) => {
    window.location.hash = hash;
    const { length } = window.history;
    expect(route().current.section.path).toBe(path);
    expect(window.location.hash).toBe('#' + path);
    // The way back would otherwise lead to the wrong address again
    expect(window.history).toHaveLength(length);
  });

  it('keeps what follows a page that was renamed', () => {
    window.location.hash = '#/server#redirect';
    expect(route().current.anchor).toBe('#redirect');
    expect(window.location.hash).toBe('#/downloads#redirect');
  });
});
