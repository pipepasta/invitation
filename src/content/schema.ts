import { z } from 'zod';
import { parseDeadline } from '../domain/deadline.ts';

const text = z.string().min(1);
const name = z.strictObject({ ja: text, en: text });

export const contentSchema = z.strictObject({
  couple: z.strictObject({ groom: name, bride: name, monogram: text }),
  event: z
    .strictObject({
      date: z.iso.date(),
      startsAt: z.iso.datetime({ offset: true }),
      endsAt: z.iso.datetime({ offset: true }),
    })
    .refine((e) => Date.parse(e.startsAt) < Date.parse(e.endsAt), {
      message: 'endsAt must be after startsAt',
      path: ['endsAt'],
    }),
  schedule: z.array(z.strictObject({ time: z.iso.time({ precision: -1 }), title: text, place: text })).min(1),
  venue: z.strictObject({
    nameJa: text,
    nameEn: text,
    postalCode: z.string().regex(/^\d{3}-\d{4}$/),
    address: text,
    tel: text,
    mapUrl: z.url(),
    access: z.array(z.strictObject({ label: text, text })).min(1),
    shuttle: z.strictObject({ text, url: z.url().optional() }).optional(),
  }),
  greeting: z.strictObject({ paragraphs: z.array(text).min(1), dateLine: text, signature: text }),
  notes: z.array(z.strictObject({ title: text, body: text })),
  og: z.strictObject({ title: text, description: text }),
  // Images kept beside the content file, outside the repository. Paths are relative to the content file.
  // Portraits of the couple, shown in this order. Without any, the page leaves the gallery out.
  assets: z.strictObject({ seal: text, portraits: z.array(text).max(5).default([]) }),
});

export type Content = z.infer<typeof contentSchema>;

const deadlineSchema = z.string().transform((value, ctx) => {
  const deadline = parseDeadline(value);
  if (deadline) return deadline;
  ctx.addIssue({ code: 'custom', message: 'RSVP_DEADLINE must be a real date as YYYY-MM-DD' });
  return z.NEVER;
});

/** The content file and RSVP_DEADLINE, validated together: the deadline must fall before the event date. */
export const invitationConfigSchema = z
  .strictObject({ content: contentSchema, deadline: deadlineSchema })
  .refine(({ content, deadline }) => deadline < new Date(`${content.event.date}T00:00:00+09:00`), {
    message: 'RSVP_DEADLINE must be before the event date',
    path: ['deadline'],
  });
