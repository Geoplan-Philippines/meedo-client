// Verification scaffolding for `ng serve --configuration verify`.
// The browser talks only to this dev server. proxy.verify.cjs forwards `/api`
// to the isolated Meedo API started by meedo-server's verify-meedo-api skill.
// The notification socket is a closed port so this run does not attach to a
// developer's Socket.IO server on port 8000. The verification API allows only
// its own origin, so a browser websocket from this UI would be rejected.
export const environment = {
  production: false,
  notificationsSocketUrl: 'http://127.0.0.1:9',
  apiBaseUrl: 'http://localhost:14200/api/v1',
  onboardingUrl: '',
};
