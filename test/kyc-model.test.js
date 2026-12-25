const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Kyc = require('../models/kyc');

test('manual KYC approval validates without Aadhaar details and keeps audit data', async () => {
  const record = new Kyc({
    userId: new mongoose.Types.ObjectId(),
    status: 'APPROVED',
    verificationMethod: 'MANUAL_OVERRIDE',
    reviewReason: 'Previously verified through approved alternative checks',
    reviewedBy: new mongoose.Types.ObjectId(),
    submittedAt: null,
    reviewedAt: new Date()
  });

  await record.validate();
  assert.equal(record.aadhaarNumber, '');
  assert.equal(record.aadhaarImage, '');
  assert.equal(record.status, 'APPROVED');
  assert.equal(record.verificationMethod, 'MANUAL_OVERRIDE');
  assert.ok(record.reviewedBy);
  assert.ok(record.reviewedAt);
});
