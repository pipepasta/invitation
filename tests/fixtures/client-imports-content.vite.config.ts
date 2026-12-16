import { fileURLToPath } from 'node:url';
import { mergeConfig, type Plugin } from 'vite';
import config from '../../vite.config';

const importContentFromClient: Plugin = {
  name: 'import-content-from-client',
  transform(code, id) {
    if (id.endsWith('/src/main.client.ts')) return `import 'virtual:invitation-content';\n${code}`;
  },
};

export default mergeConfig(config, {
  root: fileURLToPath(new URL('../..', import.meta.url)),
  plugins: [importContentFromClient],
});
