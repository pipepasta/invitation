import { defineRender } from 'void';
import { raw } from 'void/html';
import { showInvitation } from './guest/guest';

const GUEST_PAGE = /^\/i\/([A-Za-z0-9_-]+)$/;

// Every request that no route matches lands here: the guest page at /i/:token, and an empty page
// for everything else, which is a 404 unless it is "/". An unknown or archived token gets the same
// 404 page, so the response says nothing about why.
export default defineRender(async (c, assetTags) => {
  const token = GUEST_PAGE.exec(c.req.path)?.[1];
  if (token && (c.req.method === 'GET' || c.req.method === 'HEAD')) {
    const page = await showInvitation(c, assetTags, token);
    if (page) return page;
  }
  return c.html(
    <>
      {raw('<!doctype html>')}
      <html lang="ja">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>招待状</title>
        </head>
        <body>
          <main>
            <h1>招待状</h1>
            <p>お手元に届いたURLからご覧ください。</p>
          </main>
        </body>
      </html>
    </>,
    c.req.path === '/' ? 200 : 404,
  );
});
