import { defineHandler } from 'void';
import { deadline } from 'virtual:invitation-content';

export const GET = defineHandler((c) =>
  c.html(
    <html lang="ja">
      <head>
        <meta charset="utf-8" />
        <title>管理画面</title>
      </head>
      <body>
        <main>
          <h1>管理画面</h1>
          <p>
            ログイン中：<span id="admin-email">{c.get('adminEmail')}</span>
          </p>
          <p>
            返信期限：<span id="rsvp-deadline">{deadline.toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}</span>
          </p>
        </main>
      </body>
    </html>,
  ),
);
