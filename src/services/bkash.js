const API_BASE = (process.env.BKASH_BASE_URL || 'https://tokenized.sandbox.bka.sh/v1.2.0-beta').replace(/\/$/, '');
let tokenState = { idToken: '', refreshToken: '', expiresAt: 0 };

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(name + ' is not configured');
  return value;
}

async function tokenRequest(path, payload) {
  const appKey = required('BKASH_APP_KEY');
  const response = await fetch(API_BASE + path, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      username: required('BKASH_USERNAME'),
      password: required('BKASH_PASSWORD'),
      'x-app-key': appKey,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.id_token) throw new Error(data.statusMessage || 'bKash token request failed');
  tokenState = {
    idToken: data.id_token,
    refreshToken: data.refresh_token || tokenState.refreshToken,
    expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
  };
  return tokenState.idToken;
}

async function getToken() {
  if (tokenState.idToken && Date.now() < tokenState.expiresAt - 60000) return tokenState.idToken;
  if (tokenState.refreshToken) {
    try {
      return await tokenRequest('/tokenized/checkout/token/refresh', {
        app_key: required('BKASH_APP_KEY'),
        app_secret: required('BKASH_APP_SECRET'),
        refresh_token: tokenState.refreshToken,
      });
    } catch {
      tokenState = { idToken: '', refreshToken: '', expiresAt: 0 };
    }
  }
  return tokenRequest('/tokenized/checkout/token/grant', {
    app_key: required('BKASH_APP_KEY'),
    app_secret: required('BKASH_APP_SECRET'),
  });
}

async function request(path, { method = 'POST', body } = {}) {
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + await getToken(),
    'x-app-key': required('BKASH_APP_KEY'),
  };
  const response = await fetch(API_BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || (data.statusCode && !['0000', '000'].includes(String(data.statusCode)))) {
    throw new Error(data.statusMessage || data.message || 'bKash API request failed');
  }
  return data;
}

export const bkash = {
  create: (payload) => request('/tokenized/checkout/create', { body: payload }),
  execute: (paymentID) => request('/tokenized/checkout/execute', { body: { paymentID } }),
  query: (paymentID) => request('/tokenized/checkout/payment/status', { body: { paymentID } }),
  search: (trxID) => request('/tokenized/checkout/general/search?trxID=' + encodeURIComponent(trxID), { method: 'GET' }),
  refund: (payload) => request('/tokenized/checkout/payment/refund', { body: payload }),
};
