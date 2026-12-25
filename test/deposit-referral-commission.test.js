const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const approvalStart = server.indexOf("app.post('/api/admin/approve-deposit'");
const approvalEnd = server.indexOf("app.put('/api/admin/kyc/:kycId'", approvalStart);
const approvalRoute = server.slice(approvalStart, approvalEnd);

test('approved deposits credit referral commissions once in the same transaction', () => {
  assert.match(approvalRoute, /session\.withTransaction/);
  assert.match(approvalRoute, /status: 'PENDING'/);
  assert.match(approvalRoute, /status: 'APPROVED'/);
  assert.match(approvalRoute, /creditDepositReferralCommission\(creditedUser, deposit\.amount, session\)/);
});
