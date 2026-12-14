/**
 * Verification scaffolding. Loaded only by `ng serve --configuration verify`.
 * Reads the API origin that verify-meedo-api just recorded. Do not point this
 * at port 8000.
 */
const fs = require('node:fs');
const path = require('node:path');

const statePath = path.resolve(
  __dirname,
  '../meedo-server/.cursor/skills/verify-meedo-api/run/state.json',
);

function readApiBase() {
  if (!fs.existsSync(statePath)) {
    throw new Error(
      `No verification API state at ${statePath}. Launch verify-meedo-api before starting the UI.`,
    );
  }
  const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  const apiBase = state.apiBase;
  if (typeof apiBase !== 'string' || !/^http:\/\/127\.0\.0\.1:\d+$/.test(apiBase)) {
    throw new Error(`Verification API base in ${statePath} is not a loopback http URL.`);
  }
  if (state.apiPort === 8000 || apiBase.endsWith(':8000')) {
    throw new Error('Refusing to proxy the UI at the developer API on port 8000.');
  }
  return apiBase;
}

const apiBase = readApiBase();

module.exports = {
  '/api': {
    target: apiBase,
    secure: false,
    changeOrigin: true,
    configure(proxy) {
      proxy.on('proxyReq', (proxyReq) => {
        // verify-meedo-api sets CORS and Better Auth trusted origins to the
        // API's own origin. The browser's Origin is this UI. Rewrite it so
        // the proxied call is accepted. Referer is the fallback Better Auth
        // checks when Origin is missing.
        proxyReq.setHeader('origin', apiBase);
        if (proxyReq.getHeader('referer')) proxyReq.setHeader('referer', `${apiBase}/`);
      });
    },
  },
};
