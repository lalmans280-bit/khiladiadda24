const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('a single player report never credits an automatic winner payout', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const submitStart = server.indexOf("app.post('/api/matches/submit-result'");
  const submitEnd = server.indexOf("res.json({", submitStart);
  const submitHandler = server.slice(submitStart, submitEnd);

  const bothReportsGuard = submitHandler.indexOf('if (!updated.creatorResult || !updated.joinerResult) return;');
  const payoutIndex = submitHandler.indexOf('calculateMatchPayout(totalPool)');
  assert.notEqual(bothReportsGuard, -1);
  assert.ok(payoutIndex > bothReportsGuard);
});
