import { describe, it, expect } from 'vitest';
import findDownloadControl from '../findDownloadControl';

const find = (html: string): string | undefined => {
  document.body.innerHTML = html;
  return findDownloadControl(document.querySelector('#x') as Element)?.id;
};

describe('findDownloadControl', () => {
  it.each([
    'Download',
    'Télécharger le torrent',
    '⬇ Herunterladen',
    'СКАЧАТЬ',
    'İndir',
    '下载',
    'DL',
  ])('knows a button that says %s', (label) => {
    expect(find(`<p id="x">t</p><button id="ok">${label}</button>`)).toBe('ok');
  });

  it.each([
    'Downloads: 12',
    'Download NFO',
    'Télécharger les sous-titres',
    'Télécharger le MediaInfo',
    'Marge de téléchargement',
  ])('is not taken in by %s', (label) => {
    expect(find(`<p id="x">t</p><button id="no">${label}</button>`)).toBeUndefined();
  });

  it('reads the name of a picture', () => {
    expect(find('<p id="x">t</p><a id="ok" href="/g"><img alt="Download"></a>')).toBe('ok');
  });

  it('gives up when several buttons are as close, whatever they say', () => {
    const buttons = '<button>Download</button><button>Download torrent</button>';
    expect(find(`<p id="x">t</p>${buttons}`)).toBeUndefined();
  });

  it('does not take the button of another row for a text chosen in a list', () => {
    const row = (id: number, more: string) => `<div><a href="/t/${id}">t${id}</a>${more}</div>`;
    const button = '<button id="other">Download</button>';
    expect(find(row(1, '<i id="x">3 GB</i>') + row(2, button))).toBeUndefined();
    expect(find(row(1, '') + row(2, `<i id="x">3 GB</i>${button}`))).toBe('other');
  });

  it('skips a button that cannot be used', () => {
    expect(find('<p id="x">t</p><button disabled>Download</button>')).toBeUndefined();
  });

  it('takes the button rather than the link around it', () => {
    expect(find('<p id="x">t</p><a href="/g">Download<button id="ok">Download</button></a>')).toBe(
      'ok'
    );
  });

  it('stops at the row, whatever the addresses look like', () => {
    const row = (id: number, inside: string) =>
      `<div><a ${inside} href="/details.php?id=${id}">t${id}</a></div>`;
    expect(
      find(row(1, 'id="x"') + row(2, '') + '<button id="no">Download</button>')
    ).toBeUndefined();
  });
});
