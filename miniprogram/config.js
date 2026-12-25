function envVersion() {
  try {
    return wx.getAccountInfoSync().miniProgram.envVersion || 'develop';
  } catch (error) {
    return 'develop';
  }
}

module.exports = {
  envVersion: envVersion(),
  baseUrl: 'https://main.xgzs.tech',
  requestTimeout: 15000
};
