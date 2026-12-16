/**
 * Everything a notification may say about a reply. It carries no answer values, so the mail cannot
 * leak an address, an allergy, a meal or a message.
 */
export type ReplyNotice = {
  addresseeJa: string;
  /** The guest had replied before, so this reply changes their answers. */
  isChange: boolean;
  attending: number;
  declining: number;
  /** The absolute URL of the invitation in the admin screens. */
  adminUrl: string;
};

export function notificationMessage({ addresseeJa, isChange, attending, declining, adminUrl }: ReplyNotice) {
  const kind = isChange ? '変更' : '返信';
  const counts = `出席${attending}・欠席${declining}`;
  return {
    subject: `【${kind}】${addresseeJa}（${counts}）`,
    text: [
      `${addresseeJa}から${isChange ? '返信の変更' : '返信'}が届きました。`,
      '',
      `出欠：${counts}`,
      '',
      `内容は管理画面で確かめてください。`,
      adminUrl,
      '',
    ].join('\n'),
  };
}
