const api = require('./api');

const modes = [
  { id: 'monthly', label: '包月', unit: '月', periodMonths: 1 },
  { id: 'yearly', label: '包年', unit: '年', periodMonths: 12 },
  { id: 'hourly', label: '按小时' },
  { id: 'traffic', label: '按流量' }
];

const defaultCategories = [
  { key: 'rental', name: '算力租赁', badge: '可租', description: '1–8 卡灵活租用，支持包月、包年、按小时与按流量试算' },
  { key: 'server', name: '整机出售', badge: '在售', description: '现货/定制 GPU 整机服务器，均可定制双卡四卡（水冷/液冷）' },
  { key: 'gpu', name: '显卡', badge: '在售', description: '专业计算卡、加速模组与工作站显卡' },
  { key: 'memory', name: '内存条', badge: '在售', description: 'DDR5 / DDR4 服务器内存条，可批量询价' },
  { key: 'token', name: 'Token', badge: '待上架', description: 'API 与推理 Token 资源即将开放' },
  { key: 'accessory', name: '配件', badge: '待上架', description: '网络、存储与散热等配套硬件即将开放' }
];

const cardCounts = [1, 2, 3, 4, 5, 6, 7, 8];

function quote(gpu, { cards, billing, hours = 1, trafficGB = 100, trafficRate = 0.8 }) {
  const round = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
  if (billing === 'traffic') {
    return { unitPrice: trafficRate, total: round(trafficRate * trafficGB), unit: 'GB' };
  }
  if (billing === 'hourly') {
    return { unitPrice: gpu.hourly, total: round(gpu.hourly * cards * hours), unit: '小时' };
  }
  const { periodMonths, unit } = modes.find(mode => mode.id === billing);
  const unitPrice = Math.ceil(gpu.monthly8 / 8) * periodMonths;
  const wholeMachine = cards === 8;
  const total = wholeMachine ? gpu.monthly8 * periodMonths : unitPrice * cards;
  return { unitPrice, total: round(total), unit, wholeMachine };
}

function getMarket(content) {
  const records = Array.isArray(content.market) ? content.market : [];
  return {
    records: records.filter(row => row && row.published !== false),
    trafficRate: content.marketSettings && content.marketSettings.trafficRate != null
      ? Number(content.marketSettings.trafficRate) : 0.8
  };
}

function getMarketCatalog(content) {
  const data = content || {};
  const trafficRate = data.marketSettings && data.marketSettings.trafficRate != null
    ? Number(data.marketSettings.trafficRate) : 0.8;
  const categories = data.marketCatalog && Array.isArray(data.marketCatalog.categories) && data.marketCatalog.categories.length
    ? data.marketCatalog.categories
    : defaultCategories;
  const rawItems = data.marketCatalog && Array.isArray(data.marketCatalog.items) && data.marketCatalog.items.length
    ? data.marketCatalog.items
    : (Array.isArray(data.market) ? data.market.map(row => Object.assign({}, row, {
      category: 'rental',
      model: row.name,
      priceMode: 'fixed',
      price: row.monthly8,
      priceUnit: '元/8卡·月'
    })) : []);

  const items = rawItems
    .filter(row => row && row.published !== false)
    .map(row => Object.assign({}, row, {
      imageUrl: row.imageUrl ? api.assetUrl(row.imageUrl) : '',
      posters: Array.isArray(row.posters)
        ? row.posters.map(p => Object.assign({}, p, {
          thumb: p.thumb ? api.assetUrl(p.thumb) : '',
          full: p.full ? api.assetUrl(p.full) : (p.thumb ? api.assetUrl(p.thumb) : '')
        }))
        : []
    }));

  return { categories, items, trafficRate };
}

function money(value) {
  const [whole, cents] = Number(value).toFixed(2).split('.');
  const fraction = cents.replace(/0+$/, '');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (fraction ? '.' + fraction : '');
}

function formatYuan(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  if (num >= 10000) {
    const wan = Math.round((num / 10000 + Number.EPSILON) * 100) / 100;
    return money(wan) + '万';
  }
  return money(num);
}

module.exports = { modes, defaultCategories, cardCounts, quote, getMarket, getMarketCatalog, money, formatYuan };
