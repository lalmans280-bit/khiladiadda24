const assert = require('node:assert/strict');
const test = require('node:test');
const QRCode = require('qrcode');
const { buildDepositUpiUrl, isValidDepositQrImage } = require('../lib/deposit-qr');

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

test('accepts supported QR image signatures and rejects mismatched image data', () => {
  assert.equal(isValidDepositQrImage('image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), true);
  assert.equal(isValidDepositQrImage('image/jpeg', Buffer.from([0xff, 0xd8, 0xff, 0x00])), true);
  assert.equal(isValidDepositQrImage('image/webp', Buffer.from('RIFF0000WEBP', 'ascii')), true);
  assert.equal(isValidDepositQrImage('image/png', Buffer.from('not an image')), false);
  assert.equal(isValidDepositQrImage('image/gif', Buffer.from('GIF89a')), false);
  assert.equal(isValidDepositQrImage('image/jpeg', Buffer.from([0xff, 0xd8])), false);
});
