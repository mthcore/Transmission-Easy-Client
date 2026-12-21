import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, fireEvent, screen } from '@testing-library/react';
import SelectList from '../SelectList';

afterEach(cleanup);

const options = [
  { value: 'a', text: 'All', icon: <span className="image" data-image="ALL" /> },
  { value: 'b', text: 'Paused' },
  { value: 'c', text: 'tv' },
];

function draw(value = 'a') {
  const onChange = vi.fn();
  const outside = vi.fn();
  render(
    <div onKeyDown={outside}>
      <SelectList value={value} options={options} onChange={onChange} aria-label="Filter" />
    </div>
  );
  return { onChange, outside };
}

const control = () => screen.getByRole('combobox', { name: 'Filter' });
const list = () => screen.queryByRole('listbox');
const press = (key: string, more = {}) => fireEvent.keyDown(control(), { key, ...more });

/** The entry the keyboard is on, as a screen reader is told. */
const active = () =>
  document.getElementById(control().getAttribute('aria-activedescendant') ?? '')?.textContent;

describe('SelectList — with the mouse', () => {
  it('opens and closes on a click', () => {
    draw();
    expect(control()).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(control());
    expect(control()).toHaveAttribute('aria-expanded', 'true');
    expect(control()).toHaveAttribute('aria-controls', list()?.id);
    expect(control()).toHaveFocus();
    fireEvent.click(control());
    expect(list()).toBeNull();
  });

  it('says which entry is chosen, and draws its icon', () => {
    draw('b');
    fireEvent.click(control());
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Paused');
    expect(list()?.querySelectorAll('[data-image="ALL"]')).toHaveLength(1);
  });

  it('highlights the entry under the pointer', () => {
    draw();
    fireEvent.click(control());
    fireEvent.mouseMove(screen.getByRole('option', { name: 'tv' }));
    expect(active()).toBe('tv');
  });

  it('gives the entry that was clicked, then closes', () => {
    const { onChange } = draw();
    fireEvent.click(control());
    fireEvent.click(screen.getByRole('option', { name: 'tv' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith('c');
    expect(list()).toBeNull();
  });

  it('says nothing when the same entry is chosen again', () => {
    const { onChange } = draw();
    fireEvent.click(control());
    fireEvent.click(screen.getByRole('option', { name: 'All' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(list()).toBeNull();
  });

  it('closes when the focus goes elsewhere, not when the list is pressed', () => {
    draw();
    fireEvent.click(control());
    // false: the press was cancelled, so the focus stays on the control
    expect(fireEvent.mouseDown(screen.getByRole('listbox'))).toBe(false);
    expect(list()).not.toBeNull();
    fireEvent.blur(control());
    expect(list()).toBeNull();
  });

  it('closes when the window changes size', () => {
    draw();
    fireEvent.click(control());
    fireEvent(window, new Event('resize'));
    expect(list()).toBeNull();
  });
});

describe('SelectList — with the keyboard', () => {
  it.each(['ArrowDown', 'ArrowUp', 'Enter', ' '])('opens with "%s" on the chosen entry', (key) => {
    draw('b');
    press(key);
    expect(active()).toBe('Paused');
  });

  it('moves, and goes round at both ends', () => {
    draw();
    press('Enter');
    press('ArrowUp');
    expect(active()).toBe('tv');
    press('ArrowDown');
    expect(active()).toBe('All');
    press('ArrowDown');
    expect(active()).toBe('Paused');
    press('End');
    expect(active()).toBe('tv');
    press('Home');
    expect(active()).toBe('All');
  });

  it.each(['Enter', ' '])('chooses with "%s"', (key) => {
    const { onChange } = draw();
    press('ArrowDown');
    press('ArrowDown');
    press(key);
    expect(onChange).toHaveBeenCalledExactlyOnceWith('b');
    expect(list()).toBeNull();
  });

  it('forgets where the keyboard was when it is closed without a choice', () => {
    const { onChange } = draw();
    press('ArrowDown');
    press('End');
    press('Escape');
    expect(list()).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    press('ArrowDown');
    expect(active()).toBe('All');
  });

  it('keeps its own keys from the popup, Escape first: it would close it', () => {
    const { outside } = draw();
    press('ArrowDown');
    // false: the default action was cancelled
    expect(press('Escape')).toBe(false);
    expect(outside).not.toHaveBeenCalled();
  });

  it('works the same once a screen reader has moved the focus into the list', () => {
    const { onChange } = draw();
    fireEvent.click(control());
    const option = screen.getByRole('option', { name: 'All' });
    act(() => option.focus());
    expect(list()).not.toBeNull();

    fireEvent.keyDown(option, { key: 'End' });
    fireEvent.keyDown(option, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledExactlyOnceWith('c');
    expect(list()).toBeNull();
    expect(control()).toHaveFocus();
  });

  it('closes when the focus leaves the list for the page', () => {
    draw();
    fireEvent.click(control());
    const option = screen.getByRole('option', { name: 'All' });
    act(() => option.focus());
    act(() => option.blur());
    expect(list()).toBeNull();
  });

  it('leaves the other keys to the page', () => {
    const { outside } = draw();
    expect(press('Escape')).toBe(true);
    press('a', { ctrlKey: true });
    press('Enter', { ctrlKey: true });
    expect(list()).toBeNull();
    press('Enter');
    press('Tab');
    expect(outside).toHaveBeenCalledTimes(4);
  });
});
