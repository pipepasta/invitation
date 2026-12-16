import { describe, expect, it } from 'vitest';
import { type GuestDraft, type GuestRow, type InvitationRow, planRosterChange, type Roster } from './roster';

const earlier = new Date('2026-12-01T00:00:00Z');
const now = new Date('2026-12-16T03:00:00Z');

const invitation: InvitationRow = {
  id: 'inv',
  token: 'old-token',
  addresseeJa: '試験 太郎 様',
  addresseeEn: 'Taro Shiken',
  memo: null,
  openedAt: null,
  archivedAt: null,
  createdAt: earlier,
  updatedAt: earlier,
};
const taro: GuestRow = {
  id: 'g1',
  invitationId: 'inv',
  position: 1,
  nameJa: '試験 太郎',
  kind: 'adult',
  archivedAt: null,
  createdAt: earlier,
  updatedAt: earlier,
};
const current: Roster = { invitation, guests: [taro] };
const fields = { addresseeJa: '試験 太郎 様', addresseeEn: 'Taro Shiken', memo: null };
const taroDraft: GuestDraft = { id: 'g1', nameJa: '試験 太郎', kind: 'adult', position: 1 };

describe('planRosterChange', () => {
  it('creates the invitation, then each guest, all without a before', () => {
    const changes = planRosterChange(
      null,
      {
        type: 'create',
        invitationId: 'new',
        token: 'tok',
        fields,
        guests: [
          { id: 'a', nameJa: '試験 太郎', kind: 'adult', position: 1 },
          { id: 'b', nameJa: '試験 花子', kind: 'child', position: 2 },
        ],
      },
      now,
    );

    expect(changes).toEqual([
      {
        entity: 'invitation',
        entityId: 'new',
        before: null,
        after: { ...invitation, id: 'new', token: 'tok', createdAt: now, updatedAt: now },
      },
      {
        entity: 'guest',
        entityId: 'a',
        before: null,
        after: { ...taro, id: 'a', invitationId: 'new', createdAt: now, updatedAt: now },
      },
      {
        entity: 'guest',
        entityId: 'b',
        before: null,
        after: {
          ...taro,
          id: 'b',
          invitationId: 'new',
          nameJa: '試験 花子',
          kind: 'child',
          position: 2,
          createdAt: now,
          updatedAt: now,
        },
      },
    ]);
  });

  it('plans nothing when an edit changes no value', () => {
    expect(planRosterChange(current, { type: 'edit', fields, guests: [taroDraft] }, now)).toEqual([]);
  });

  it('plans one change with the whole row before and after when one field changes', () => {
    const changes = planRosterChange(
      current,
      { type: 'edit', fields: { ...fields, memo: '電話で確認' }, guests: [taroDraft] },
      now,
    );

    expect(changes).toEqual([
      {
        entity: 'invitation',
        entityId: 'inv',
        before: invitation,
        after: { ...invitation, memo: '電話で確認', updatedAt: now },
      },
    ]);
  });

  it('changes a guest and adds a new row in the same edit', () => {
    const hanako: GuestDraft = { id: 'g2', nameJa: '試験 花子', kind: 'child', position: 2 };
    const changes = planRosterChange(
      current,
      { type: 'edit', fields, guests: [{ ...taroDraft, kind: 'child' }, hanako] },
      now,
    );

    expect(changes).toEqual([
      { entity: 'guest', entityId: 'g1', before: taro, after: { ...taro, kind: 'child', updatedAt: now } },
      {
        entity: 'guest',
        entityId: 'g2',
        before: null,
        after: { ...hanako, invitationId: 'inv', archivedAt: null, createdAt: now, updatedAt: now },
      },
    ]);
  });

  it('archives and restores the invitation, and does nothing when it is already in that state', () => {
    const archive = { type: 'archive', target: { entity: 'invitation' } } as const;
    const restore = { type: 'restore', target: { entity: 'invitation' } } as const;
    const archived = { ...invitation, archivedAt: now, updatedAt: now };

    expect(planRosterChange(current, archive, now)).toEqual([
      { entity: 'invitation', entityId: 'inv', before: invitation, after: archived },
    ]);
    expect(planRosterChange({ ...current, invitation: archived }, archive, new Date())).toEqual([]);
    expect(planRosterChange({ ...current, invitation: archived }, restore, now)).toEqual([
      { entity: 'invitation', entityId: 'inv', before: archived, after: { ...archived, archivedAt: null } },
    ]);
    expect(planRosterChange(current, restore, now)).toEqual([]);
  });

  it('archives one guest', () => {
    expect(planRosterChange(current, { type: 'archive', target: { entity: 'guest', guestId: 'g1' } }, now)).toEqual([
      { entity: 'guest', entityId: 'g1', before: taro, after: { ...taro, archivedAt: now, updatedAt: now } },
    ]);
  });

  it('gives the invitation a new token', () => {
    expect(planRosterChange(current, { type: 'regenerateToken', token: 'new-token' }, now)).toEqual([
      {
        entity: 'invitation',
        entityId: 'inv',
        before: invitation,
        after: { ...invitation, token: 'new-token', updatedAt: now },
      },
    ]);
  });
});
