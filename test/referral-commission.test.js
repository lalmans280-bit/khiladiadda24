const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateReferralCommission } = require('../lib/referral-commission');

test('calculates referral commission as 3% of the referred player entry amount', () => {
  assert.equal(calculateReferralCommission(100), 3);
  assert.equal(calculateReferralCommission(250), 7.5);
});
