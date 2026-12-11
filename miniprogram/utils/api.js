const config = require('../config');

const CONTENT_TTL_MS = 30000;
let contentCache = null;
let contentLoadedAt = 0;
let sessionCookie = '';

function releaseDomainInvalid() {
  return config.envVersion === 'release' && (
    String(config.baseUrl || '').indexOf('https://') !== 0 ||
    String(config.baseUrl || '').indexOf('example.com') >= 0
  );
}

function captureCookie(response) {
  const list = Array.isArray(response.cookies) && response.cookies.length
    ? response.cookies
    : response.header && (response.header['Set-Cookie'] || response.header['set-cookie'])
      ? [response.header['Set-Cookie'] || response.header['set-cookie']]
      : [];
  const pairs = list
    .map((entry) => String(entry || '').split(';')[0].trim())
    .filter((pair) => pair.includes('='));
  if (pairs.length) sessionCookie = pairs.join('; ');
}

function request(path, options) {
  if (releaseDomainInvalid()) {
    return Promise.reject(new Error('正式版尚未配置合法 HTTPS 域名，无法发起网络请求。'));
  }
  const settings = options || {};
  const headers = Object.assign({ 'content-type': 'application/json' }, settings.header || {});
  if (sessionCookie && !headers.Cookie) headers.Cookie = sessionCookie;
  return new Promise((resolve, reject) => {
    wx.request({
      url: config.baseUrl + path,
      method: settings.method || 'GET',
      data: settings.data,
      timeout: config.requestTimeout,
      header: headers,
      success(response) {
        captureCookie(response);
        const body = response.data || {};
        if (response.statusCode >= 200 && response.statusCode < 300 && body.code === 0) {
          resolve(body.data);
          return;
        }
        const error = new Error(body.message || '请求失败，请稍后重试。');
        error.status = response.statusCode;
        error.code = body.code;
        reject(error);
      },
      fail() {
        reject(new Error('暂时无法连接服务，请检查网络或稍后重试。'));
      }
    });
  });
}

function isContentStale() {
  return !contentCache || (Date.now() - contentLoadedAt >= CONTENT_TTL_MS);
}

function getContent(force) {
  if (contentCache && !force && !isContentStale()) return Promise.resolve(contentCache);
  return request('/api/public/content').then((data) => {
    contentCache = data;
    contentLoadedAt = Date.now();
    return data;
  });
}

function getPriceHistory(params) {
  const query = Object.keys(params || {})
    .filter((key) => params[key] !== undefined && params[key] !== null && String(params[key]).trim() !== '')
    .map((key) => encodeURIComponent(key) + '=' + encodeURIComponent(String(params[key]).trim()))
    .join('&');
  return request('/api/public/market/price-history' + (query ? '?' + query : ''));
}

function clearContent() {
  contentCache = null;
  contentLoadedAt = 0;
}

function getSession() {
  return request('/api/auth/session');
}

function postInquiry(payload, csrf) {
  return request('/api/public/inquiries', {
    method: 'POST',
    header: { 'X-CSRF-TOKEN': csrf },
    data: JSON.stringify(payload)
  });
}

function submitInquiry(payload) {
  return getSession().then((session) =>
    postInquiry(payload, session.csrf).catch((error) => {
      if (error.status !== 403) throw error;
      return getSession().then((fresh) => postInquiry(payload, fresh.csrf)).catch((freshError) => {
        if (freshError.status === 403) throw new Error('提交校验已过期，请返回重试。');
        throw freshError;
      });
    })
  );
}

function assetUrl(path) {
  const value = String(path || '');
  if (!value) return '';
  if (/^(https?:|data:|wxfile:)/.test(value)) return value;
  return config.baseUrl + (value.charAt(0) === '/' ? '' : '/') + value;
}

module.exports = {
  request,
  getContent,
  isContentStale,
  getPriceHistory,
  clearContent,
  getSession,
  submitInquiry,
  assetUrl,
  baseUrl: config.baseUrl
};
