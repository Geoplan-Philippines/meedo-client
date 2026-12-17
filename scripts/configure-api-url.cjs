const fs = require('node:fs');
const path = require('node:path');

// The deployment's API_BASE_URL is the sole source for HTTP and Socket.IO.
const [apiBaseUrl, target = path.resolve(__dirname, '../src/environments/environment.prod.ts')] = process.argv.slice(2);
// Optional: the separate onboarding app. Empty keeps the built-in presentation.
const onboardingUrl = process.env.ONBOARDING_URL ?? '';

function assertHttpUrl(name, value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error(`${name} must be an HTTP(S) URL without credentials, query or fragment`);
  }
}

function declare(source, name, value) {
  const declaration = new RegExp(`^const ${name} = .*;$`, 'm');
  if (!declaration.test(source)) throw new Error(`Missing ${name} declaration`);
  return source.replace(declaration, () => `const ${name} = ${JSON.stringify(value)};`);
}

assertHttpUrl('API_BASE_URL', apiBaseUrl);
if (onboardingUrl) assertHttpUrl('ONBOARDING_URL', onboardingUrl);

const source = fs.readFileSync(target, 'utf8');
fs.writeFileSync(target, declare(declare(source, 'apiBaseUrl', apiBaseUrl), 'onboardingUrl', onboardingUrl));
