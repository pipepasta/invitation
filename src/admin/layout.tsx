import { raw } from 'void/html';
import type { Child } from 'void/jsx';

/** The admin page frame. Pico CSS styles the plain elements; there are no classes to keep in step. */
export function Layout({ title, email, children }: { title: string; email: string; children: Child }) {
  return (
    <>
      {raw('<!doctype html>')}
      <html lang="ja">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>{`${title}｜管理画面`}</title>
          <link rel="stylesheet" href="/pico-2.1.1.classless.min.css" />
        </head>
        <body>
          <header>
            <nav>
              <ul>
                <li>
                  <a href="/admin">招待一覧</a>
                </li>
                <li>
                  <a href="/admin/guests">ゲスト一覧</a>
                </li>
              </ul>
              <ul>
                <li>
                  ログイン中：<span id="admin-email">{email}</span>
                </li>
              </ul>
            </nav>
          </header>
          <main>{children}</main>
        </body>
      </html>
    </>
  );
}

/** A table that scrolls sideways inside its wrapper on a narrow screen, so the table keeps its layout. */
export function ScrollTable({ children }: { children: Child }) {
  return <div style="overflow-x: auto">{children}</div>;
}

export function formatJst(date: Date): string {
  return date.toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' });
}
