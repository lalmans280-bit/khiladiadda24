const assert = require('node:assert/strict');
const test = require('node:test');
const QRCode = require('qrcode');
const { buildDepositUpiUrl } = require('../lib/deposit-qr');

test('deposit UPI URL includes the admin payee label and amount', () => {
  const url = new URL(buildDepositUpiUrl('merchant@bank', 250, 'KhiladiAdda24.com'));

  assert.equal(url.protocol, 'upi:');
  assert.equal(url.hostname, 'pay');
  assert.equal(url.searchParams.get('pa'), 'merchant@bank');
  assert.equal(url.searchParams.get('pn'), 'KhiladiAdda24.com');
  assert.equal(url.searchParams.get('am'), '250');
  assert.equal(url.searchParams.get('cu'), 'INR');
});

test('generates a PNG QR from the branded UPI payment URL', async () => {
  const url = buildDepositUpiUrl('merchant@bank', 100, 'KhiladiAdda24.com');
  const image = await QRCode.toDataURL(url, { margin: 1, width: 256, errorCorrectionLevel: 'M' });

  assert.match(image, /^data:image\/png;base64,/);
});
