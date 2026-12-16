import { defineConfig } from 'void/config';

export default defineConfig({
  routing: { isr: false },
  worker: { compatibility_date: '2026-03-24' },
});
