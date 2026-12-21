import { describe, expect, it } from 'vitest';
import { badgeColorOf } from '../badgeColor';

describe('badgeColorOf', () => {
  it('turns the stored alpha into the byte the browser takes', () => {
    expect(badgeColorOf('217,30,53,0.4')).toEqual([217, 30, 53, 102]);
    expect(badgeColorOf('0,0,0,1')).toEqual([0, 0, 0, 255]);
  });

  it('keeps the badge visible with an alpha of 0', () => {
    expect(badgeColorOf('0,0,0,0')).toEqual([0, 0, 0, 26]);
  });

  it('gives four numbers for a value missing its alpha or mangled', () => {
    expect(badgeColorOf('255,0,0')).toEqual([255, 0, 0, 255]);
    expect(badgeColorOf('#ff0000')).toEqual([0, 0, 0, 255]);
    expect(badgeColorOf('300,-4,x,7')).toEqual([255, 0, 0, 255]);
  });
});
