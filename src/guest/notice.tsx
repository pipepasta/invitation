import type { CloudContext } from 'void';
import { raw } from 'void/html';
import { images } from './images';
import css from './notice.css?raw';
import { FONTS } from './page';
import { SiteIcons } from './site-icons';

// Anyone can open these, so they never name the couple, the date or the venue.
const NOTICES = {
  home: {
    status: 200,
    heading: 'The Garden',
    en: 'a garden kept for invited guests',
    ja: ['招待状をお届けした方のための庭です。', 'お手元に届いたURLからお越しください。'],
  },
  notFound: {
    status: 404,
    heading: 'Not Found',
    en: 'no door opens here',
    ja: ['お探しのページは見つかりませんでした。', 'お手元に届いたURLをお確かめください。'],
  },
} as const;

export type NoticeKind = keyof typeof NOTICES;

// Specks of light that drift over the open garden: where each starts, how far it strays, when and how slowly.
const MOTES = [
  [8, 62, -14, 0, 7.5],
  [22, 34, 10, 1.6, 9],
  [36, 70, -8, 3.1, 8],
  [47, 22, 12, 0.7, 10],
  [58, 56, -12, 2.4, 7],
  [69, 38, 8, 4.2, 9.5],
  [81, 66, -10, 1.1, 8.5],
  [94, 30, 14, 3.6, 10],
  [-18, 48, 10, 2.9, 9],
  [118, 52, -12, 0.3, 8],
] as const;

/**
 * The garden behind a closed triptych. At / the wings swing open on it; at any other URL they rattle
 * and stay shut. It loads no script; the garden and the fonts are the guest page's, so a guest's
 * browser has them.
 */
export function showNotice(c: CloudContext, kind: NoticeKind) {
  const { status, heading, en, ja } = NOTICES[kind];
  const art = [
    `--garden: url(${images.garden})`,
    `--closed: url(${images.triptychClosed})`,
    `--wing-l: url(${images.wingLeft})`,
    `--wing-r: url(${images.wingRight})`,
    `--frame: url(${images.frame})`,
  ].join('; ');
  return c.html(
    <>
      {raw('<!doctype html>')}
      <html lang="ja">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
          <meta name="theme-color" content="#1b1e1a" />
          <title>The Garden</title>
          <SiteIcons />
          <link rel="preload" as="image" href={images.triptychClosed} />
          <link rel="preload" as="image" href={images.frame} />
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
          <link href={FONTS} rel="stylesheet" />
          <style>{raw(css)}</style>
        </head>
        <body data-kind={kind} style={art}>
          <main>
            <div class="scene" aria-hidden="true">
              <div class="glow"></div>
              <div class="tri">
                <div class="center">
                  <div class="light"></div>
                </div>
                <div class="wing l">
                  <div class="face front"></div>
                  <div class="face back"></div>
                </div>
                <div class="wing r">
                  <div class="face front"></div>
                  <div class="face back"></div>
                </div>
                <div class="seam"></div>
              </div>
              {MOTES.map(([x, y, dx, delay, period]) => (
                <span
                  class="mote"
                  style={`--x: ${x}%; --y: ${y}%; --dx: ${dx}px; --delay: ${delay}s; --period: ${period}s`}
                ></span>
              ))}
            </div>
            <div class="words">
              <h1>{heading}</h1>
              <p class="en">{en}</p>
              <p class="jp">
                {ja[0]}
                <br />
                {ja[1]}
              </p>
            </div>
          </main>
        </body>
      </html>
    </>,
    status,
  );
}
