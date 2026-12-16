import { formatJst, ScrollTable } from './layout';
import type { HistoryEntry } from './roster-store';

const labels: Record<string, string> = {
  addresseeJa: '宛名（漢字）',
  addresseeEn: '宛名（英字）',
  memo: 'メモ',
  nameJa: '名前',
  kind: '区分',
  position: '並び順',
};
const kinds: Record<string, string> = { adult: '大人', child: '子ども' };
// Bookkeeping columns, and the guest's opening of the envelope, which is not a roster edit.
const unlisted = new Set(['id', 'invitationId', 'createdAt', 'updatedAt', 'openedAt']);

function show(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '（なし）';
  if (key === 'kind' && typeof value === 'string') return kinds[value] ?? value;
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function parseRow(json: string | null): Record<string, unknown> | null {
  if (json === null) return null;
  try {
    const row: unknown = JSON.parse(json);
    return typeof row === 'object' && row !== null ? (row as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * One line per changed value of a roster event. Values are read as stored, so a row written under
 * an older schema still shows, with any column this table does not name under its own key.
 */
export function describeChange(entry: Pick<HistoryEntry, 'before' | 'after'>): string[] {
  const after = parseRow(entry.after);
  if (!after) return [`読めない記録：${entry.after}`];
  const before = parseRow(entry.before);
  const keys = Object.keys(after).filter((k) => !unlisted.has(k));
  if (!before) {
    return ['作成', ...keys.filter((k) => labels[k]).map((k) => `${labels[k]}：${show(k, after[k])}`)];
  }
  const lines: string[] = [];
  for (const key of keys) {
    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
    if (key === 'archivedAt') lines.push(after[key] === null ? '元に戻す' : '取り消し');
    else if (key === 'token') lines.push('URLを作り直し');
    else lines.push(`${labels[key] ?? key}：${show(key, before[key])} → ${show(key, after[key])}`);
  }
  return lines;
}

function target(entry: HistoryEntry): string {
  if (entry.entity === 'invitation') return '招待';
  const name = parseRow(entry.after)?.nameJa;
  return typeof name === 'string' ? `ゲスト「${name}」` : 'ゲスト';
}

export function HistoryTable({ entries }: { entries: HistoryEntry[] }) {
  if (entries.length === 0) return <p>名簿の変更履歴はまだありません。</p>;
  return (
    <ScrollTable>
      <table>
        <caption>名簿の変更履歴</caption>
        <thead>
          <tr>
            <th scope="col">日時</th>
            <th scope="col">操作した人</th>
            <th scope="col">対象</th>
            <th scope="col">変更内容</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr>
              <td>{formatJst(entry.at)}</td>
              <td>{entry.actorEmail ?? (entry.actor === 'guest' ? 'ゲスト' : '管理者')}</td>
              <td>{target(entry)}</td>
              <td>
                {describeChange(entry).map((line) => (
                  <div>{line}</div>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
}
