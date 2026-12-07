// Read-only local preview: serves repository seed content, never a database.
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';

const readSeed = async name => JSON.parse(await readFile(new URL(`../../website/src/main/resources/${name}`, import.meta.url), 'utf8'));
const [base, cms, market, marketCatalog] = await Promise.all([
  readSeed('seed-content.json'),
  readSeed('seed-cms.json'),
  readSeed('seed-market.json'),
  readSeed('seed-market-catalog.json')
]);

const categories = [
  { key: 'rental', name: '算力租赁', badge: '可租', description: '1–8 卡灵活租用，支持包月、包年、按小时与按流量试算' },
  { key: 'server', name: '整机出售', badge: '在售', description: '现货/定制 GPU 整机服务器，均可定制双卡四卡（水冷/液冷）' },
  { key: 'gpu', name: '显卡', badge: '在售', description: '专业计算卡、加速模组与工作站显卡' },
  { key: 'memory', name: '内存条', badge: '在售', description: 'DDR5 / DDR4 服务器内存条，可批量询价' },
  { key: 'token', name: 'Token', badge: '待上架', description: 'API 与推理 Token 资源即将开放' },
  { key: 'accessory', name: '配件', badge: '待上架', description: '网络、存储与散热等配套硬件即将开放' }
];

const rentalMeta = marketCatalog.rentalMeta || {};
const rentalItems = market.market.map(gpu => ({
  ...gpu,
  ...(rentalMeta[gpu.id] || {}),
  category: 'rental',
  model: gpu.name,
  priceMode: 'fixed',
  price: gpu.monthly8,
  priceUnit: '元/8卡·月'
}));
const allCatalogItems = [...rentalItems, ...(marketCatalog.items || [])];

const content = {
  ...base,
  market: rentalItems,
  marketCatalog: { categories, items: allCatalogItems },
  marketSettings: { ...market.settings, version: 1 },
  pages: cms.pages,
  settings: { ...base.settings, version: 0 }
};
for (const key of ['categories', 'brands', 'certificates', 'carousels', 'productCarousels', 'abouts', 'businesses', 'basicInformation']) {
  content[key] = (cms.catalog[key] || []).map((item, index) => ({ id: index + 1, published: item.enabled !== false, ...item }));
}
content.products = content.products.map(item => ({ detailImages: [], coverImage: '', brand: '', published: true, ...item }));

function buildDemoPriceHistory(url) {
  const params = new URL(url, 'http://127.0.0.1:5173').searchParams;
  const keyword = (params.get('keyword') || '').trim().toLowerCase().replace(/\s+/g, '');
  const itemId = (params.get('itemId') || '').trim();
  const cat = (params.get('category') || '').trim();

  const matched = allCatalogItems.filter(it => {
    if (cat && it.category !== cat) return false;
    if (itemId) return it.id === itemId;
    if (!keyword) return false;
    const bag = `${it.id} ${it.name} ${it.model || ''} ${it.brand} ${(it.aliases || []).join(' ')}`.toLowerCase().replace(/\s+/g, '');
    return bag.includes(keyword);
  });

  const series = matched.slice(0, 8).map(it => {
    const isRental = it.category === 'rental';
    const price = isRental ? it.monthly8 : (it.priceMode === 'fixed' ? it.price : null);
    const unit = it.priceUnit || (isRental ? '元/8卡·月' : '元');
    const date = it.priceDate || '2026-12-07';
    return {
      itemId: it.id,
      category: it.category,
      name: it.name,
      brand: it.brand,
      memory: it.memory,
      metric: isRental ? 'monthly8' : 'sale',
      metricLabel: isRental ? '八卡包月' : '挂牌报价',
      basis: 'site',
      unit,
      currentQuote: { priceMode: it.priceMode, price, unit, priceDate: date },
      points: [{ date, price, priceStatus: price != null ? 'fixed' : 'unquoted', unit, source: 'site', label: '本站报价', note: '挂牌基准价' }]
    };
  });
  return { from: '2026-09-09', to: '2026-12-07', matchedCount: matched.length, truncated: matched.length > 8, series };
}

const server = await createServer({
  mode: 'demo',
  server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy: {} },
  plugins: [{
    name: 'read-only-local-preview',
    configureServer(vite) {
      vite.middlewares.use((request, response, next) => {
        if (!request.url.startsWith('/api/')) return next();
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.setHeader('Cache-Control', 'no-store');
        const path = request.url.split('?')[0];
        if (request.method === 'GET' && path === '/api/public/content') {
          return response.end(JSON.stringify({ code: 0, data: content }));
        }
        if (request.method === 'GET' && path === '/api/public/market/price-history') {
          return response.end(JSON.stringify({ code: 0, data: buildDemoPriceHistory(request.url) }));
        }
        response.statusCode = 503;
        response.end(JSON.stringify({ code: 503, message: '当前为本地预览，仅支持展示与试算，不保存咨询或后台数据。' }));
      });
    }
  }]
});
await server.listen();
server.printUrls();
console.log('算力市场：http://127.0.0.1:5173/#/market（只读本地预览）');
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { await server.close(); process.exit(0); });
