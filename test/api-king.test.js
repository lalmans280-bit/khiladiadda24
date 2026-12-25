const test = require('node:test');
const assert = require('node:assert/strict');
const { sendApiKingOtp } = require('../lib/api-king');

test('sends the supplied OTP through Api-King and accepts its success response', async () => {
  let requestUrl;
  let requestBody;
  let requestOptions;
  const result = await sendApiKingOtp('test-key', '9876543210', '123456', {
    async post(url, body, options) {
      requestUrl = url;
      requestBody = body;
      requestOptions = options;
      return { status: 200, data: { status: 'success', code: 'OTP_SENT_SUCCESS' } };
    }
  });

  assert.deepEqual(result, { sent: true });
  assert.equal(requestUrl, 'https://api.api-king.com/api/v1/otp/send');
  assert.deepEqual(requestBody, { number: '9876543210', otp: '123456', route: 'sms' });
  assert.equal(requestOptions.headers.Authorization, 'test-key');
  assert.equal(requestOptions.headers['x-api-key'], 'test-key');
  assert.equal(requestOptions.timeout, 30000);
});

test('does not send a request without an API key', async () => {
  let requestMade = false;
  const result = await sendApiKingOtp('', '9876543210', '123456', {
    async post() {
      requestMade = true;
    }
  });

  assert.deepEqual(result, { sent: false, reason: 'MISSING_API_KEY' });
  assert.equal(requestMade, false);
});

test('treats a provider-level invalid-key response as a rejected key', async () => {
  const result = await sendApiKingOtp('bad-key', '9876543210', '123456', {
    async post() {
      const error = new Error('request failed');
      error.response = { status: 401, data: { status: 'error', code: 'AUTH_INVALID_API_KEY' } };
      throw error;
    }
  });

  assert.deepEqual(result, { sent: false, reason: 'INVALID_KEY', status: 401 });
});

test('reports when the provider did not recognize an authentication header', async () => {
  const result = await sendApiKingOtp('test-key', '9876543210', '123456', {
    async post() {
      const error = new Error('request failed');
      error.response = { status: 401, data: { status: 'error', code: 'AUTH_HEADER_MISSING' } };
      throw error;
    }
  });

  assert.deepEqual(result, { sent: false, reason: 'AUTH_HEADER_MISSING', status: 401 });
});

test('does not treat an HTTP success with provider error status as a sent OTP', async () => {
  const result = await sendApiKingOtp('test-key', '9876543210', '123456', {
    async post() {
      return { status: 200, data: { status: 'error', code: 'SEND_FAILED' } };
    }
  });

  assert.deepEqual(result, { sent: false, reason: 'SEND_FAILED', status: 200 });
});

test('maps quota and rate limit failures to actionable reasons', async () => {
  const quotaResult = await sendApiKingOtp('test-key', '9876543210', '123456', {
    async post() {
      const error = new Error('request failed');
      error.response = { status: 403, data: { code: 'QUOTA_EXCEEDED' } };
      throw error;
    }
  });
  const rateResult = await sendApiKingOtp('test-key', '9876543210', '123456', {
    async post() {
      const error = new Error('request failed');
      error.response = { status: 429, data: { code: 'RATE_LIMIT_EXCEEDED' } };
      throw error;
    }
  });

  assert.deepEqual(quotaResult, { sent: false, reason: 'QUOTA_EXCEEDED', status: 403 });
  assert.deepEqual(rateResult, { sent: false, reason: 'RATE_LIMITED', status: 429 });
});

test('reports provider timeouts without exposing request details', async () => {
  const result = await sendApiKingOtp('test-key', '9876543210', '123456', {
    async post() {
      const error = new Error('request timeout');
      error.code = 'ECONNABORTED';
      throw error;
    }
  });

  assert.deepEqual(result, { sent: false, reason: 'TIMEOUT' });
});
