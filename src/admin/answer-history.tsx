import type { AnswerHistoryEntry } from '../store/answer-store';
import { fieldLabel, formatStoredAnswer } from './answer-view';
import { formatJst, ScrollTable } from './layout';

/** Every answer event of the invitation, newest first: when, who, whose field, and the value then. */
export function AnswerHistoryTable({
  entries,
  guests,
}: {
  entries: AnswerHistoryEntry[];
  /** Every guest of the invitation, archived ones too, to name whose answer an event was. */
  guests: readonly { id: string; nameJa: string }[];
}) {
  if (entries.length === 0) return <p>回答の変更履歴はまだありません。</p>;
  const whose = (guestId: string | null) =>
    guestId === null ? '招待' : (guests.find((g) => g.id === guestId)?.nameJa ?? guestId);
  return (
    <ScrollTable>
      <table>
        <caption>回答の変更履歴</caption>
        <thead>
          <tr>
            <th scope="col">日時</th>
            <th scope="col">入力した人</th>
            <th scope="col">対象</th>
            <th scope="col">項目</th>
            <th scope="col">値</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr>
              <td>{formatJst(entry.at)}</td>
              <td>{entry.actor === 'guest' ? 'ゲスト本人' : (entry.actorEmail ?? '管理者')}</td>
              <td>{whose(entry.guestId)}</td>
              <td>{fieldLabel(entry.fieldKey)}</td>
              <td style="white-space: pre-line">{formatStoredAnswer(entry.fieldKey, entry.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
}
