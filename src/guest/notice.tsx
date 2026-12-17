import type { CloudContext } from 'void';
import { raw } from 'void/html';
import { images } from './images';
import css from './notice.css?raw';
import { FONTS } from './page';

// Anyone can open these, so they never name the couple, the date or the venue.
const NOTICES = {
  home: {
    status: 200,
    heading: 'The Garden',
    en: 'its doors open from your invitation',
    ja: ['この庭の扉は、招待状からひらきます。', 'お手元に届いたURLからお越しください。'],
  },
  notFound: {
    status: 404,
    heading: 'Not Found',
    en: 'no door opens here',
    ja: ['お探しのページは見つかりませんでした。', 'お手元に届いたURLをお確かめください。'],
  },
} as const;

export type NoticeKind = keyof typeof NOTICES;

/**
 * The triptych closed: the grey globe of the outer wings over the garden that only an invitation
 * opens. It loads no script; its image and fonts are the guest page's, so a guest's browser has them.
 */
export function showNotice(c: CloudContext, kind: NoticeKind) {
  const { status, heading, en, ja } = NOTICES[kind];
  return c.html(
    <>
      {raw('<!doctype html>')}
      <html lang="ja">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
          <meta name="theme-color" content="#1b1e1a" />
          <title>The Garden</title>
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
          <link href={FONTS} rel="stylesheet" />
          <style>{raw(css)}</style>
        </head>
        <body style={`--garden: url(${images.garden})`}>
          <main>
            <div class="tri" aria-hidden="true">
              <div class="inside"></div>
              <div class="wing l">
                <div class="face">
                  <div class="orb"></div>
                </div>
              </div>
              <div class="wing r">
                <div class="face">
                  <div class="orb"></div>
                </div>
              </div>
              <div class="seam"></div>
            </div>
            <div>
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
