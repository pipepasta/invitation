import { deadline } from 'virtual:invitation-content';
import { defineHandler } from 'void';
import { db } from 'void/db';
import { describeMissing, statusLabels } from '../../src/admin/answer-view';
import { formatJst, Layout, ScrollTable, StatusBadge } from '../../src/admin/layout';
import { type InvitationSummary, loadSummaries } from '../../src/admin/overview';
import { countAttendance, type Tally } from '../../src/domain/attendance';
import type { InvitationStatus } from '../../src/domain/status';

/** The status a ?status= names, or null for every invitation. */
function statusFilter(query: string | undefined): InvitationStatus | null {
  return query !== undefined && Object.hasOwn(statusLabels, query) ? (query as InvitationStatus) : null;
}

const filters: { status: InvitationStatus | null; label: string }[] = [
  { status: null, label: '全部' },
  ...(Object.entries(statusLabels) as [InvitationStatus, string][]).map(([status, label]) => ({ status, label })),
];

function AttendanceTable({ active }: { active: InvitationSummary[] }) {
  const { adult, child } = countAttendance(active);
  const total: Tally = {
    attending: adult.attending + child.attending,
    declining: adult.declining + child.declining,
    unanswered: adult.unanswered + child.unanswered,
  };
  const row = (label: string, t: Tally) => (
    <tr>
      <th scope="row">{label}</th>
      <td class="num">{t.attending}</td>
      <td class="num">{t.declining}</td>
      <td class="num">{t.unanswered}</td>
      <td class="num">{t.attending + t.declining + t.unanswered}</td>
    </tr>
  );
  const cards: [string, string, number][] = [
    ['attending', '出席', total.attending],
    ['declining', '欠席', total.declining],
    ['unanswered', '未回答', total.unanswered],
    ['all', '招待した人数', total.attending + total.declining + total.unanswered],
  ];
  return (
    <>
      <dl class="stats">
        {cards.map(([kind, label, n]) => (
          <div class="stat" data-kind={kind}>
            <dt>{label}</dt>
            <dd>
              {n}
              <small>人</small>
            </dd>
          </div>
        ))}
      </dl>
      <ScrollTable>
        <table>
          <caption>出欠の集計</caption>
          <thead>
            <tr>
              <th scope="col">区分</th>
              <th scope="col" class="num">
                出席
              </th>
              <th scope="col" class="num">
                欠席
              </th>
              <th scope="col" class="num">
                未回答
              </th>
              <th scope="col" class="num">
                計
              </th>
            </tr>
          </thead>
          <tbody>
            {row('大人', adult)}
            {row('子ども', child)}
            {row('合計', total)}
          </tbody>
        </table>
      </ScrollTable>
    </>
  );
}

export const GET = defineHandler(async (c) => {
  const summaries = await loadSummaries(db, new Date());
  const active = summaries.filter((s) => s.invitation.archivedAt === null);
  const archived = summaries.filter((s) => s.invitation.archivedAt !== null);
  const filter = statusFilter(c.req.query('status'));
  const shown = filter === null ? active : active.filter((s) => s.status === filter);
  const link = (s: InvitationSummary) => (
    <a href={`/admin/invitations/${s.invitation.id}`}>{s.invitation.addresseeJa}</a>
  );

  return c.html(
    <Layout title="招待一覧" email={c.get('adminEmail')}>
      <h1>招待一覧</h1>
      <p>
        返信期限：<span id="rsvp-deadline">{formatJst(deadline)}</span>
      </p>
      <p>
        <a href="/admin/invitations/new">新しい招待を作る</a>
      </p>
      <AttendanceTable active={active} />
      <p>取り消した招待とゲストは数えません。</p>

      <nav aria-label="状態で絞り込む">
        <ul>
          {filters.map((f) => (
            <li>
              <a
                href={f.status === null ? '/admin' : `/admin?status=${f.status}`}
                aria-current={f.status === filter ? 'page' : undefined}
              >
                {`${f.label}（${f.status === null ? active.length : active.filter((s) => s.status === f.status).length}）`}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <ScrollTable>
        <table>
          <caption>招待一覧</caption>
          <thead>
            <tr>
              <th scope="col">宛名</th>
              <th scope="col" class="num">
                人数
              </th>
              <th scope="col">状態</th>
              <th scope="col">開封日時</th>
              <th scope="col">最後の回答日時</th>
              <th scope="col">通知</th>
              <th scope="col">未記入の項目</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((s) => (
              <tr>
                <td>{link(s)}</td>
                <td class="num">{s.guests.length}</td>
                <td>
                  <StatusBadge status={s.status} />
                </td>
                <td>{s.invitation.openedAt ? formatJst(s.invitation.openedAt) : '—'}</td>
                <td>{s.lastAnswerAt ? formatJst(s.lastAnswerAt) : '—'}</td>
                <td>{s.notifyFailed && <StatusBadge status="notifyFailed" />}</td>
                <td>{s.status === 'partial' ? describeMissing(s.missing, s.guests).join('、') : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
      {shown.length === 0 && <p>{filter === null ? '招待はまだありません。' : '該当する招待はありません。'}</p>}

      <h2>取り消した招待</h2>
      {archived.length === 0 ? (
        <p>取り消した招待はありません。</p>
      ) : (
        <ScrollTable>
          <table>
            <caption>取り消した招待</caption>
            <thead>
              <tr>
                <th scope="col">宛名</th>
                <th scope="col">人数</th>
                <th scope="col">取り消した日時</th>
              </tr>
            </thead>
            <tbody>
              {archived.map((s) => (
                <tr>
                  <td>{link(s)}</td>
                  <td>{s.guests.length}</td>
                  <td>{s.invitation.archivedAt ? formatJst(s.invitation.archivedAt) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
      )}
    </Layout>,
  );
});
