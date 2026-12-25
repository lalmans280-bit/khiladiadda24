const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const adminPage = fs.readFileSync(path.join(root, 'public', 'admin.html'), 'utf8');
const playerPage = fs.readFileSync(path.join(root, 'public', 'deposit.html'), 'utf8');
const siteSettings = fs.readFileSync(path.join(root, 'models', 'site-settings.js'), 'utf8');

test('admin can save a persistent one-line withdrawal notice for players', () => {
  assert.match(server, /app\.post\('\/api\/admin\/withdrawal-notice', requireAdmin/);
  assert.match(server, /if \(text\.length > 120\)/);
  assert.match(siteSettings, /withdrawalNotice: \{ type: String, default: '', maxlength: 120, trim: true \}/);
  assert.match(server, /replace\(\/\\s\+\/g, ' '\)/);
  assert.match(adminPage, /id="withdrawalNoticeInput" type="text" maxlength="120"/);
  assert.match(adminPage, /\/api\/admin\/withdrawal-notice/);
});

test('player withdrawal panel renders the notice as text', () => {
  assert.match(server, /app\.get\('\/api\/withdrawal-notice'/);
  assert.match(playerPage, /id="withdrawalNotice" class="notice"/);
  assert.match(playerPage, /notice\.textContent=String\(data\.text\|\|''\)/);
});
