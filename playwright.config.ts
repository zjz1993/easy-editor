import {defineConfig} from '@playwright/test';

const port = process.env.PLAYWRIGHT_PORT ?? '5173';
const baseURL = 'http://localhost:' + port;
const collabPort = '12366';
const testEnv = {COLLAB_PORT: collabPort};

export default defineConfig({
  testDir: 'test',
  use: {baseURL, channel: process.env.PLAYWRIGHT_CHANNEL},
  webServer: [
    {
      command: 'corepack pnpm --filter editor-demo dev --port ' + port + ' --strictPort',
      env: testEnv,
      url: baseURL,
      timeout: 120_000,
      reuseExistingServer: false,
    },
    {
      command: 'node dev/collab-server/server.mjs',
      env: {...testEnv, COLLAB_DATA_DIR: 'dev/collab-server/.data/e2e'},
      url: 'http://127.0.0.1:' + collabPort + '/collab-api/health',
      timeout: 30_000,
      reuseExistingServer: false,
      gracefulShutdown: {signal: 'SIGTERM', timeout: 5_000},
    },
  ],
});
