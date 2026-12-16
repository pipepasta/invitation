import { z } from 'zod';

export type GuestTarget = 'all' | 'attending' | 'attendingChild';
export type InvitationRequired = 'always' | 'anyAttending' | 'never';

export type Input =
  | { kind: 'attendance' }
  | { kind: 'choice'; options: readonly { value: string; label: string }[] }
  | { kind: 'text'; maxLength: number; multiline: boolean }
  | { kind: 'address' };

export type FieldDef =
  | { scope: 'guest'; key: string; label: string; target: GuestTarget; input: Input; required: boolean }
  | { scope: 'invitation'; key: string; label: string; input: Input; required: InvitationRequired };

// A key and a choice value stay fixed once answers reference them; only labels may change.
export const fields = [
  {
    scope: 'guest',
    key: 'attendance',
    label: 'ご出欠',
    target: 'all',
    input: { kind: 'attendance' },
    required: true,
  },
  {
    scope: 'guest',
    key: 'allergy',
    label: 'アレルギー・苦手な食材',
    target: 'attending',
    input: { kind: 'text', maxLength: 200, multiline: true },
    required: false,
  },
  // Provisional until the venue confirms its child meal categories.
  {
    scope: 'guest',
    key: 'kidsMeal',
    label: 'お食事',
    target: 'attendingChild',
    input: {
      kind: 'choice',
      options: [
        { value: 'kids', label: 'お子さま料理' },
        { value: 'share', label: '取り分け' },
        { value: 'none', label: '不要' },
      ],
    },
    required: true,
  },
  {
    scope: 'invitation',
    key: 'address',
    label: 'ご住所',
    input: { kind: 'address' },
    required: 'anyAttending',
  },
  {
    scope: 'invitation',
    key: 'message',
    label: 'メッセージ',
    input: { kind: 'text', maxLength: 500, multiline: true },
    required: 'never',
  },
] as const satisfies readonly FieldDef[];

export type Field = (typeof fields)[number];
export type GuestField = Extract<Field, { scope: 'guest' }>;
export type InvitationField = Extract<Field, { scope: 'invitation' }>;
export type FieldKey = Field['key'];

export const guestFields = fields.filter((f): f is GuestField => f.scope === 'guest');
export const invitationFields = fields.filter((f): f is InvitationField => f.scope === 'invitation');

export type Address = { postalCode: string; address: string };
export const ADDRESS_MAX_LENGTH = 200;
export type Value = string | Address;

function valueSchema(input: Input): z.ZodType<Value> {
  switch (input.kind) {
    case 'attendance':
      return z.enum(['yes', 'no']);
    case 'choice': {
      const values = input.options.map((o) => o.value);
      return z.string().refine((v) => values.includes(v));
    }
    case 'text':
      return z.string().min(1).max(input.maxLength);
    case 'address':
      return z.object({
        postalCode: z.string().regex(/^\d{7}$/),
        address: z.string().min(1).max(ADDRESS_MAX_LENGTH),
      });
  }
}

export function findField(key: string): Field | undefined {
  return fields.find((f) => f.key === key);
}

/** Parses a stored JSON value. A value the field's schema no longer accepts gives undefined. */
export function parseValue(field: Field, json: string): Value | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return undefined;
  }
  const parsed = valueSchema(field.input).safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}
