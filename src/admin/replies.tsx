import { type NotifyRecord, type NotifyState, notifyState } from '../notify/state';
import { formatJst, ScrollTable } from './layout';

function describe(state: NotifyState): string {
  switch (state.kind) {
    case 'sent':
      return `送信済み（${formatJst(state.at)}）`;
    case 'failed':
      return `失敗：${state.reason}`;
    case 'sending':
      return '記録なし（送信中）';
    case 'lost':
      return '記録なし（送信が途中で止まりました）';
  }
}

/** Each of the guest's replies, newest first, with whether its notification reached the admins. */
export function RepliesTable({ replies, now }: { replies: NotifyRecord[]; now: Date }) {
  if (replies.length === 0) return <p>ゲストからの返信はまだありません。</p>;
  return (
    <ScrollTable>
      <table>
        <caption>ゲストの返信と通知</caption>
        <thead>
          <tr>
            <th scope="col">返信の日時</th>
            <th scope="col">通知</th>
          </tr>
        </thead>
        <tbody>
          {replies.map((reply) => (
            <tr>
              <td>{formatJst(reply.createdAt)}</td>
              <td>{describe(notifyState(reply, now))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
}
