import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import TableHeadColumnRenderer from '../TableHeadColumnRenderer';

const renderHeading = (column: string, lang: string) =>
  render(
    <table>
      <thead>
        <tr>
          <TableHeadColumnRenderer
            column={{
              column,
              display: true,
              order: 1,
              width: 50,
              lang,
              setWidth: () => {},
              toggleDisplay: () => {},
            }}
            isSorted={false}
            sortDirection={0}
            onMoveColumn={() => {}}
            onSort={() => {}}
            onSaveColumns={() => {}}
            type="tr"
            fixedColumns={['checkbox']}
          />
        </tr>
      </thead>
    </table>
  );

describe('TableHeadColumnRenderer', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows the short heading where one exists', () => {
    renderHeading('order', 'OV_COL_ORDER');
    expect(screen.getByText('OV_COL_ORDER_SHORT')).toBeInTheDocument();
  });

  it('never asks the browser for a short heading that does not exist', () => {
    // Firefox logs every unknown message, once per heading and per render
    const spy = vi.spyOn(chrome.i18n, 'getMessage');
    renderHeading('size', 'OV_COL_SIZE');
    expect(screen.getByText('OV_COL_SIZE')).toBeInTheDocument();
    expect(spy.mock.calls.map(([key]) => key)).not.toContain('OV_COL_SIZE_SHORT');
  });
});
