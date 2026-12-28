import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename, dirname, extname, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { parse } from 'yaml';
import { z } from 'zod';
import { invitationConfigSchema } from './schema.ts';

const MODULE_ID = 'virtual:invitation-content';
const RESOLVED_ID = `\0${MODULE_ID}`;
const DEV_CONTENT = 'content.example.yaml';
const DEV_DEADLINE = '2098-12-31';
const IMAGE_TYPES: Record<string, string> = {
  '.avif': 'image/avif',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

type Image = { fileName: string; type: string; source: Buffer };

/** Reads an image named in the content file and names it by its content, like Vite names assets. */
function readImage(file: string, name: string): Image {
  const type = IMAGE_TYPES[extname(file).toLowerCase()];
  if (!type) throw new Error(`${file}: use one of ${Object.keys(IMAGE_TYPES).join(', ')} for the ${name} image.`);
  const source = readFileSync(file);
  const hash = createHash('sha256').update(source).digest('hex').slice(0, 10);
  return { fileName: `assets/${name}-${hash}${extname(file).toLowerCase()}`, type, source };
}

/**
 * Serves the private content file and RSVP_DEADLINE as `virtual:invitation-content`, to server code only.
 * A build needs both env vars; the dev server and tests fall back to the dummy example.
 * The seal image beside the content file goes into the client build under a hashed name, and the
 * module exports its URL, so the image never enters the repository. The portraits stay in the server's
 * module: under /assets/ anyone with the URL could see them.
 */
export function invitationContent(): Plugin {
  let code = '';
  let seal: Image;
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
      seal = readImage(resolve(dirname(file), content.assets.seal), 'seal');
      const portraits = content.assets.portraits.map((name) => {
        const { fileName, type, source } = readImage(resolve(dirname(file), name), 'portrait');
        return { name: basename(fileName), type, base64: source.toString('base64') };
      });
      code = [
        `export const content = ${JSON.stringify(content)};`,
        `export const deadline = new Date(${deadline.getTime()});`,
        `export const sealUrl = ${JSON.stringify(`/${seal.fileName}`)};`,
        `export const portraits = ${JSON.stringify(portraits)};`,
        '',
      ].join('\n');
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url !== `/${seal.fileName}`) return next();
        res.setHeader('Content-Type', seal.type);
        res.end(seal.source);
      });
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
    generateBundle() {
      if (this.environment.config.consumer !== 'client') return;
      this.emitFile({ type: 'asset', fileName: seal.fileName, source: seal.source });
    },
  };
}
