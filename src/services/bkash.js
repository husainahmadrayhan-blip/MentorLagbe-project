const API_BASE = (process.env.BKASH_BASE_URL || 'https://tokenized.sandbox.bka.sh/v1.2.0-beta').replace(/\/$/, '');
let tokenState = { idToken: '', refreshToken: '', expiresAt: 0 };

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(name + ' is not configured');
  return value;
}

async function request(path, { method = 'POST', body, token = true } = {}) {
  const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = 'Bearer ' + await getToken();
    headers['X- app-key'] = required('BKASH_APP_KEY');
    headers['x-app-key'] = required('BKASH_APP_KEY');
  }
  const response = await fetch(API_BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.statusCode && !['0000', '000'].includes(String(data.statusCode))) {
    const error = new Error(data.statusMessage || data.message || 'bKash API request failed');
    error.status = response.status;
    error.bkash = data;
    throw error;
  }
  return data;
}

async function getToken() {
  if (tokenState.idToken && Date.now() < tokenState.expiresAt - 60000) return tokenState.idToken;
  const appKey = required('BKASH_APP_KEY');
  const appSecret = required('BKASH_APP_SECRET');
  const username = required('BKASH_USERNAME');
  const password = required('BKASH_PASSWORD');

  let data;
  if (tokenState.refreshToken) {
    try {
      const response = await fetch(API_BASE + '/tokenized/checkout/token/refresh', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          username,
          password,
          'x-app-key': appKey,
        },
        body: JSON.stringify({ app_key: appKey, app_secret: appSecret, refresh_token: tokenState.refreshToken }),
        signal: AbortSignal.timeout(30000),
      });
      data = await response.json().catch(() => ({}));
      if (!response.ok || !data.id_token) throw new Error('Token refresh failed');
    } catch {
      tokenState = { idToken: '', refreshToken: '', expiresAt: 0 };
    }
  }
  if (!tokenState.idToken || Date.now() >= tokenState.expiresAt - 60000) {
    const response = await fetch(API_BASE + '/tokenized/checkout/token/grant', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        username,
        password,
        'x-app-key': appKey,
      },
      body: JSON.stringify({ app_key: appKey, app_secret: appSecret }),
      signal: AbortSignal.timeout(30000),
    });
    data = await response.json().catch(() => ({}));
    if (!response.ok || !data.id_token) throw new Error(data.statusMessage || 'Unable to obtain bKash token');
  }
  tokenState = {
    idToken: data.id_token,
    refreshToken: data.refresh_token || tokenState.refreshToken,
    expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
  };
  return tokenState.idToken;
}

export const bkash = {
  create: (payload) => request('/tokenized/checkout/create', { body: payload }),
  execute: (paymentID) => request('/tokenized/checkout/execute', { body: { paymentID } }),
  query: (paymentID) => request('/tokenized/checkout/payment/status', { body: { paymentID } }),
  search: (trxID) => request('/tokenized/checkout/general/search?trxID=' + encodeURIComponent(trxID), { method: 'GET' }),
  refund: (payload) => request('/tokenized/checkout/payment/refund', { body: payload }),
};
