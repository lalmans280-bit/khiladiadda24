const axios = require('axios');

async function sendTwoFactorOtp(apiKey, phone, otp, httpClient = axios) {
  const normalizedApiKey = String(apiKey || '').trim();
  if (!normalizedApiKey) {
    return { sent: false, reason: 'MISSING_API_KEY' };
  }

  const url = `https://2factor.in/API/V1/${encodeURIComponent(normalizedApiKey)}/SMS/${encodeURIComponent(phone)}/${encodeURIComponent(otp)}`;

  try {
    const response = await httpClient.get(url, {
      headers: { Accept: 'application/json' },
      timeout: 30000
    });
    let responseData = response.data;
    if (typeof responseData === 'string') {
      const body = responseData.trim();
      try {
        responseData = JSON.parse(body);
      } catch {
        responseData = body;
      }
    }

    const details = typeof responseData === 'string'
      ? responseData
      : String(responseData?.Details || responseData?.message || responseData?.error || '');
    const providerStatus = typeof responseData === 'string'
      ? responseData.split('|', 1)[0].trim()
      : String(responseData?.Status || responseData?.status || '');
    if (response.status >= 200 && response.status < 300
      && (providerStatus.toLowerCase() === 'success' || responseData?.success === true)) {
      return { sent: true };
    }

    return {
      sent: false,
      reason: /invalid api key|unauthorized|invalid key/i.test(details) ? 'INVALID_KEY' : 'SEND_FAILED',
      status: Number(response.status) || undefined
    };
  } catch (error) {
    const status = Number(error.response?.status) || undefined;
    const responseData = error.response?.data;
    const details = typeof responseData === 'string'
      ? responseData
      : String(responseData?.Details || responseData?.message || responseData?.error || '');
    if ([401, 403].includes(status) || /invalid api key|unauthorized|invalid key/i.test(details)) {
      return { sent: false, reason: 'INVALID_KEY', status };
    }
    if (['ETIMEDOUT', 'ECONNABORTED'].includes(error.code)) {
      return { sent: false, reason: 'TIMEOUT' };
    }
    return { sent: false, reason: 'SEND_FAILED', status };
  }
}

module.exports = { sendTwoFactorOtp };
