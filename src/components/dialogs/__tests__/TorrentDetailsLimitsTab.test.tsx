import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import TorrentDetailsLimitsTab, { type TorrentLimits } from '../tabs/TorrentDetailsLimitsTab';

/**
 * A limit's value and whether it applies stay independent: the daemon stores
 * them separately, and collapsing them (a single "0 means unlimited" field)
 * would throw away the user's number every time they switched a limit off.
 *
 * The number field is the delicate part. A plain controlled one snaps an
 * emptied field back to 0, and 0 can mean "stop seeding immediately" — so it
 * tolerates being emptied while typing, and reconciles on blur rather than
 * sending what it cannot parse.
 */

afterEach(cleanup);

const VALUES: TorrentLimits = {
  honorsSessionLimits: true,
  downloadLimited: false,
  downloadLimit: 500,
  uploadLimited: true,
  uploadLimit: 120,
  peerLimit: 60,
  seedRatioMode: 1,
  seedRatioLimit: 2,
  seedIdleMode: 0,
  seedIdleLimit: 30,
};

function draw(values: Partial<TorrentLimits> = {}) {
  const onChange = vi.fn();
  const tab = (more: Partial<TorrentLimits> = {}) => (
    <TorrentDetailsLimitsTab values={{ ...VALUES, ...values, ...more }} onChange={onChange} />
  );
  const { rerender } = render(tab());
  return { onChange, update: (more: Partial<TorrentLimits>) => rerender(tab(more)) };
}

const [DOWNLOAD, UPLOAD, PEERS, RATIO, IDLE] = [0, 1, 2, 3, 4];
const numbers = () =>
  Array.from(document.querySelectorAll<HTMLInputElement>('input[type="number"]'));
const selects = () => Array.from(document.querySelectorAll<HTMLSelectElement>('select'));
const type = (index: number, value: string) =>
  fireEvent.change(numbers()[index], { target: { value } });

/** React wires onBlur to the focusout event, which bubbles; `blur` does not reach it */
const leave = (index: number) => fireEvent.focusOut(numbers()[index]);

describe('TorrentDetailsLimitsTab — what applies', () => {
  it('keeps every value in sight, even while its limit is off', () => {
    draw();

    expect(numbers().map((input) => input.value)).toEqual(['500', '120', '60', '2', '30']);
  });

  it('greys the value of a limit that does not apply', () => {
    draw();

    expect(numbers().map((input) => input.disabled)).toEqual([true, false, false, false, true]);
  });

  it('greys the value for "never stop" too', () => {
    draw({ seedRatioMode: 2, seedIdleMode: 2 });

    expect(numbers()[RATIO]).toBeDisabled();
    expect(numbers()[IDLE]).toBeDisabled();
  });

  it('reports a toggle without touching the value beside it', () => {
    const { onChange } = draw();
    fireEvent.click(screen.getByRole('checkbox', { name: 'DT_DOWNLOAD_LIMIT' }));
    expect(onChange).toHaveBeenCalledWith({ downloadLimited: true });

    fireEvent.click(screen.getByRole('checkbox', { name: 'honorsSessionLimits' }));
    expect(onChange).toHaveBeenLastCalledWith({ honorsSessionLimits: false });
  });

  it('reports a mode change as a number, not as the select’s string', () => {
    const { onChange } = draw();
    fireEvent.change(selects()[0], { target: { value: '2' } });
    expect(onChange).toHaveBeenCalledWith({ seedRatioMode: 2 });

    fireEvent.change(selects()[1], { target: { value: '1' } });
    expect(onChange).toHaveBeenLastCalledWith({ seedIdleMode: 1 });
  });
});

describe('TorrentDetailsLimitsTab — the value fields', () => {
  it('reports a typed limit as a number', () => {
    const { onChange } = draw();
    type(UPLOAD, '256');
    expect(onChange).toHaveBeenCalledWith({ uploadLimit: 256 });

    type(RATIO, '3.5');
    expect(onChange).toHaveBeenLastCalledWith({ seedRatioLimit: 3.5 });
  });

  it('reports nothing for an emptied field, and lets it sit empty', () => {
    // Number('') is 0: no bandwidth at all, or a torrent stopped at once
    const { onChange } = draw();
    type(RATIO, '');

    expect(onChange).not.toHaveBeenCalled();
    expect(numbers()[RATIO].value).toBe('');
  });

  it('clamps a negative value rather than sending it', () => {
    // The min attribute is validation-only: a typed -5 still reaches .value
    const { onChange } = draw({ downloadLimited: true });
    type(DOWNLOAD, '-5');

    expect(onChange).toHaveBeenCalledWith({ downloadLimit: 0 });
  });

  it('keeps the peer limit above zero', () => {
    // Zero peers would stall the torrent silently; the daemon's own floor is 1
    const { onChange } = draw();
    type(PEERS, '0');

    expect(onChange).toHaveBeenCalledWith({ peerLimit: 1 });
  });

  it('shows the clamped value on blur, not the one that was typed', () => {
    draw({ seedIdleMode: 1 });
    type(IDLE, '-5');
    leave(IDLE);

    expect(numbers()[IDLE].value).toBe('0');
  });

  it.each(['', '-'])('restores the stored value when the field is left as "%s"', (left) => {
    draw({ seedIdleMode: 1 });
    type(IDLE, left);
    leave(IDLE);

    expect(numbers()[IDLE].value).toBe('30');
  });

  it('follows the value when it changes from outside', () => {
    const { update } = draw();
    update({ seedIdleLimit: 45 });

    expect(numbers()[IDLE].value).toBe('45');
  });
});
