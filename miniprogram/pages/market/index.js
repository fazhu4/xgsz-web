const { modes, cardCounts, defaultCategories, quote, getMarketCatalog, money, formatYuan } = require('../../utils/market');

const hotKeywords = ['5090', 'H20', 'PRO 6000', 'V100', 'DDR5'];
const allSorts = [
  { id: 'default', label: '综合' },
  { id: 'asc', label: '价格升序' },
  { id: 'desc', label: '价格降序' },
  { id: 'memory', label: '显存优先' }
];
const catLabels = {
  rental: '算力租赁',
  server: '整机出售',
  gpu: '显卡',
  memory: '内存条',
  token: 'Token',
  accessory: '配件'
};

function matchesKeyword(item, rawKeyword) {
  const kw = String(rawKeyword || '').trim().toLowerCase().replace(/\s+/g, '');
  if (!kw) return true;
  const aliases = Array.isArray(item.aliases) ? item.aliases.join(' ') : '';
  const specs = item.specs ? Object.values(item.specs).join(' ') : '';
  const bag = [
    item.name,
    item.model || '',
    item.brand || '',
    item.series || '',
    item.use || '',
    item.memory ? item.memory + 'GB ' + item.memory + 'G' : '',
    aliases,
    specs,
    item.id
  ].join(' ');
  return bag.toLowerCase().replace(/\s+/g, '').includes(kw);
}

function numericSortPrice(item, calcOpts) {
  if (item.category === 'rental') return quote(item, calcOpts).total;
  if (item.priceMode === 'fixed' && item.price != null) return Number(item.price);
  if (item.priceMode === 'range' && item.minPrice != null) return Number(item.minPrice);
  return null;
}

function formatMarketRow(item, opts) {
  const isRental = item.category === 'rental';
  if (isRental) {
    const mode = modes.find(m => m.id === opts.billing) || modes[0];
    const q = quote(item, {
      cards: opts.cards,
      billing: opts.billing,
      trafficRate: opts.trafficRate
    });
    const isTraffic = opts.billing === 'traffic';
    const isHourly = opts.billing === 'hourly';
    const displayNum = isTraffic ? q.unitPrice : isHourly ? Math.round((q.unitPrice * opts.cards + Number.EPSILON) * 100) / 100 : q.total;
    const footerNote = isTraffic
      ? '按实际出网 GB 计费，不含 GPU 租用费'
      : q.wholeMachine
        ? '八卡整机固定报价 · 折算单卡 ¥' + money(Math.ceil(item.monthly8 / 8)) + '/月'
        : '单卡 ¥' + money(q.unitPrice) + ' / ' + mode.unit;
    const tags = ['算力租赁', item.series || '', item.memory ? item.memory + ' GB' : '', '1–8 卡可选']
      .filter(Boolean)
      .slice(0, 4);

    const specPairs = [
      { k: '芯片品牌', v: item.brand || 'NVIDIA' },
      { k: '单卡显存', v: (item.memory || 0) + ' GB' },
      { k: '当前规模', v: opts.cards + '卡(' + (Number(item.memory || 0) * opts.cards) + 'G)' },
      { k: '八卡包月', v: '¥' + money(item.monthly8) }
    ];

    return {
      id: item.id,
      category: item.category,
      isRental: true,
      name: item.name,
      brand: item.brand || '',
      memory: item.memory || 0,
      priceDate: item.priceDate || '',
      imageUrl: item.imageUrl || '',
      badgeText: '可租',
      badgeKind: 'rental',
      stockText: '',
      tags,
      specPairs,
      priceLabel: isTraffic ? '公网出网单价' : opts.cards + ' 卡' + mode.label + '报价',
      pricePrefix: '¥',
      priceValue: money(displayNum),
      priceSuffix: '/ ' + mode.unit,
      exactPriceLine: item.brand + ' · ' + opts.cards + ' 卡合计 ' + (Number(item.memory || 0) * opts.cards) + ' GB 显存',
      isUnquoted: false,
      useLine: item.use || '支持 1–8 卡灵活配置',
      footerNote,
      tileText: item.name,
      tileSub: (item.memory ? item.memory + 'G · ' : '') + opts.cards + '卡'
    };
  }

  const unquoted = item.priceMode === 'unquoted' || (item.priceMode === 'fixed' && item.price == null);
  const unitText = String(item.priceUnit || '元').replace(/^元\//, '');
  let pricePrefix = '';
  let priceValue = '暂无报价';
  let priceSuffix = '支持询价';
  let exactPriceLine = '';

  if (item.priceMode === 'fixed' && item.price != null) {
    pricePrefix = '¥';
    priceValue = formatYuan(item.price);
    priceSuffix = '/ ' + unitText;
    if (Number(item.price) >= 10000) {
      exactPriceLine = '挂牌参考 ¥' + money(item.price) + ' / ' + unitText;
    }
  } else if (item.priceMode === 'range' && item.minPrice != null && item.maxPrice != null) {
    pricePrefix = '¥';
    priceValue = formatYuan(item.minPrice) + '–' + formatYuan(item.maxPrice);
    priceSuffix = '/ ' + unitText;
  }

  const tags = [
    catLabels[item.category] || '硬件',
    item.series || '',
    item.memory ? item.memory + 'G' : '',
    item.specs && item.specs.warranty ? item.specs.warranty : '',
    item.category === 'server' ? '支持水冷定制' : ''
  ].filter(Boolean).slice(0, 4);

  const footerNote = item.category === 'server'
    ? '均可定制双卡/四卡（水冷/液冷）'
    : ((item.specs && (item.specs.brands || item.specs.formFactor)) || '支持批量采购询价');

  const sp = item.specs || {};
  let specPairs = [];
  if (item.category === 'server') {
    specPairs = [
      { k: '系统内存', v: sp.systemMemory || '按需选配' },
      { k: '机头平台', v: sp.chassis || item.brand || '—' },
      { k: '单卡显存', v: item.memory ? item.memory + ' GB' : '—' },
      { k: '维保定制', v: (sp.warranty || '三年维保') + ' · 可水冷' }
    ];
  } else if (item.category === 'memory') {
    specPairs = [
      { k: '内存代际', v: sp.ddr || item.series || 'DDR' },
      { k: '单条容量', v: sp.capacity || (item.memory ? item.memory + 'G' : '—') },
      { k: '频率速率', v: sp.speed || '—' },
      { k: '可选品牌', v: sp.brands || item.brand || '—' }
    ];
  } else {
    specPairs = [
      { k: '品牌架构', v: item.brand || 'NVIDIA' },
      { k: '显存容量', v: sp.vram || (item.memory ? item.memory + 'G' : '—') },
      { k: '产品形态', v: sp.formFactor || item.series || '单卡' },
      { k: '产品系列', v: item.series || '专业计算卡' }
    ];
  }

  return {
    id: item.id,
    category: item.category,
    isRental: false,
    name: item.name,
    brand: item.brand || '',
    memory: item.memory || 0,
    priceDate: item.priceDate || '',
    imageUrl: item.imageUrl || '',
    badgeText: unquoted ? '暂无报价' : '在售',
    badgeKind: unquoted ? 'unquoted' : 'sale',
    stockText: item.stockQty != null ? '库存 ' + item.stockQty + ' ' + (item.stockUnit || '台') : '',
    tags,
    specPairs,
    priceLabel: unquoted ? '当前状态' : '挂牌参考价',
    pricePrefix,
    priceValue,
    priceSuffix,
    exactPriceLine,
    isUnquoted: unquoted,
    useLine: item.use || '配置与交付周期请咨询确认',
    footerNote,
    tileText: item.model || item.name,
    tileSub: item.memory ? item.memory + 'G' : (item.series || catLabels[item.category] || '硬件')
  };
}

Page({
  data: {
    loading: true,
    error: '',
    categories: [],
    category: 'rental',
    activeCategoryName: '算力租赁',
    activeCategoryDesc: '',
    rows: [],
    posterRows: [],
    plainRows: [],
    splitByMedia: false,
    isMixedSort: false,
    otherCatHits: [],
    emptyState: 'none',
    keyword: '',
    hotKeywords,
    billing: 'monthly',
    billingLabel: '包月',
    cards: 8,
    brandIndex: 0,
    memoryIndex: 0,
    sortIndex: 0,
    showFilters: false,
    activeFilterCount: 0,
    catalogCount: 0,
    brands: ['全部'],
    memories: ['全部'],
    modes,
    cardCounts,
    sorts: allSorts
  },

  onShow() {
    this.load();
  },

  onPullDownRefresh() {
    this.load(true).finally(() => wx.stopPullDownRefresh());
  },

  load(force) {
    this.setData({ loading: true, error: '' });
    return getApp().loadContent(Boolean(force)).then((content) => {
      const catalog = getMarketCatalog(content);
      this.catalogCategories = catalog.categories || defaultCategories;
      this.catalogItems = catalog.items || [];
      this.trafficRate = catalog.trafficRate;
      this.applyFilters();
      this.setData({ loading: false });
    }).catch((err) => {
      this.setData({
        loading: false,
        error: (err && err.message) || '算力市场加载失败，请稍后重试。'
      });
    });
  },

  applyFilters() {
    const allCats = this.catalogCategories || defaultCategories;
    const allItems = this.catalogItems || [];
    const trafficRate = this.trafficRate != null ? this.trafficRate : 0.8;
    const activeKey = allCats.some(c => c.key === this.data.category) ? this.data.category : (allCats[0] ? allCats[0].key : 'rental');
    const kw = String(this.data.keyword || '').trim();
    const isRental = activeKey === 'rental';

    const catStats = allCats.map((cat) => {
      const list = allItems.filter(item => item.category === cat.key);
      const matchCount = kw ? list.filter(item => matchesKeyword(item, kw)).length : list.length;
      return Object.assign({}, cat, {
        totalCount: list.length,
        matchCount,
        countText: kw ? String(matchCount) : String(list.length)
      });
    });

    const catItems = allItems.filter(item => item.category === activeKey);
    const brands = ['全部', ...Array.from(new Set(catItems.map(item => item.brand).filter(Boolean)))];
    const brandIndex = this.data.brandIndex < brands.length ? this.data.brandIndex : 0;
    const brand = brands[brandIndex] || '全部';

    const memoryNums = Array.from(new Set(catItems.map(item => item.memory).filter(Boolean))).sort((a, b) => a - b);
    const memories = ['全部', ...memoryNums.map(m => m + ' GB')];
    const memoryIndex = isRental && this.data.memoryIndex < memories.length ? this.data.memoryIndex : 0;
    const memory = memories[memoryIndex] || '全部';

    const sortOptions = isRental ? allSorts : allSorts.slice(0, 3);
    const sortIndex = this.data.sortIndex < sortOptions.length ? this.data.sortIndex : 0;
    const sort = (sortOptions[sortIndex] || sortOptions[0]).id;

    const filtered = catItems.filter((item) => {
      const brandOk = brand === '全部' || item.brand === brand;
      const memOk = !isRental || memory === '全部' || (item.memory + ' GB') === memory;
      return brandOk && memOk && matchesKeyword(item, kw);
    });

    const calcOpts = { cards: this.data.cards, billing: this.data.billing, trafficRate };
    if (sort === 'memory') {
      filtered.sort((a, b) => (Number(b.memory) || 0) - (Number(a.memory) || 0));
    } else if (sort === 'asc' || sort === 'desc') {
      const dir = sort === 'asc' ? 1 : -1;
      filtered.sort((a, b) => {
        const pa = numericSortPrice(a, calcOpts);
        const pb = numericSortPrice(b, calcOpts);
        if (pa === null && pb === null) return 0;
        if (pa === null) return 1;
        if (pb === null) return -1;
        return (pa - pb) * dir;
      });
    }

    const rows = filtered.map(item => formatMarketRow(item, calcOpts));
    const posterRows = sort === 'default' ? rows.filter(r => r.imageUrl) : [];
    const plainRows = sort === 'default' ? rows.filter(r => !r.imageUrl) : [];
    const splitByMedia = sort === 'default' && posterRows.length > 0 && plainRows.length > 0;
    const isMixedSort = !splitByMedia && rows.some(r => r.imageUrl) && rows.some(r => !r.imageUrl);
    const modeObj = modes.find(m => m.id === this.data.billing) || modes[0];
    const activeCatObj = catStats.find(c => c.key === activeKey) || { name: '算力市场', description: '' };
    const activeFilterCount = (brandIndex > 0 ? 1 : 0) + (isRental && memoryIndex > 0 ? 1 : 0);

    let emptyState = 'none';
    if (!rows.length) {
      emptyState = catItems.length === 0 && !kw ? 'reserved' : 'no-match';
    }
    const otherCatHits = !rows.length && kw
      ? catStats.filter(c => c.key !== activeKey && c.matchCount > 0)
      : [];

    this.setData({
      categories: catStats,
      category: activeKey,
      activeCategoryName: activeCatObj.name,
      activeCategoryDesc: activeCatObj.description || '',
      brands,
      brandIndex,
      memories,
      memoryIndex,
      sorts: sortOptions,
      sortIndex,
      rows,
      posterRows,
      plainRows,
      splitByMedia,
      isMixedSort,
      otherCatHits,
      emptyState,
      catalogCount: catItems.length,
      activeFilterCount,
      billingLabel: modeObj.label
    });
  },

  selectCategory(e) {
    const key = e.currentTarget.dataset.key;
    if (!key || key === this.data.category) return;
    this.setData({
      category: key,
      brandIndex: 0,
      memoryIndex: 0,
      sortIndex: 0,
      showFilters: false
    }, () => this.applyFilters());
  },

  jumpCategory(e) {
    const key = e.currentTarget.dataset.key;
    if (!key) return;
    this.setData({
      category: key,
      brandIndex: 0,
      memoryIndex: 0,
      sortIndex: 0,
      showFilters: false
    }, () => this.applyFilters());
  },

  search(e) {
    this.setData({ keyword: (e && e.detail && e.detail.value) || '' }, () => this.applyFilters());
  },

  clearKeyword() {
    this.setData({ keyword: '' }, () => this.applyFilters());
  },

  tapHotTag(e) {
    const tag = e.currentTarget.dataset.tag || '';
    this.setData({ keyword: tag }, () => this.applyFilters());
  },

  selectBrand(e) {
    const idx = Number(e.currentTarget.dataset.index || 0);
    this.setData({ brandIndex: idx }, () => this.applyFilters());
  },

  selectMemory(e) {
    const idx = Number(e.currentTarget.dataset.index || 0);
    this.setData({ memoryIndex: idx }, () => this.applyFilters());
  },

  selectSort(e) {
    const idx = Number(e.currentTarget.dataset.index || 0);
    this.setData({ sortIndex: idx }, () => this.applyFilters());
  },

  selectCards(e) {
    const count = Number(e.currentTarget.dataset.count || 1);
    this.setData({ cards: count }, () => this.applyFilters());
  },

  setBilling(e) {
    const id = e.currentTarget.dataset.id || 'monthly';
    this.setData({ billing: id }, () => this.applyFilters());
  },

  toggleFilters() {
    this.setData({ showFilters: !this.data.showFilters });
  },

  clearFilters() {
    this.setData({
      keyword: '',
      brandIndex: 0,
      memoryIndex: 0,
      sortIndex: 0
    }, () => this.applyFilters());
  },

  openGpu(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    const isRental = this.data.category === 'rental';
    const url = isRental
      ? '/pages/market-detail/index?id=' + encodeURIComponent(id) + '&cards=' + this.data.cards + '&billing=' + this.data.billing
      : '/pages/market-detail/index?id=' + encodeURIComponent(id);
    wx.navigateTo({ url });
  },

  openInquiry() {
    const intent = encodeURIComponent(this.data.activeCategoryName + '采购与定制咨询');
    wx.navigateTo({ url: '/pages/inquiry/index?intent=' + intent });
  },

  onShareAppMessage() {
    return {
      title: '芯光智数 · 算力租赁与硬件采购市场',
      path: '/pages/market/index'
    };
  }
});
