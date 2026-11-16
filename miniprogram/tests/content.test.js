const assert = require('node:assert/strict');
const test = require('node:test');

const contentUtil = require('../utils/content');

test('embedded enterprise QR data is kept out of page setData payload', () => {
  const dataUrl = 'data:image/png;base64,' + 'a'.repeat(600000);
  const embedded = {};
  const content = contentUtil.normalize({
    settings: { phone: '10086', wecomName: '企业微信', wecomQr: dataUrl },
    pages: { global: { name: '芯光智数' } }
  }, embedded);

  assert.equal(content.settings.wecomQr, '');
  assert.equal(embedded.wecomQr, dataUrl);
  assert.ok(JSON.stringify(content).length < 5000);
});

test('backend image paths become absolute URLs for the contact page', () => {
  const content = contentUtil.normalize({
    settings: { wecomQr: '/api/public/wecom-qr?v=3' },
    pages: {}
  }, {});

  assert.match(content.settings.wecomQr, /\/api\/public\/wecom-qr\?v=3$/);
});
