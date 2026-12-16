import type { CloudContext } from 'void';
import { db } from 'void/db';
import { raw } from 'void/html';
import type { GuestId, NamedGuest } from '../domain/answers';
import { replyFieldsFrom } from '../domain/reply-form';
import { missingRequired } from '../domain/required';
import type { Roster } from '../domain/roster';
import { invitationStatus } from '../domain/status';
import type { NotifyRecord } from '../notify/state';
import { type AnswerHistoryEntry, type GuestInvitation, loadAnswerHistory, loadById } from '../store/answer-store';
import { AnswerHistoryTable } from './answer-history';
import { describeMissing } from './answer-view';
import { HistoryTable } from './history';
import { newId } from './ids';
import { Layout, ScrollTable, StatusBadge } from './layout';
import { ProxyForm, type ProxyValues } from './proxy-form';
import { RepliesTable } from './replies';
import { type FormValues, RosterFormView, valuesFromRoster } from './roster-form';
import { type HistoryEntry, loadGuestReplies, loadHistory, type loadRoster } from './roster-store';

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

type LoadedRoster = NonNullable<Awaited<ReturnType<typeof loadRoster>>>;

type PageProps = {
  /** The roster form as sent, to draw again with its errors; the roster now when absent. */
  values?: FormValues;
  /** The proxy form as sent, to draw again with its errors; the answers now when absent. */
  proxy?: ProxyValues;
  notice?: string;
  alert?: string;
  errors?: string[];
};

/** Reads the rest of the invitation page (answers, histories, replies) and draws it. */
export async function invitationPage(
  c: CloudContext,
  { roster, baseEventId }: LoadedRoster,
  props: PageProps = {},
  status: 200 | 400 | 409 = 200,
) {
  const id = roster.invitation.id;
  const [history, replies, current, answerHistory] = await Promise.all([
    loadHistory(db, id),
    loadGuestReplies(db, id),
    loadById(db, id),
    loadAnswerHistory(db, id),
  ]);
  if (!current) return c.notFound();
  return c.html(
    <InvitationPage
      email={c.get('adminEmail')}
      roster={roster}
      url={invitationUrl(c.req.url, roster.invitation.token)}
      values={props.values ?? valuesFromRoster(roster, baseEventId)}
      current={current}
      proxy={props.proxy ?? proxyValues(current)}
      history={history}
      answerHistory={answerHistory}
      replies={replies}
      now={new Date()}
      notice={props.notice}
      alert={props.alert}
      errors={props.errors}
    />,
    status,
  );
}

export const proxyGuests = ({ guests }: GuestInvitation): NamedGuest[] =>
  guests.map((g) => ({ id: g.id as GuestId, kind: g.kind, nameJa: g.nameJa }));

/** The proxy form for the answers as they are now. */
function proxyValues(current: GuestInvitation): ProxyValues {
  return {
    stamp: { changeSetId: newId(), baseEventId: current.baseEventId },
    values: replyFieldsFrom(proxyGuests(current), current.answers),
    errors: [],
  };
}

/** Where the invitation's answers stand, and which guest still lacks which required answer. */
function AnswerStatus({ current, openedAt }: { current: GuestInvitation; openedAt: Date | null }) {
  const guests = proxyGuests(current);
  const missing = missingRequired(guests, current.answers);
  const status = invitationStatus({ openedAt, answers: current.answers, missing });
  return (
    <>
      <p>
        状態：
        <span id="answer-status">
          <StatusBadge status={status} />
        </span>
      </p>
      {status === 'partial' && <p>未記入：{describeMissing(missing, guests).join('、')}</p>}
    </>
  );
}

export function InvitationPage({
  email,
  roster,
  url,
  values,
  current,
  proxy,
  history,
  answerHistory,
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
  /** The invitation's active guests and current answers, as the proxy form saves against them. */
  current: GuestInvitation;
  proxy: ProxyValues;
  history: HistoryEntry[];
  answerHistory: AnswerHistoryEntry[];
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
    <Layout title={invitation.addresseeJa} email={email} page="invitation">
      <h1>{invitation.addresseeJa}</h1>
      <nav id="jump" aria-label="このページの中">
        <ul>
          <li>
            <a href="#answers">回答</a>
          </li>
          <li>
            <a href="#roster">宛名とゲスト</a>
          </li>
          <li>
            <a href="#notify">返信と通知</a>
          </li>
          <li>
            <a href="#answer-history">変更履歴</a>
          </li>
        </ul>
      </nav>
      {notice && <p role="status">{notice}</p>}
      {alert && <p role="alert">{alert}</p>}
      {invitation.archivedAt && <p>この招待は取り消されています。URLは使えません。</p>}

      <section id="url">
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

      <section id="roster">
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

      <section id="answers">
        <h2>回答</h2>
        <AnswerStatus current={current} openedAt={invitation.openedAt} />
        <h3>回答の代理入力</h3>
        <p>
          電話などで受けた返事を入れます。わかった分だけ保存できます。返信期限に関係なく保存でき、通知メールは送りません。
        </p>
        <ProxyForm invitationId={invitation.id} guests={proxyGuests(current)} proxy={proxy} />
      </section>

      {archivedGuests.length > 0 && (
        <section id="archived-guests">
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

      <section id="archive">
        <h2>招待の取り消し</h2>
        {invitation.archivedAt ? (
          <a href={`${base}/restore`}>この招待を元に戻す</a>
        ) : (
          <a href={`${base}/archive`}>この招待を取り消す</a>
        )}
      </section>

      <section id="notify">
        <h2>ゲストの返信と通知</h2>
        <RepliesTable replies={replies} now={now} />
      </section>

      <section id="answer-history">
        <h2>回答の変更履歴</h2>
        <AnswerHistoryTable entries={answerHistory} guests={roster.guests} />
      </section>

      <section id="roster-history">
        <h2>名簿の変更履歴</h2>
        <HistoryTable entries={history} />
      </section>
    </Layout>
  );
}
