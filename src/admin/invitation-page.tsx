import { raw } from 'void/html';
import type { Roster } from '../domain/roster';
import type { NotifyRecord } from '../notify/state';
import { HistoryTable } from './history';
import { Layout, ScrollTable } from './layout';
import { RepliesTable } from './replies';
import { type FormValues, RosterFormView } from './roster-form';
import type { HistoryEntry } from './roster-store';

// The only script in the admin: reveals the copy button and copies the URL. Without it the URL can
// still be selected in its read-only field.
const copyScript = `const b = document.getElementById('copy-url');
b.hidden = false;
b.addEventListener('click', async () => {
  await navigator.clipboard.writeText(document.getElementById('invitation-url').value);
  b.textContent = 'URLをコピーしました';
});`;

export function invitationUrl(requestUrl: string, token: string): string {
  return `${new URL(requestUrl).origin}/i/${token}`;
}

export function InvitationPage({
  email,
  roster,
  url,
  values,
  history,
  replies,
  now,
  notice,
  alert,
  errors,
}: {
  email: string;
  roster: Roster;
  url: string;
  values: FormValues;
  history: HistoryEntry[];
  replies: NotifyRecord[];
  now: Date;
  notice?: string;
  alert?: string;
  errors?: string[];
}) {
  const { invitation } = roster;
  const base = `/admin/invitations/${invitation.id}`;
  const archivedGuests = roster.guests.filter((g) => g.archivedAt !== null);
  const activeIds = new Set(roster.guests.filter((g) => g.archivedAt === null).map((g) => g.id));
  return (
    <Layout title={invitation.addresseeJa} email={email}>
      <h1>{invitation.addresseeJa}</h1>
      {notice && <p role="status">{notice}</p>}
      {alert && <p role="alert">{alert}</p>}
      {invitation.archivedAt && <p>この招待は取り消されています。URLは使えません。</p>}

      <section>
        <h2>招待のURL</h2>
        <label>
          招待のURL
          <input id="invitation-url" value={url} readonly />
        </label>
        <button type="button" id="copy-url" hidden>
          URLをコピー
        </button>
        <script>{raw(copyScript)}</script>
        {!invitation.archivedAt && (
          <p>
            {/* ?preview=1: the guest page neither records nor remembers this open. */}
            <a href={`/i/${invitation.token}?preview=1`} target="_blank" rel="noopener">
              ゲストの画面を開く
            </a>
          </p>
        )}
        <p>
          <a href={`${base}/regenerate`}>URLを作り直す</a>
        </p>
      </section>

      <section>
        <h2>宛名とゲスト</h2>
        <RosterFormView
          values={values}
          existingGuestIds={activeIds}
          invitationId={invitation.id}
          isNew={false}
          submitLabel="保存する"
          errors={errors}
        />
      </section>

      {archivedGuests.length > 0 && (
        <section>
          <h2>取り消したゲスト</h2>
          <ScrollTable>
            <table>
              <caption>取り消したゲスト</caption>
              <thead>
                <tr>
                  <th scope="col">名前</th>
                  <th scope="col">操作</th>
                </tr>
              </thead>
              <tbody>
                {archivedGuests.map((g) => (
                  <tr>
                    <td>{g.nameJa}</td>
                    <td>
                      <a href={`${base}/guests/${g.id}/restore`}>{`${g.nameJa}を元に戻す`}</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        </section>
      )}

      <section>
        <h2>招待の取り消し</h2>
        {invitation.archivedAt ? (
          <a href={`${base}/restore`}>この招待を元に戻す</a>
        ) : (
          <a href={`${base}/archive`}>この招待を取り消す</a>
        )}
      </section>

      <section>
        <h2>ゲストの返信と通知</h2>
        <RepliesTable replies={replies} now={now} />
      </section>

      <section>
        <h2>名簿の変更履歴</h2>
        <HistoryTable entries={history} />
      </section>
    </Layout>
  );
}
