import { defineRender } from 'void';
import { raw } from 'void/html';

// Every GET that no route matches lands here, so anything but "/" is a 404.
export default defineRender((c, assetTags) =>
  c.html(
    <>
      {raw('<!doctype html>')}
      <html lang="ja">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>招待状</title>
          {raw(assetTags.css + assetTags.preloads)}
        </head>
        <body>
          <main>
            <h1>招待状</h1>
            <p>お手元に届いたURLからご覧ください。</p>
          </main>
          {raw(assetTags.body)}
        </body>
      </html>
    </>,
    c.req.path === '/' ? 200 : 404,
  ),
);
