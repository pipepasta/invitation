import { describe, expect, it } from 'vitest';
import { notificationMessage } from './message';

const notice = {
  addresseeJa: '試験 太郎 様／花子 様',
  attending: 2,
  declining: 1,
  adminUrl: 'https://invite.example.com/admin/invitations/01ABC',
};

describe('notificationMessage', () => {
  it('names a first reply, the addressee and the counts in the subject', () => {
    expect(notificationMessage({ ...notice, isChange: false }).subject).toBe(
      '【返信】試験 太郎 様／花子 様（出席2・欠席1）',
    );
  });

  it('marks a changed reply as a change', () => {
    const { subject, text } = notificationMessage({ ...notice, isChange: true });

    expect(subject).toBe('【変更】試験 太郎 様／花子 様（出席2・欠席1）');
    expect(text).toContain('返信の変更');
  });

  it('gives the counts and the admin link in the body', () => {
    const { text } = notificationMessage({ ...notice, isChange: false });

    expect(text).toContain('試験 太郎 様／花子 様');
    expect(text).toContain('出席2・欠席1');
    expect(text).toContain('https://invite.example.com/admin/invitations/01ABC');
  });
});
