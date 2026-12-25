const axios = require('axios');

async function sendApiKingOtp(apiKey, phone, otp, httpClient = axios) {
  const normalizedApiKey = String(apiKey || '').trim();
  if (!normalizedApiKey) {
    return { sent: false, reason: 'MISSING_API_KEY' };
  }

  const url = 'https://api.api-king.com/api/v1/otp/send';

  try {
    const response = await httpClient.post(url, {
      number: String(phone),
      otp: String(otp),
      route: 'sms'
    }, {
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: normalizedApiKey,
        'x-api-key': normalizedApiKey
      },
      timeout: 30000
    });
    const responseData = response.data;
    if (response.status >= 200 && response.status < 300
      && responseData?.status === 'success'
      && responseData?.code === 'OTP_SENT_SUCCESS') {
      return { sent: true };
    }

    const providerCode = String(responseData?.code || '').toUpperCase();
    return {
      sent: false,
      reason: getFailureReason(Number(response.status), providerCode),
      status: Number(response.status) || undefined
    };
  } catch (error) {
    const status = Number(error.response?.status) || undefined;
    const providerCode = String(error.response?.data?.code || '').toUpperCase();
    if (['ETIMEDOUT', 'ECONNABORTED'].includes(error.code)) {
      return { sent: false, reason: 'TIMEOUT' };
    }
    return {
      sent: false,
      reason: getFailureReason(status, providerCode),
      status
    };
  }
}

function getFailureReason(status, providerCode) {
  if (providerCode === 'AUTH_HEADER_MISSING') {
    return 'AUTH_HEADER_MISSING';
  }
  if (status === 401 || providerCode === 'AUTH_INVALID_API_KEY') {
    return 'INVALID_KEY';
  }
  if (providerCode === 'SUBSCRIPTION_INACTIVE') {
    return 'SUBSCRIPTION_INACTIVE';
  }
  if (providerCode === 'QUOTA_EXCEEDED') {
    return 'QUOTA_EXCEEDED';
  }
  if (status === 429 || providerCode === 'RATE_LIMIT_EXCEEDED') {
    return 'RATE_LIMITED';
  }
  return 'SEND_FAILED';
}

module.exports = { sendApiKingOtp };
