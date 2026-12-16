import { defineHandler } from 'void';
import { db } from 'void/db';
import { formatAnswer } from '../../src/admin/answer-view';
import { Layout, ScrollTable } from '../../src/admin/layout';
import { type InvitationSummary, loadSummaries } from '../../src/admin/overview';
import type { NamedGuest } from '../../src/domain/answers';
import { type Field, type FieldKey, fields } from '../../src/domain/fields';
import { applicableGuestFields } from '../../src/domain/required';

// The page an agent copies from into the venue's site holds no free text addressed to the couple,
// so instructions slipped into a message never sit next to the data it transcribes (design 5.3).
const LEFT_OUT: FieldKey = 'message';
const columns = fields.filter((f) => f.key !== LEFT_OUT);
const kinds = { adult: '大人', child: '子ども' } as const;

/** A field's answer for this guest's row, or empty when it does not apply to them or has none. */
function cell({ answers }: InvitationSummary, guest: NamedGuest, field: Field): string {
  const value =
    field.scope === 'invitation'
      ? answers.invitation.get(field.key)
      : applicableGuestFields(guest, answers).includes(field)
        ? answers.guests.get(guest.id)?.get(field.key)
        : undefined;
  return value === undefined ? '' : formatAnswer(field, value);
}

/**
 * GET /admin/guests: one row per active guest of an active invitation, for copying into the venue's
 * site. Read-only: no form and nothing that writes. One batch of queries however many guests.
 */
export const GET = defineHandler(async (c) => {
  const active = (await loadSummaries(db, new Date())).filter((s) => s.invitation.archivedAt === null);
  return c.html(
    <Layout title="ゲスト一覧" email={c.get('adminEmail')}>
      <h1>ゲスト一覧</h1>
      <p>式場サイトへの転記用の、読み取り専用の表です。取り消した招待とゲスト、メッセージは載せません。</p>
      <ScrollTable>
        <table>
          <caption>ゲスト一覧</caption>
          <thead>
            <tr>
              <th scope="col">招待（宛名）</th>
              <th scope="col">名前</th>
              <th scope="col">区分</th>
              {columns.map((field) => (
                <th scope="col">{field.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {active.flatMap((summary) =>
              summary.guests.map((guest) => (
                <tr>
                  <td>{summary.invitation.addresseeJa}</td>
                  <td>{guest.nameJa}</td>
                  <td>{kinds[guest.kind]}</td>
                  {columns.map((field) => (
                    <td style="white-space: pre-line">{cell(summary, guest, field)}</td>
                  ))}
                </tr>
              )),
            )}
          </tbody>
        </table>
      </ScrollTable>
    </Layout>,
  );
});
