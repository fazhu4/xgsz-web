function envVersion() {
  try {
    return wx.getAccountInfoSync().miniProgram.envVersion || 'develop';
  } catch (error) {
    return 'develop';
  }
}

const domains = {
  // 开发版与体验版临时直连当前线上官网服务器（未配备案 HTTPS 域名时，手机端需点右上角「... -> 开发调试」开启调试）
  develop: 'http://47.116.204.130',
  trial: 'http://47.116.204.130',
  // 正式提审发布前，必须替换为已 ICP 备案的 HTTPS 域名，并在微信公众平台配置 request / downloadFile 合法域名
  release: 'https://your-domain.example.com'
};

const currentEnv = envVersion();

module.exports = {
  envVersion: currentEnv,
  baseUrl: domains[currentEnv] || domains.develop,
  requestTimeout: 15000
};
