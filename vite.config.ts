import { defineConfig } from 'vite';
import { voidPlugin } from 'void';

export default defineConfig({
  plugins: [voidPlugin()],
  oxc: { jsx: { runtime: 'automatic', importSource: 'void/jsx' } },
});
