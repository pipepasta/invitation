import { deadline } from 'virtual:invitation-content';
import { defineHandler } from 'void';
import { db } from 'void/db';
import { formatJst, Layout, ScrollTable } from '../../src/admin/layout';
import { loadOverview } from '../../src/admin/roster-store';
import { answersFromRows, type GuestId } from '../../src/domain/answers';
import { missingRequired } from '../../src/domain/required';
import { type InvitationStatus, invitationStatus } from '../../src/domain/status';
import { notifyFailed, notifyState } from '../../src/notify/state';

const statusLabels: Record<InvitationStatus, string> = {
  unopened: '未開封',
  openedNoReply: '開封済み・未回答',
  partial: '未記入あり',
  complete: '回答済み',
};

export const GET = defineHandler(async (c) => {
  const overview = await loadOverview(db);
  const now = new Date();
  const rows = overview.invitations.map((invitation) => {
    const guests = overview.guests
      .filter((g) => g.invitationId === invitation.id)
      .map((g) => ({ id: g.id as GuestId, kind: g.kind }));
    const answers = answersFromRows(
      guests,
      overview.answers.filter((a) => a.invitationId === invitation.id),
    );
    const status = invitationStatus({
      openedAt: invitation.openedAt,
      answers,
      missing: missingRequired(guests, answers),
    });
    const failed = overview.replies.some((r) => r.invitationId === invitation.id && notifyFailed(notifyState(r, now)));
    return { invitation, guestCount: guests.length, status, failed };
  });
  const active = rows.filter((r) => r.invitation.archivedAt === null);
  const archived = rows.filter((r) => r.invitation.archivedAt !== null);
  const link = (r: (typeof rows)[number]) => (
    <a href={`/admin/invitations/${r.invitation.id}`}>{r.invitation.addresseeJa}</a>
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
      <ScrollTable>
        <table>
          <caption>招待一覧</caption>
          <thead>
            <tr>
              <th scope="col">宛名</th>
              <th scope="col">人数</th>
              <th scope="col">状態</th>
              <th scope="col">開封日時</th>
              <th scope="col">通知</th>
            </tr>
          </thead>
          <tbody>
            {active.map((r) => (
              <tr>
                <td>{link(r)}</td>
                <td>{r.guestCount}</td>
                <td>{statusLabels[r.status]}</td>
                <td>{r.invitation.openedAt ? formatJst(r.invitation.openedAt) : '—'}</td>
                <td>{r.failed ? '通知の失敗あり' : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
      {active.length === 0 && <p>招待はまだありません。</p>}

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
              {archived.map((r) => (
                <tr>
                  <td>{link(r)}</td>
                  <td>{r.guestCount}</td>
                  <td>{r.invitation.archivedAt ? formatJst(r.invitation.archivedAt) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
      )}
    </Layout>,
  );
});
