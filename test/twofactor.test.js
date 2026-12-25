const test = require('node:test');
const assert = require('node:assert/strict');
const { sendTwoFactorOtp } = require('../lib/twofactor');

test('sends the supplied OTP through 2factor.in and accepts its success response', async () => {
  let requestUrl;
  let requestOptions;
  const result = await sendTwoFactorOtp('test-key', '9876543210', '123456', {
    async get(url, options) {
      requestUrl = url;
      requestOptions = options;
      return { status: 200, data: { Status: 'Success', Details: 'test-session' } };
    }
  });

  assert.deepEqual(result, { sent: true });
  assert.equal(requestUrl, 'https://2factor.in/API/V1/test-key/SMS/9876543210/123456');
  assert.equal(requestOptions.timeout, 30000);
});

test('accepts the provider plain-text success response', async () => {
  const result = await sendTwoFactorOtp('test-key', '9876543210', '123456', {
    async get() {
      return { status: 200, data: 'Success|test-session' };
    }
  });

  assert.deepEqual(result, { sent: true });
});

test('does not send a request without an API key', async () => {
  let requestMade = false;
  const result = await sendTwoFactorOtp('', '9876543210', '123456', {
    async get() {
      requestMade = true;
    }
  });

  assert.deepEqual(result, { sent: false, reason: 'MISSING_API_KEY' });
  assert.equal(requestMade, false);
});

test('treats a provider-level invalid-key response as a rejected key', async () => {
  const result = await sendTwoFactorOtp('bad-key', '9876543210', '123456', {
    async get() {
      return { status: 200, data: { Status: 'Error', Details: 'Invalid API Key' } };
    }
  });

  assert.deepEqual(result, { sent: false, reason: 'INVALID_KEY', status: 200 });
});

test('does not treat an HTTP success with provider error status as a sent OTP', async () => {
  const result = await sendTwoFactorOtp('test-key', '9876543210', '123456', {
    async get() {
      return { status: 200, data: { Status: 'Error', Details: 'Service unavailable' } };
    }
  });

  assert.deepEqual(result, { sent: false, reason: 'SEND_FAILED', status: 200 });
});

test('reports provider timeouts without exposing request details', async () => {
  const result = await sendTwoFactorOtp('test-key', '9876543210', '123456', {
    async get() {
      const error = new Error('request timeout');
      error.code = 'ECONNABORTED';
      throw error;
    }
  });

  assert.deepEqual(result, { sent: false, reason: 'TIMEOUT' });
});
