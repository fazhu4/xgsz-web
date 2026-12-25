const test = require('node:test');
const assert = require('node:assert/strict');

for (const envVersion of ['develop', 'trial', 'release']) {
  test(envVersion + ' uses the website HTTPS origin for API and images', () => {
    global.wx = { getAccountInfoSync: () => ({ miniProgram: { envVersion } }) };
    try {
      const api = require('../utils/api');
      assert.equal(require('../config').envVersion, envVersion);
      assert.equal(api.baseUrl, 'https://main.xgzs.tech');
      assert.equal(api.assetUrl('/media/test.png'), 'https://main.xgzs.tech/media/test.png');
    } finally {
      delete global.wx;
      delete require.cache[require.resolve('../config')];
      delete require.cache[require.resolve('../utils/api')];
    }
  });
}
