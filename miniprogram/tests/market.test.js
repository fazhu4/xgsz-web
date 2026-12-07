const assert = require('node:assert/strict');
const test = require('node:test');
const seed = require('../../website/src/main/resources/seed-market.json');

test('小程序和官网对全部型号、卡数及计费方式使用同一报价口径', async () => {
  const mini = require('../utils/market');
  const web = await import('../../frontend/src/market-pricing.js');
  assert.deepEqual(mini.modes.map(mode => mode.id), Object.keys(web.billingModes));
  for (const gpu of seed.market) {
    for (let cards = 1; cards <= 8; cards++) {
      for (const mode of mini.modes) {
        const options = {cards, billing: mode.id, hours: 3, trafficGB: 123, trafficRate: 0.81};
        const expected = web.quoteGpu(gpu, options);
        const actual = mini.quote(gpu, options);
        assert.deepEqual([actual.total, actual.unitPrice], [expected.total, expected.unitPrice]);
      }
    }
  }
});

test('小程序和官网对分类、万元格式化及商品目录解析保持一致', async () => {
  const mini = require('../utils/market');
  const web = await import('../../frontend/src/market-pricing.js');
  const config = require('../config');

  assert.deepEqual(
    mini.defaultCategories.map(c => c.key),
    web.marketCategories.map(c => c.key)
  );

  for (const val of [913, 9800, 10000, 43500, 278000, null, undefined]) {
    assert.equal(mini.formatYuan(val), web.formatDisplayYuan(val));
  }

  const catalog = mini.getMarketCatalog({
    marketSettings: { trafficRate: 0.9 },
    marketCatalog: {
      categories: mini.defaultCategories,
      items: [
        {
          id: 'srv-5090',
          category: 'server',
          name: '8卡 5090 服务器',
          priceMode: 'fixed',
          price: 278000,
          published: true,
          imageUrl: '/assets/posters/poster-5090-8x-thumb.jpg',
          posters: [{ thumb: '/assets/posters/poster-5090-8x-thumb.jpg', full: '/assets/posters/poster-5090-8x-full.jpg', label: '海报' }]
        },
        {
          id: 'hidden-item',
          category: 'gpu',
          name: 'Hidden',
          published: false
        }
      ]
    }
  });

  assert.equal(catalog.trafficRate, 0.9);
  assert.equal(catalog.items.length, 1);
  assert.equal(catalog.items[0].imageUrl, config.baseUrl + '/assets/posters/poster-5090-8x-thumb.jpg');
  assert.equal(catalog.items[0].posters[0].full, config.baseUrl + '/assets/posters/poster-5090-8x-full.jpg');

  const fallback = mini.getMarketCatalog({ market: seed.market });
  assert.equal(fallback.items.length, seed.market.length);
  assert.equal(fallback.items[0].category, 'rental');
});
