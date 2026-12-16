import { defineConfig } from 'vite';
import { voidPlugin } from 'void';
import { invitationContent } from './src/content/plugin.ts';

export default defineConfig({
  plugins: [invitationContent(), voidPlugin()],
  oxc: { jsx: { runtime: 'automatic', importSource: 'void/jsx' } },
});
