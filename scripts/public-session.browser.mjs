import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { chromium } from '@playwright/test';
import nextEnv from '@next/env';
function load(file, dependencies, globals = {}) {
 const exports = {};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports, require: name => { if (!(name in dependencies)) throw Error(name); return dependencies[name]; }, Date, atob, ...globals });
 return exports;
}
const policy = load('lib/page-session.ts', {});
const token = exp => 'header.' + Buffer.from(JSON.stringify({ exp })).toString('base64url') + '.signature';
assert.equal(policy.hasUnexpiredAccess(token(1)), false);
assert.equal(policy.hasUnexpiredAccess(token(Date.now() / 1000 + 600)), true);
assert.equal(policy.hasUnexpiredAccess('malformed'), false);
for (const route of ['/', '/home', '/login', '/register', '/password-reset']) assert.equal(policy.isPublicPage(route), true);
assert.equal(policy.isPublicPage('/dashboard'), false);
assert.equal(policy.isPublicPage('/login-private'), false);
let requests = [];
class ApiError extends Error { constructor(status) { super(); this.status = status; } }
const backend = load('lib/backend.ts', {
 './errors': { ApiError }, './cookies': { getAccessToken: async () => token(1), getRefreshToken: async () => 'refresh' }, './api-base': { getApiBaseUrl: () => 'https://backend.test' },
}, { fetch: async url => { requests.push(url); return new Response('{}', { status: url.includes('/refresh/') ? 200 : 401, headers: { 'content-type': 'application/json' } }); } });
const auth = load('lib/auth.ts', { './cookies': { getAccessToken: async () => token(1) }, 'next/navigation': { redirect: () => {} }, './backend': backend, './errors': { ApiError } });
assert.equal(await auth.getCurrentUser(), null);
assert.deepEqual(requests, ['https://backend.test/api/auth/whoami/']);
console.log('PASS: identity lookup never refreshes expired credentials');
nextEnv.loadEnvConfig(process.cwd());
const browser = await chromium.launch();
try {
 for (const route of ['/', '/home', '/login?next=%2Fdashboard', '/register', '/dashboard']) {
  const context = await browser.newContext();
  const base = process.env.SESSION_TEST_URL || 'http://localhost:3000';
  await context.addCookies([
   { name: process.env.AUTH_ACCESS_COOKIE, value: token(1), url: base },
   { name: process.env.AUTH_REFRESH_COOKIE, value: 'expired-session-test-refresh', url: base },
  ]);
  const page = await context.newPage();
  const response = await page.goto(base + route, { waitUntil: 'domcontentloaded' });
  assert.equal(response.status(), 200, route);
  if (route === '/dashboard') assert.equal(new URL(page.url()).pathname, '/login');
  else assert.equal(new URL(page.url()).pathname, route.split('?')[0]);
  const cookies = await context.cookies();
  assert.ok(!cookies.some(c => [process.env.AUTH_ACCESS_COOKIE, process.env.AUTH_REFRESH_COOKIE].includes(c.name)), 'Stale cookies must be cleared');
  if (route === '/' || route === '/home') assert.equal(await page.locator('[data-schedule-story]').count(), 1);
  console.log('PASS expired navigation:', route);
  await context.close();
 }
} finally { await browser.close(); }
