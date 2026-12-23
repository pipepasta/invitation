import { raw } from 'void/html';
import type { Child } from 'void/jsx';
import type { InvitationStatus } from '../domain/status';
import { SiteIcons } from '../guest/site-icons';
import { statusLabels } from './answer-view';

/**
 * The admin page frame. Pico CSS styles the plain elements and /admin.css adds the palette and a few
 * markers (data-page, data-status, .num). Pico sits under /assets/ so its versioned file is cached for a year.
 */
export function Layout({
  title,
  email,
  page,
  children,
}: {
  title: string;
  email: string;
  page?: string;
  children: Child;
}) {
  return (
    <>
      {raw('<!doctype html>')}
      <html lang="ja" data-theme="light">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>{`${title}｜管理画面`}</title>
          <SiteIcons />
          <link rel="stylesheet" href="/assets/pico-2.1.1.classless.min.css" />
          <link rel="stylesheet" href="/admin.css" />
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
          <main data-page={page}>{children}</main>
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
  return date.toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
}

/** A status as a labelled pill: the words stay, the color only adds to them. */
export function StatusBadge({ status }: { status: InvitationStatus | 'notifyFailed' }) {
  return (
    <span class="badge" data-status={status}>
      {status === 'notifyFailed' ? '通知の失敗あり' : statusLabels[status]}
    </span>
  );
}
