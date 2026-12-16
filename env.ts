import { defineEnv } from 'void/env';
import { z } from 'zod';

export default defineEnv({
  // Who gets the reply notifications: comma-separated, each a verified Email Routing destination.
  NOTIFY_TO: z
    .string()
    .transform((list) =>
      list
        .split(',')
        .map((address) => address.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.email()).nonempty()),
});
