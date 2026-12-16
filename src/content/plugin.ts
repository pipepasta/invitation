import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { parse } from 'yaml';
import { z } from 'zod';
import { invitationConfigSchema } from './schema.ts';

const MODULE_ID = 'virtual:invitation-content';
const RESOLVED_ID = `\0${MODULE_ID}`;
const DEV_CONTENT = 'content.example.yaml';
const DEV_DEADLINE = '2098-12-31';

/**
 * Serves the private content file and RSVP_DEADLINE as `virtual:invitation-content`, to server code only.
 * A build needs both env vars; the dev server and tests fall back to the dummy example.
 */
export function invitationContent(): Plugin {
  let code = '';
  return {
    name: 'invitation-content',
    configResolved(config) {
      const { INVITATION_CONTENT, RSVP_DEADLINE } = process.env;
      if (config.command === 'build' && (!INVITATION_CONTENT || !RSVP_DEADLINE)) {
        throw new Error(
          'Set INVITATION_CONTENT (path to the content YAML) and RSVP_DEADLINE (YYYY-MM-DD) to build. ' +
            `The dummy ${DEV_CONTENT} is for the dev server and tests only.`,
        );
      }
      const file = resolve(config.root, INVITATION_CONTENT ?? DEV_CONTENT);
      const result = invitationConfigSchema.safeParse({
        content: parse(readFileSync(file, 'utf8')),
        deadline: RSVP_DEADLINE ?? DEV_DEADLINE,
      });
      if (!result.success) {
        throw new Error(`Invalid content in ${file} or RSVP_DEADLINE:\n${z.prettifyError(result.error)}`);
      }
      const { content, deadline } = result.data;
      code = `export const content = ${JSON.stringify(content)};\nexport const deadline = new Date(${deadline.getTime()});\n`;
    },
    resolveId(id) {
      if (id !== MODULE_ID) return;
      if (this.environment.config.consumer === 'client') {
        this.error(`${MODULE_ID} holds private content; import it from server code only, never from client code.`);
      }
      return RESOLVED_ID;
    },
    load(id) {
      if (id === RESOLVED_ID) return code;
    },
  };
}
