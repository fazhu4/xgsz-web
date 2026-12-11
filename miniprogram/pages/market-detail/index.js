const { modes, cardCounts, quote, getMarketCatalog, money, formatYuan } = require('../../utils/market');

const SPEC_LABELS = {
  systemMemory: '系统内存',
  chassis: '机头 / 平台',
  warranty: '维保服务',
  customizable: '定制能力',
  formFactor: '形态',
  vram: '单卡显存',
  ddr: '内存代际',
  capacity: '单条容量',
  speed: '频率速率',
  brands: '可选品牌'
};

const CAT_NAMES = {
  rental: '算力租赁',
  server: '整机出售',
  gpu: '显卡',
  memory: '内存条',
  token: 'Token',
  accessory: '配件'
};

function buildSpecRows(item) {
  if (!item) return [];
  if (item.category === 'rental') {
    return [
      { label: '所属系列', value: item.series || '算力租赁' },
      { label: '单卡显存', value: item.memory ? item.memory + ' GB' : '—' },
      { label: '芯片品牌', value: item.brand || '—' },
      { label: '计费模式', value: '包月 / 包年 / 按小时 / 按流量' },
      { label: '计价规则', value: '8 卡整机价 / 1–7 卡单卡累加' },
      { label: '报价日期', value: item.priceDate || '实时参考' }
    ];
  }

  const rows = [
    { label: '所属分类', value: CAT_NAMES[item.category] || '硬件产品' },
    { label: '品牌 / 平台', value: item.brand || '—' }
  ];
  const specs = item.specs || {};
  const hasCapOrVram = Boolean((specs.capacity !== undefined && String(specs.capacity).trim() !== '') || (specs.vram !== undefined && String(specs.vram).trim() !== ''));
  if (item.series) rows.push({ label: '产品系列', value: item.series });
  if (item.memory && !(item.category !== 'server' && hasCapOrVram)) {
    const capLabel = item.category === 'memory' ? '单条容量' : item.category === 'server' ? '单卡显存' : '显存容量';
    rows.push({ label: capLabel, value: item.memory + ' GB' });
  }
  if (item.stockQty != null) rows.push({ label: '当前库存', value: item.stockQty + ' ' + (item.stockUnit || '台') });
  if (item.priceDate) rows.push({ label: '报价日期', value: item.priceDate });

  Object.keys(SPEC_LABELS).forEach((key) => {
    if (specs[key] !== undefined && specs[key] !== null && String(specs[key]).trim() !== '') {
      rows.push({ label: SPEC_LABELS[key], value: String(specs[key]) });
    }
  });
  Object.keys(specs).forEach((key) => {
    if (!SPEC_LABELS[key] && specs[key] !== undefined && specs[key] !== null && String(specs[key]).trim() !== '') {
      rows.push({ label: key, value: String(specs[key]) });
    }
  });
  return rows;
}

Page({
  data: {
    loading: true,
    error: '',
    gpu: null,
    isRental: true,
    categoryName: '算力租赁',
    badgeText: '可租',
    badgeKind: 'rental',
    stockText: '',
    specRows: [],
    posterCurrent: 0,
    modes,
    cardCounts,
    cards: 8,
    billing: 'monthly',
    hours: 1,
    trafficGB: 100,
    saleQty: 1,
    customCooling: false,
    pricePrefix: '¥',
    priceMain: '—',
    priceUnit: '',
    priceNote: '',
    estimateTitle: '',
    estimateValue: '',
    estimateSub: ''
  },

  onLoad(options) {
    const query = options || {};
    this.gpuId = decodeURIComponent(query.id || '');
    const rawCards = Number(query.cards);
    const cards = Number.isInteger(rawCards) && rawCards >= 1 && rawCards <= 8 ? rawCards : 8;
    const billing = modes.some(m => m.id === query.billing) ? query.billing : 'monthly';
    this.setData({ cards, billing });
    this.load();
  },

  onPullDownRefresh() {
    this.load(true).finally(() => wx.stopPullDownRefresh());
  },

  load(force) {
    this.setData({ loading: true, error: '' });
    return getApp().loadContent(Boolean(force)).then((content) => {
      const catalog = getMarketCatalog(content);
      this.trafficRate = catalog.trafficRate != null ? catalog.trafficRate : 0.8;
      const item = catalog.items.find(row => row.id === this.gpuId) || null;
      if (!item) {
        this.setData({ loading: false, gpu: null, error: '未找到对应商品或已下架。' });
        return;
      }

      const isRental = item.category === 'rental';
      const unquoted = !isRental && (item.priceMode === 'unquoted' || (item.priceMode === 'fixed' && item.price == null));
      wx.setNavigationBarTitle({ title: item.name || '商品详情' });

      this.setData({
        loading: false,
        gpu: item,
        isRental,
        categoryName: CAT_NAMES[item.category] || '硬件产品',
        badgeText: isRental ? '可租' : unquoted ? '暂无报价' : '在售',
        badgeKind: isRental ? 'rental' : unquoted ? 'unquoted' : 'sale',
        stockText: item.stockQty != null ? '库存 ' + item.stockQty + ' ' + (item.stockUnit || '台') : '',
        specRows: buildSpecRows(item),
        posterCurrent: 0
      }, () => this.recalc());
    }).catch((err) => {
      this.setData({
        loading: false,
        error: (err && err.message) || '商品详情加载失败，请稍后重试。'
      });
    });
  },

  recalc() {
    const item = this.data.gpu;
    if (!item) return;

    if (item.category === 'rental') {
      const mode = modes.find(m => m.id === this.data.billing) || modes[0];
      const q = quote(item, {
        cards: this.data.cards,
        billing: this.data.billing,
        hours: this.data.hours,
        trafficGB: this.data.trafficGB,
        trafficRate: this.trafficRate != null ? this.trafficRate : 0.8
      });
      const isTraffic = this.data.billing === 'traffic';
      const isHourly = this.data.billing === 'hourly';
      const unitLine = isTraffic
        ? '按公网出网流量 ¥' + money(q.unitPrice) + ' / GB 估算'
        : isHourly
          ? '单卡 ¥' + money(q.unitPrice) + ' / 小时 · 预计 ' + this.data.hours + ' 小时'
          : q.wholeMachine
            ? '8 卡整机固定报价 · 折算单卡 ¥' + money(Math.ceil(item.monthly8 / 8)) + '/月'
            : '单卡 ¥' + money(q.unitPrice) + ' / ' + mode.unit;

      this.setData({
        pricePrefix: '¥',
        priceMain: money(q.total),
        priceUnit: isTraffic ? '约 ' + this.data.trafficGB + ' GB' : '/ ' + (mode.unit || q.unit),
        priceNote: item.rentalNote ? (unitLine + ' · ' + item.rentalNote) : unitLine,
        estimateTitle: isTraffic ? '流量预估费用' : this.data.cards + ' 卡' + mode.label + '总计',
        estimateValue: '¥' + money(q.total),
        estimateSub: unitLine
      });
      return;
    }

    const qty = Math.max(1, Number(this.data.saleQty) || 1);
    const unitText = String(item.priceUnit || '元').replace(/^元\//, '');
    if (item.priceMode === 'fixed' && item.price != null) {
      const total = Number(item.price) * qty;
      const single = Number(item.price);
      this.setData({
        pricePrefix: '¥',
        priceMain: formatYuan(single),
        priceUnit: '/ ' + unitText,
        priceNote: single >= 10000 ? '挂牌参考 ¥' + money(single) + ' / ' + unitText : '现货/定制挂牌参考价',
        estimateTitle: qty + ' ' + unitText + '参考总价',
        estimateValue: '¥' + money(total),
        estimateSub: item.category === 'server' && this.data.customCooling
          ? '含「双卡/四卡水冷/液冷」定制意向，具体以顾问方案为准'
          : '正式成交价、物流及货期以顾问确认为准'
      });
      return;
    }

    if (item.priceMode === 'range' && item.minPrice != null && item.maxPrice != null) {
      this.setData({
        pricePrefix: '¥',
        priceMain: formatYuan(item.minPrice) + '–' + formatYuan(item.maxPrice),
        priceUnit: '/ ' + unitText,
        priceNote: '配置差异影响最终价格，支持按需核价',
        estimateTitle: qty + ' ' + unitText + '参考区间',
        estimateValue: '¥' + money(Number(item.minPrice) * qty) + ' – ¥' + money(Number(item.maxPrice) * qty),
        estimateSub: '提交配置后顾问将按目标型号与数量提供精准报价'
      });
      return;
    }

    this.setData({
      pricePrefix: '',
      priceMain: '暂无报价',
      priceUnit: '支持询价',
      priceNote: '该型号当前按实单与交期核价',
      estimateTitle: '核价数量',
      estimateValue: qty + ' ' + unitText,
      estimateSub: '提交咨询后由专属顾问提供实时货期与报价'
    });
  },

  onPosterChange(e) {
    this.setData({ posterCurrent: Number((e && e.detail && e.detail.current) || 0) });
  },

  previewPoster(e) {
    const item = this.data.gpu;
    if (!item || !Array.isArray(item.posters) || !item.posters.length) return;
    const idx = Number((e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.index) || 0);
    const urls = item.posters.map(p => p.full || p.thumb).filter(Boolean);
    if (!urls.length) return;
    wx.previewImage({
      current: urls[idx] || urls[0],
      urls
    });
  },

  setBilling(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    this.setData({ billing: id }, () => this.recalc());
  },

  selectCards(e) {
    const cards = Number(e.currentTarget.dataset.count || 1);
    this.setData({ cards }, () => this.recalc());
  },

  stepHours(e) {
    const delta = Number(e.currentTarget.dataset.delta || 0);
    const hours = Math.max(1, Math.min(720, Number(this.data.hours) + delta));
    this.setData({ hours }, () => this.recalc());
  },

  stepTraffic(e) {
    const delta = Number(e.currentTarget.dataset.delta || 0);
    const trafficGB = Math.max(10, Math.min(100000, Number(this.data.trafficGB) + delta));
    this.setData({ trafficGB }, () => this.recalc());
  },

  stepSaleQty(e) {
    const delta = Number(e.currentTarget.dataset.delta || 0);
    const saleQty = Math.max(1, Math.min(999, Number(this.data.saleQty) + delta));
    this.setData({ saleQty }, () => this.recalc());
  },

  inputSaleQty(e) {
    const parsed = parseInt(String((e && e.detail && e.detail.value) || '1'), 10);
    const saleQty = Number.isFinite(parsed) ? Math.max(1, Math.min(999, parsed)) : 1;
    this.setData({ saleQty }, () => this.recalc());
  },

  toggleCustomCooling() {
    this.setData({ customCooling: !this.data.customCooling }, () => this.recalc());
  },

  configuration() {
    const item = this.data.gpu;
    if (!item) return '';

    if (item.category === 'rental') {
      const mode = modes.find(m => m.id === this.data.billing) || modes[0];
      const q = quote(item, {
        cards: this.data.cards,
        billing: this.data.billing,
        hours: this.data.hours,
        trafficGB: this.data.trafficGB,
        trafficRate: this.trafficRate != null ? this.trafficRate : 0.8
      });
      const usage = this.data.billing === 'hourly'
        ? this.data.hours + ' 小时'
        : this.data.billing === 'traffic'
          ? this.data.trafficGB + ' GB 公网出网流量（不含 GPU 租用费）'
          : '1 ' + mode.unit;
      return [
        '【算力服务器租赁咨询】',
        '设备型号：' + item.brand + ' ' + item.name + '（单卡 ' + item.memory + ' GB）',
        '配置规模：' + this.data.cards + ' 卡（合计显存 ' + (Number(item.memory || 0) * this.data.cards) + ' GB）',
        '计费方式：' + mode.label + ' · ' + usage,
        '预估费用：¥' + money(q.total) + (mode.unit && this.data.billing !== 'traffic' && this.data.billing !== 'hourly' ? ' / ' + mode.unit : ''),
        '最终整机配置与报价以顾问确认为准。'
      ].join('\n');
    }

    const qty = Math.max(1, Number(this.data.saleQty) || 1);
    const unitText = String(item.priceUnit || '元').replace(/^元\//, '');
    let priceLine = '暂无公开报价（需按实时库存/交期核价）';
    if (item.priceMode === 'fixed' && item.price != null) {
      priceLine = '¥' + money(item.price) + ' / ' + unitText + '（参考总价 ¥' + money(Number(item.price) * qty) + '）';
    } else if (item.priceMode === 'range' && item.minPrice != null && item.maxPrice != null) {
      priceLine = '¥' + money(item.minPrice) + '–¥' + money(item.maxPrice) + ' / ' + unitText + '（参考总价区间 ¥' + money(Number(item.minPrice) * qty) + '–¥' + money(Number(item.maxPrice) * qty) + '）';
    }

    const lines = [
      '【硬件采购与方案咨询】',
      '所属分类：' + (CAT_NAMES[item.category] || item.category),
      '商品型号：' + item.brand + ' ' + item.name,
      '采购数量：' + qty + ' ' + unitText,
      '参考报价：' + priceLine
    ];
    if (item.category === 'server') {
      lines.push('定制需求：' + (this.data.customCooling ? '需要定制双卡/四卡（水冷/液冷）' : '标准整机配置（亦可定制双卡/四卡水冷）'));
    }
    if (item.specs && item.specs.warranty) {
      lines.push('维保说明：' + item.specs.warranty);
    }
    lines.push('请顾问联系确认实时库存、交期与正式含税报价。');
    return lines.join('\n');
  },

  openInquiry() {
    if (!this.data.gpu) return;
    const intent = this.data.isRental
      ? '算力租赁：' + this.data.gpu.name + '（' + this.data.cards + ' 卡 · ' + (modes.find(m => m.id === this.data.billing) || modes[0]).label + '）'
      : '硬件采购：' + this.data.gpu.name + ' × ' + this.data.saleQty;
    const message = this.configuration();
    wx.navigateTo({
      url: '/pages/inquiry/index?intent=' + encodeURIComponent(intent) + '&message=' + encodeURIComponent(message)
    });
  },

  goHome() {
    wx.switchTab({ url: '/pages/home/index' });
  },

  onShareAppMessage() {
    const item = this.data.gpu;
    const path = item && item.category === 'rental'
      ? '/pages/market-detail/index?id=' + encodeURIComponent(item.id) + '&cards=' + this.data.cards + '&billing=' + this.data.billing
      : '/pages/market-detail/index?id=' + encodeURIComponent((item && item.id) || this.gpuId || '');
    return {
      title: item ? item.name + ' - 芯光智数算力市场' : '芯光智数 · 算力市场详情',
      path
    };
  }
});
