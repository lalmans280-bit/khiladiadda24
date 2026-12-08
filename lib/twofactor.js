const axios = require('axios');

async function sendTwoFactorOtp(apiKey, phone, otp, httpClient = axios) {
  const url = `https://2factor.in/API/V1/${encodeURIComponent(apiKey)}/SMS/${encodeURIComponent(phone)}/${encodeURIComponent(otp)}`;

  try {
    const response = await httpClient.get(url, {
      headers: { Accept: 'application/json' },
      timeout: 30000
    });
    const details = String(response.data?.Details || '');
    if (response.status >= 200 && response.status < 300
      && String(response.data?.Status || '').toLowerCase() === 'success') {
      return { sent: true };
    }

    return {
      sent: false,
      reason: /invalid api key|unauthorized/i.test(details) ? 'INVALID_KEY' : 'SEND_FAILED',
      status: Number(response.status) || undefined
    };
  } catch (error) {
    const status = Number(error.response?.status) || undefined;
    const details = String(error.response?.data?.Details || error.response?.data?.message || '');
    if ([401, 403].includes(status) || /invalid api key|unauthorized/i.test(details)) {
      return { sent: false, reason: 'INVALID_KEY', status };
    }
    if (['ETIMEDOUT', 'ECONNABORTED'].includes(error.code)) {
      return { sent: false, reason: 'TIMEOUT' };
    }
    return { sent: false, reason: 'SEND_FAILED', status };
  }
}

module.exports = { sendTwoFactorOtp };
