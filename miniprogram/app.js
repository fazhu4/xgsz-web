const api = require('./utils/api');
const contentUtil = require('./utils/content');

function persistEmbeddedImage(dataUrl) {
  const match = /^data:image\/(png|jpe?g);base64,([^,]+)$/i.exec(String(dataUrl || ''));
  if (!match) return Promise.resolve('');
  const extension = match[1].toLowerCase() === 'png' ? 'png' : 'jpg';
  const filePath = wx.env.USER_DATA_PATH + '/wecom-qr.' + extension;
  return new Promise((resolve) => {
    wx.getFileSystemManager().writeFile({
      filePath,
      data: match[2],
      encoding: 'base64',
      success() {
        resolve(filePath);
      },
      fail() {
        resolve('');
      }
    });
  });
}

App({
  globalData: {
    content: null,
    contentError: '',
    loadedAt: 0,
    embeddedImages: {},
    pendingSolution: '',
    pendingCategory: '',
    pendingService: ''
  },

  onLaunch() {
    this.loadContent();
  },

  loadContent(force) {
    if (this._loadingContent) return this._loadingContent;
    this._loadingContent = api.getContent(force).then((raw) => {
      const embeddedImages = {};
      const content = contentUtil.normalize(raw, embeddedImages);
      return persistEmbeddedImage(embeddedImages.wecomQr).then((filePath) => {
        if (filePath) embeddedImages.wecomQrPath = filePath;
        this.globalData.content = content;
        this.globalData.embeddedImages = embeddedImages;
        this.globalData.contentError = '';
        this.globalData.loadedAt = Date.now();
        this._loadingContent = null;
        return content;
      });
    }).catch((error) => {
      this.globalData.contentError = error.message || '暂时无法加载官网内容';
      this._loadingContent = null;
      throw error;
    });
    return this._loadingContent;
  },

  ensureContent() {
    if (this.globalData.content && Date.now() - (this.globalData.loadedAt || 0) < 30000) {
      return Promise.resolve(this.globalData.content);
    }
    return this.loadContent();
  }
});
