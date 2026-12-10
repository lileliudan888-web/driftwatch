import { defineConfig } from 'vitest/config';

export default defineConfig({
  server: {
    // The sandbox has no /etc/hosts entry for "localhost"; bind by address.
    host: '127.0.0.1',
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    pool: 'forks',
  },
});
