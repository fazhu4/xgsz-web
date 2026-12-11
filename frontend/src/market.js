import { billingModes, marketCategories, quoteGpu, money, formatDisplayYuan } from './market-pricing.js';
import { api, html } from './content-store.js';

let catalogItems = [];
let categories = marketCategories;
const state = {
  category: 'rental',
  billing: 'monthly',
  cards: 1,
  brand: '全部',
  memory: '全部',
  keyword: '',
  sort: 'default',
  selected: null,
  trafficRate: 0.8,
  hours: 1,
  trafficGB: 100,
  saleQty: 1,
  customCooling: false,
  drawerOpen: false,
  trend: { loading: false, error: '', data: null, activeSeries: 0, activePoint: -1, keyword: '' }
};

let trendSeq = 0;
let modalTrendSeq = 0;
let trendTimer = null;

const chip = `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="11" y="11" width="26" height="26" rx="4"/><rect x="18" y="18" width="12" height="12" rx="1"/><path d="M17 5v6m7-6v6m7-6v6M17 37v6m7-6v6m7-6v6M5 17h6m-6 7h6m-6 7h6m26-14h6m-6 7h6m-6 7h6"/></svg>`;
const searchIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>`;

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

function categoryItems(cat = state.category) {
  return catalogItems.filter(item => item.category === cat);
}

function selectedItem() {
  return categoryItems().find(x => x.id === state.selected) || categoryItems()[0] || null;
}

function matchesKeyword(item, rawKeyword) {
  const kw = String(rawKeyword || '').trim().toLowerCase().replace(/\s+/g, '');
  if (!kw) return true;
  const aliases = Array.isArray(item.aliases) ? item.aliases.join(' ') : '';
  const specs = item.specs ? Object.values(item.specs).join(' ') : '';
  const bag = `${item.name} ${item.model || ''} ${item.brand} ${item.series || ''} ${item.use || ''} ${item.memory ? item.memory + 'GB ' + item.memory + 'G' : ''} ${aliases} ${specs} ${item.id}`;
  return bag.toLowerCase().replace(/\s+/g, '').includes(kw);
}

function filtered() {
  const list = categoryItems().filter(item => {
    const brandOk = state.brand === '全部' || item.brand === state.brand;
    const memOk = state.category !== 'rental' || state.memory === '全部' || `${item.memory} GB` === state.memory;
    return brandOk && memOk && matchesKeyword(item, state.keyword);
  });
  if (state.sort === 'memory') list.sort((a, b) => (Number(b.memory) || 0) - (Number(a.memory) || 0));
  if (['asc', 'desc'].includes(state.sort)) {
    const dir = state.sort === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      const pa = numericSortPrice(a);
      const pb = numericSortPrice(b);
      if (pa === null && pb === null) return 0;
      if (pa === null) return 1;
      if (pb === null) return -1;
      return (pa - pb) * dir;
    });
  }
  return list;
}

function numericSortPrice(item) {
  if (item.category === 'rental') return quoteGpu(item, state).total;
  if (item.priceMode === 'fixed' && item.price != null) return Number(item.price);
  if (item.priceMode === 'range' && item.minPrice != null) return Number(item.minPrice);
  return null;
}

function choices(key, values, label) {
  return `<div class="market-filter-row"><span>${label}</span><div role="group" aria-label="${label}">${values.map(value => `<button type="button" data-market-${key}="${html(value)}" aria-pressed="${state[key] === value}">${html(value)}</button>`).join('')}</div></div>`;
}

export function marketPage({ catalog = [], catalogData = null, settings = {} } = {}) {
  const fallbackRentals = catalog.filter(row => row.published !== false).map(row => ({
    ...row,
    category: 'rental',
    model: row.name,
    priceMode: 'fixed',
    price: row.monthly8,
    priceUnit: '元/8卡·月',
    aliases: row.aliases || [],
    specs: row.specs || {},
    posters: row.posters || []
  }));
  categories = Array.isArray(catalogData?.categories) && catalogData.categories.length ? catalogData.categories : marketCategories;
  catalogItems = (Array.isArray(catalogData?.items) && catalogData.items.length ? catalogData.items : fallbackRentals)
    .filter(row => row.published !== false);

  state.trafficRate = Number(settings.trafficRate ?? 0.8);
  if (!categories.some(c => c.key === state.category)) state.category = categories[0]?.key || 'rental';
  const currentCatItems = categoryItems();
  if (!currentCatItems.some(x => x.id === state.selected)) {
    state.selected = (currentCatItems.find(x => x.imageUrl) || currentCatItems[0])?.id ?? null;
  }
  if (!currentCatItems.some(x => x.brand === state.brand)) state.brand = '全部';
  const memoryOptions = [...new Set(categoryItems('rental').map(gpu => gpu.memory).filter(Boolean))].sort((a, b) => a - b).map(memory => `${memory} GB`);
  if (!memoryOptions.includes(state.memory)) state.memory = '全部';

  return `<main id="main" class="market-page">
    ${import.meta.env.MODE === 'demo' ? '<div class="market-demo-label">本地预览 · 可切换品类、查看价格曲线与试算配置，咨询信息不会保存。</div>' : ''}
    <section class="container market-content" aria-label="算力市场目录">
      <div class="market-top-head">
        <nav class="market-category-tabs" role="tablist" aria-label="商品分类">${categories.map(cat => `<button type="button" role="tab" data-market-category="${html(cat.key)}" aria-selected="${state.category === cat.key}"><span>${html(cat.name)}</span><small data-cat-count="${html(cat.key)}">${categoryItems(cat.key).length}</small></button>`).join('')}</nav>
        <button type="button" class="market-rules-link" data-market-rules>计费与报价规则</button>
      </div>
      <div class="market-filters">
        <div class="market-search">
          <div class="market-search-box">${searchIcon}<input id="market-search" type="search" aria-label="查找型号" placeholder="搜型号或品牌，例如 5090、H20、PRO 6000、DDR5" value="${html(state.keyword)}" autocomplete="off"></div>
          <div class="market-hot-tags" aria-label="热门搜索"><span>价格走势</span>${['5090', 'H20', 'PRO 6000', 'V100', 'DDR5'].map(tag => `<button type="button" data-market-hot="${tag}">${tag}</button>`).join('')}</div>
        </div>
        <div id="market-dynamic-filters">${renderDynamicFilters()}</div>
      </div>
      <div id="market-trend-panel" class="market-trend-host"></div>
      <div class="market-workspace">
        <div class="market-results">
          <div class="market-toolbar"><h2><span id="market-category-title">${html(currentCategoryObj().name)}</span> <span id="market-result-count" role="status" aria-live="polite" aria-atomic="true"></span></h2><label>排序<select id="market-sort"><option value="default">默认推荐</option><option value="asc">价格从低到高</option><option value="desc">价格从高到低</option><option value="memory">显存从大到小</option></select></label></div>
          <div id="market-grid" class="market-grid"></div>
        </div>
      </div>
      <section class="market-help"><div><h2>需要定制整机或大批量采购？</h2><p>支持双卡/四卡水冷定制、国产算力适配及长期集群租赁方案。</p></div><button type="button" data-inquiry="算力与硬件采购咨询">获取定制方案</button></section>
    </section>
    <aside class="market-config market-dock ${state.drawerOpen ? 'is-open' : ''}" aria-label="配置与询价">
      <div class="market-drawer-panel" id="market-drawer-panel" ${state.drawerOpen ? '' : 'hidden'}>
        <div class="market-config-head"><h2 id="market-config-title">我的配置清单</h2><button type="button" class="market-drawer-close" data-market-drawer-close aria-label="收起配置清单">收起 ×</button></div>
        <div id="market-selected"></div>
        <div id="market-config-controls"></div>
        <div id="market-usage"></div>
        <div id="market-drawer-breakdown"></div>
        <div class="market-drawer-actions">
          <button type="button" class="market-copy" data-market-copy>复制配置清单</button>
          <button type="button" class="market-consult" data-market-consult>咨询此配置</button>
        </div>
        <p id="market-feedback" role="status"></p>
      </div>
      <div class="market-dock-bar">
        <div class="container market-dock-inner">
          <div id="market-mobile-selection" class="market-dock-summary"></div>
          <div class="market-dock-right">
            <div id="market-estimate" class="market-dock-estimate" aria-live="polite" aria-atomic="true"></div>
            <div class="market-dock-btns">
              <button type="button" class="market-dock-toggle" data-market-adjust aria-expanded="${state.drawerOpen}">${state.drawerOpen ? '收起明细' : '配置明细'}</button>
              <button type="button" class="market-dock-cta" data-market-consult>咨询此配置</button>
            </div>
          </div>
        </div>
      </div>
    </aside>
  </main>`;
}

function currentCategoryObj() {
  return categories.find(c => c.key === state.category) || categories[0] || { key: 'rental', name: '算力租赁', badge: '可租' };
}

function renderDynamicFilters() {
  const items = categoryItems();
  const brands = ['全部', ...new Set(items.map(item => item.brand).filter(Boolean))];
  if (!brands.includes(state.brand)) state.brand = '全部';
  const memoryOptions = [...new Set(items.map(item => item.memory).filter(Boolean))].sort((a, b) => a - b).map(m => `${m} GB`);
  if (!memoryOptions.includes(state.memory)) state.memory = '全部';

  if (state.category === 'rental') {
    return `${brands.length > 1 ? choices('brand', brands, '芯片品牌') : ''}
      ${memoryOptions.length > 1 ? choices('memory', ['全部', ...memoryOptions], '单卡显存') : ''}
      <div class="market-filter-row market-rental-row">
        <span>计费与卡数</span>
        <div class="market-rental-controls">
          <div class="market-segmented" role="group" aria-label="计费方式">${Object.entries(billingModes).map(([key, mode]) => `<button type="button" data-market-billing="${key}" aria-pressed="${state.billing === key}">${mode.label}${['hourly', 'traffic'].includes(key) ? '<small>参考</small>' : ''}</button>`).join('')}</div>
          <div class="market-segmented market-cards-seg" role="group" aria-label="GPU 卡数">${Array.from({ length: 8 }, (_, i) => `<button type="button" data-market-cards="${i + 1}" aria-pressed="${state.cards === i + 1}" aria-label="${i + 1} 卡">${i + 1}卡</button>`).join('')}</div>
        </div>
      </div>`;
  }
  return brands.length > 1 ? choices('brand', brands, '品牌/平台') : '';
}

function specCellsHtml(pairs) {
  return `<dl class="market-spec-grid">${pairs.map(([k, v]) => `<div><dt>${html(k)}</dt><dd>${html(v)}</dd></div>`).join('')}</dl>`;
}

function card(item) {
  const isSelected = state.selected === item.id;
  if (item.category === 'rental') return rentalCard(item, isSelected);
  return saleCard(item, isSelected);
}

function rentalCard(gpu, isSelected) {
  const quote = quoteGpu(gpu, state);
  const isTraffic = state.billing === 'traffic';
  const isHourly = state.billing === 'hourly';
  const mode = billingModes[state.billing];
  const displayPrice = money(isTraffic ? quote.unitPrice : isHourly ? Math.round(quote.unitPrice * state.cards * 100) / 100 : quote.total);
  const hasPoster = Boolean(gpu.imageUrl);
  const mediaHtml = hasPoster
    ? `<button type="button" class="market-card-media has-poster" data-market-details="${html(gpu.id)}" aria-label="查看 ${html(gpu.name)} 海报与详情"><img class="market-card-poster" src="${html(gpu.imageUrl)}" alt="${html(gpu.name)} 参考图" loading="lazy"><span class="media-zoom-hint">查看大图</span></button>`
    : '';
  const specs = specCellsHtml([
    ['芯片品牌', gpu.brand || 'NVIDIA'],
    ['单卡显存', `${gpu.memory} GB`],
    ['当前规模', `${state.cards} 卡（${gpu.memory * state.cards} GB）`],
    ['折算单卡', `¥${money(quote.monthly)} / 月`]
  ]);

  return `<article class="market-card ${isSelected ? 'is-selected' : ''} ${hasPoster ? 'has-media' : 'is-no-media'}" data-gpu="${html(gpu.id)}" aria-label="${html(gpu.name)} ${gpu.memory} GB">
    ${mediaHtml}
    <div class="market-card-main">
      <div class="market-card-top">
        <div class="market-card-title-group">
          <div class="market-title-line"><h3>${html(gpu.name)}</h3><span class="market-status-badge">${isSelected ? '已选' : '可租'}</span></div>
        </div>
        <div class="market-card-price">
          <div class="market-price-row"><span>¥</span><strong>${displayPrice}</strong><span>/ ${mode.unit}</span>${['hourly', 'traffic'].includes(state.billing) ? '<em class="market-ref-tag">参考</em>' : ''}</div>
        </div>
      </div>
      ${specs}
      <div class="market-card-foot">
        <div class="market-card-tags">${gpu.series ? `<span>${html(gpu.series)}</span>` : ''}</div>
        <div class="market-card-actions">
          <button type="button" data-market-details="${html(gpu.id)}" aria-label="规格详情：${html(gpu.name)} ${gpu.memory} GB">规格详情</button>
          <button type="button" data-market-select="${html(gpu.id)}" aria-pressed="${isSelected}">${isSelected ? '已选配置' : '选择配置'}</button>
        </div>
      </div>
    </div>
  </article>`;
}

function saleCard(item, isSelected) {
  const isFixed = item.priceMode === 'fixed' && item.price != null;
  const isRange = item.priceMode === 'range' && item.minPrice != null && item.maxPrice != null;
  const unquoted = !isFixed && !isRange;
  const badgeText = isSelected ? '已选' : unquoted ? '暂无报价' : '在售';
  const badgeCls = isSelected ? '' : unquoted ? 'is-unquoted' : 'is-sale';
  const unitText = String(item.priceUnit || '元').replace(/^元\//, '');
  let priceHtml = `<div class="market-price-row is-unquoted"><strong>暂无报价</strong></div>`;
  if (isFixed) {
    priceHtml = `<div class="market-price-row"><span>¥</span><strong>${formatDisplayYuan(item.price)}</strong><span>/ ${html(unitText)}</span></div>`;
  } else if (isRange) {
    priceHtml = `<div class="market-price-row"><span>¥</span><strong>${formatDisplayYuan(item.minPrice)}–${formatDisplayYuan(item.maxPrice)}</strong><span>/ ${html(unitText)}</span></div>`;
  }

  const sp = item.specs || {};
  let specPairs = [];
  if (item.category === 'server') {
    specPairs = [
      ['系统内存', sp.systemMemory || '按需选配'],
      ['机头平台', sp.chassis || item.brand || '—'],
      ['单卡显存', item.memory ? `${item.memory} GB` : '—'],
      ['维保定制', `${sp.warranty || '三年维保'} · 可水冷`]
    ];
  } else if (item.category === 'memory') {
    specPairs = [
      ['内存代际', sp.ddr || item.series || 'DDR'],
      ['单条容量', sp.capacity || (item.memory ? `${item.memory}G` : '—')],
      ['频率速率', sp.speed || '—'],
      ['可选品牌', sp.brands || item.brand || '—']
    ];
  } else {
    specPairs = [
      ['品牌架构', item.brand || 'NVIDIA'],
      ['显存容量', sp.vram || (item.memory ? `${item.memory}G` : '—')],
      ['产品形态', sp.formFactor || item.series || '单卡'],
      ['产品系列', item.series || '专业计算卡']
    ];
  }

  const hasPoster = Boolean(item.imageUrl);
  const mediaHtml = hasPoster
    ? `<button type="button" class="market-card-media has-poster" data-market-details="${html(item.id)}" aria-label="查看 ${html(item.name)} 海报与详情"><img class="market-card-poster" src="${html(item.imageUrl)}" alt="${html(item.name)} 产品图" loading="lazy"><span class="media-zoom-hint">查看大图</span></button>`
    : '';

  const stockTag = item.stockQty != null ? `<span class="is-stock">库存 ${item.stockQty} ${html(item.stockUnit || '台')}</span>` : '';
  return `<article class="market-card ${isSelected ? 'is-selected' : ''} ${hasPoster ? 'has-media' : 'is-no-media'}" data-gpu="${html(item.id)}" aria-label="${html(item.name)}">
    ${mediaHtml}
    <div class="market-card-main">
      <div class="market-card-top">
        <div class="market-card-title-group">
          <div class="market-title-line"><h3>${html(item.name)}</h3><span class="market-status-badge ${badgeCls}">${badgeText}</span></div>
        </div>
        <div class="market-card-price">
          ${priceHtml}
        </div>
      </div>
      ${specCellsHtml(specPairs)}
      <div class="market-card-foot">
        <div class="market-card-tags">${stockTag}</div>
        <div class="market-card-actions">
          <button type="button" data-market-details="${html(item.id)}">规格详情</button>
          <button type="button" data-market-select="${html(item.id)}" aria-pressed="${isSelected}">${isSelected ? '已选商品' : '选配询价'}</button>
        </div>
      </div>
    </div>
  </article>`;
}

function summaryText(item = selectedItem()) {
  if (!item) return '';
  if (item.category === 'rental') {
    const quote = quoteGpu(item, state);
    const mode = billingModes[state.billing];
    const usage = state.billing === 'hourly' ? `${state.hours} 小时` : state.billing === 'traffic' ? `${state.trafficGB} GB 公网出网流量（不含 GPU 租用费）` : `1 ${mode.unit}`;
    return [
      '【算力服务器配置咨询】',
      `设备型号：${item.brand} ${item.name}（单卡 ${item.memory} GB）`,
      `配置规模：${state.cards} 卡（合计显存 ${item.memory * state.cards} GB）`,
      `计费方式：${mode.label} · ${usage}`,
      `预估费用：¥${money(quote.total)}${mode.periodMonths ? ` / ${mode.unit}` : ''}`,
      `${['hourly', 'traffic'].includes(state.billing) ? '参考价，' : ''}最终整机配置与报价以顾问确认为准。`
    ].join('\n');
  }
  const unitText = String(item.priceUnit || '元').replace(/^元\//, '');
  const qtyUnit = unitText || item.stockUnit || '台';
  let priceLine = '暂无公开报价（需询价确认）';
  if (item.priceMode === 'fixed' && item.price != null) {
    priceLine = `¥${money(item.price)} / ${unitText}（参考总价 ¥${money(Number(item.price) * state.saleQty)}）`;
  } else if (item.priceMode === 'range' && item.minPrice != null && item.maxPrice != null) {
    priceLine = `¥${money(item.minPrice)}–¥${money(item.maxPrice)} / ${unitText}（参考总价区间 ¥${money(Number(item.minPrice) * state.saleQty)}–¥${money(Number(item.maxPrice) * state.saleQty)}）`;
  }
  return [
    `【${currentCategoryObj().name}采购咨询】`,
    `商品名称：${item.name}`,
    `品牌/平台：${item.brand}`,
    `拟采数量：${state.saleQty} ${qtyUnit}${item.category === 'server' && state.customCooling ? '（定制需求：双卡/四卡水冷或液冷）' : ''}`,
    `参考报价：${priceLine}`,
    `配置说明：${item.use || '以双方沟通确认为准'}`
  ].join('\n');
}

function updateResults(root) {
  const list = filtered();
  const cat = currentCategoryObj();
  root.querySelector('#market-category-title').textContent = cat.name;
  root.querySelector('#market-result-count').textContent = `${list.length} 款`;

  // Update category tab match counts when searching
  categories.forEach(c => {
    const badge = root.querySelector(`[data-cat-count="${c.key}"]`);
    if (!badge) return;
    const count = state.keyword.trim()
      ? categoryItems(c.key).filter(item => matchesKeyword(item, state.keyword)).length
      : categoryItems(c.key).length;
    badge.textContent = String(count);
  });

  if (!list.length) {
    const allInCat = categoryItems().length;
    const otherHits = state.keyword.trim()
      ? categories.filter(c => c.key !== state.category).map(c => ({ ...c, count: categoryItems(c.key).filter(it => matchesKeyword(it, state.keyword)).length })).filter(c => c.count > 0)
      : [];
    const emptyTitle = allInCat === 0 ? `${cat.name}暂未上架` : '暂未找到匹配的商品';
    const emptyDesc = allInCat === 0
      ? `${html(cat.description || '该分类正在整理中')}，如需提前沟通需求可直接咨询。`
      : otherHits.length
        ? `当前分类下无匹配项，但在 ${otherHits.map(c => `${html(c.name)}（${c.count}）`).join('、')} 中有匹配结果。`
        : '试试其他关键词，或清除筛选条件。';
    const actionBtn = allInCat === 0
      ? `<button type="button" data-inquiry="${html(cat.name)}咨询">直接联系顾问</button>`
      : otherHits.length
        ? `<div class="market-empty-jumps">${otherHits.map(c => `<button type="button" data-market-category="${html(c.key)}">切换到「${html(c.name)}」(${c.count})</button>`).join('')}</div>`
        : `<button type="button" data-market-reset>清除筛选</button>`;
    root.querySelector('#market-grid').innerHTML = `<div class="market-empty"><h3>${html(emptyTitle)}</h3><p>${emptyDesc}</p>${actionBtn}</div>`;
    return;
  }
  const grid = root.querySelector('#market-grid');
  if (state.sort === 'default') {
    const withImg = list.filter(item => item.imageUrl);
    const noImg = list.filter(item => !item.imageUrl);
    grid.classList.remove('is-mixed-sort');
    if (withImg.length && noImg.length) {
      grid.innerHTML = `${withImg.map(card).join('')}<div class="market-grid-divider"><span>更多型号 · ${noImg.length} 款</span></div>${noImg.map(card).join('')}`;
      return;
    }
    grid.innerHTML = list.map(card).join('');
    return;
  }
  const isMixed = list.some(item => item.imageUrl) && list.some(item => !item.imageUrl);
  grid.classList.toggle('is-mixed-sort', isMixed);
  grid.innerHTML = list.map(card).join('');
}

function syncDrawerState(root) {
  const dock = root.querySelector('.market-dock');
  const panel = root.querySelector('#market-drawer-panel');
  const toggleBtn = root.querySelector('[data-market-adjust]');
  if (!dock || !panel) return;
  dock.classList.toggle('is-open', state.drawerOpen);
  panel.hidden = !state.drawerOpen;
  if (toggleBtn) {
    toggleBtn.setAttribute('aria-expanded', String(state.drawerOpen));
    toggleBtn.textContent = state.drawerOpen ? '收起明细' : '配置明细';
  }
}

function updateSummary(root, usageChanged = false) {
  const item = selectedItem();
  if (item && state.selected !== item.id) state.selected = item.id;
  root.querySelectorAll('[data-market-consult],[data-market-copy]').forEach(btn => btn.disabled = !item);
  const toggleBtn = root.querySelector('[data-market-adjust]');
  if (toggleBtn) toggleBtn.disabled = !item;

  const dock = root.querySelector('.market-dock');
  if (dock) dock.classList.toggle('is-empty', !item);
  const controlsHost = root.querySelector('#market-config-controls');
  const breakdownHost = root.querySelector('#market-drawer-breakdown');
  if (!item) {
    state.drawerOpen = false;
    syncDrawerState(root);
    root.querySelector('#market-config-title').textContent = '配置与询价';
    root.querySelector('#market-selected').innerHTML = `<p class="market-config-note">${html(currentCategoryObj().name)}暂未上架商品，可直接联系顾问沟通需求。</p>`;
    controlsHost.innerHTML = '';
    breakdownHost.innerHTML = '';
    for (const id of ['market-usage', 'market-estimate']) root.querySelector('#' + id).textContent = '';
    root.querySelector('#market-mobile-selection').innerHTML = `<span class="dock-meta">${html(currentCategoryObj().name)}</span><strong>暂未上架商品</strong>`;
    return;
  }

  if (item.category === 'rental') {
    root.querySelector('#market-config-title').textContent = '我的算力配置';
    const quote = quoteGpu(item, state), mode = billingModes[state.billing];
    root.querySelector('#market-mobile-selection').innerHTML = `<div class="dock-tile" aria-hidden="true">${html(item.memory)}G</div><div><span class="dock-meta">${html(item.brand)} · ${state.cards} 卡${mode.label} · 合计 ${item.memory * state.cards} GB 显存</span><strong>${html(item.name)}</strong></div>`;
    root.querySelector('#market-selected').innerHTML = `<div class="market-selected-gpu"><div class="market-selected-tile" aria-hidden="true"><b>${html(item.memory)}G</b><span>${state.cards}卡</span></div><div><small>${html(item.brand)}${item.series ? ` · ${html(item.series)}` : ''}</small><h3>${html(item.name)}</h3><span>单卡 ${item.memory} GB · 合计 ${item.memory * state.cards} GB</span></div></div>`;
    controlsHost.innerHTML = `<div class="market-drawer-specs"><div><span>计费方式</span><b>${mode.label}</b></div><div><span>GPU 卡数</span><b>${state.cards} 卡</b></div></div>`;
    if (!usageChanged) {
      root.querySelector('#market-usage').innerHTML = state.billing === 'hourly'
        ? `<label class="market-usage-label" for="market-hours">预估使用时长 <span>小时</span></label><input id="market-hours" type="number" min="1" max="87600" step="1" value="${state.hours}">`
        : state.billing === 'traffic'
          ? `<label class="market-usage-label" for="market-traffic">公网出网流量 <span>GB</span></label><input id="market-traffic" type="number" min="1" max="10000000" step="1" value="${state.trafficGB}">`
          : '';
    }
    const usageText = state.billing === 'hourly' ? `${state.cards} 卡 × ${state.hours} 小时` : state.billing === 'traffic' ? `${state.trafficGB} GB` : quote.wholeMachine ? `1 台（8 卡）× 1 ${mode.unit}` : `${state.cards} 卡 × 1 ${mode.unit}`;
    root.querySelector('#market-estimate').innerHTML = `<span class="dock-est-label">${state.billing === 'traffic' ? '流量预估' : '预估费用'}</span><div class="dock-est-val"><span>¥</span><strong>${money(quote.total)}</strong><span>${mode.periodMonths ? ` / ${mode.unit}` : ''}</span></div>`;
    breakdownHost.innerHTML = `<div class="market-calculation"><span>${state.billing === 'traffic' ? '流量单价' : quote.wholeMachine ? '八卡整机价格' : '单卡价格'}</span><b>¥${money(quote.wholeMachine ? quote.total : quote.unitPrice)} / ${mode.unit}</b></div><div class="market-calculation"><span>预估用量</span><b>${usageText}</b></div>`;
    syncDrawerState(root);
    return;
  }

  // Non-rental (server / gpu / memory / etc.)
  root.querySelector('#market-config-title').textContent = '采购询价清单';
  const unit = item.stockUnit || '台';
  const unitText = String(item.priceUnit || '元').replace(/^元\//, '');
  const isFixed = item.priceMode === 'fixed' && item.price != null;
  const isRange = item.priceMode === 'range' && item.minPrice != null && item.maxPrice != null;
  const unquoted = !isFixed && !isRange;
  const qtyUnit = unitText || unit;
  const totalYuan = isFixed ? Number(item.price) * state.saleQty : null;
  const totalMin = isRange ? Number(item.minPrice) * state.saleQty : null;
  const totalMax = isRange ? Number(item.maxPrice) * state.saleQty : null;
  const unitPriceHtml = isFixed
    ? `¥${money(item.price)} / ${html(unitText)}`
    : isRange
      ? `¥${money(item.minPrice)}–${money(item.maxPrice)} / ${html(unitText)}`
      : '暂无报价';
  const dockEstHtml = isFixed
    ? `<span class="dock-est-label">参考合计</span><div class="dock-est-val"><span>¥</span><strong>${formatDisplayYuan(totalYuan)}</strong></div>`
    : isRange
      ? `<span class="dock-est-label">参考合计</span><div class="dock-est-val"><span>¥</span><strong>${formatDisplayYuan(totalMin)}–${formatDisplayYuan(totalMax)}</strong></div>`
      : `<span class="dock-est-label">参考报价</span><div class="dock-est-val is-unquoted"><strong>待询价</strong></div>`;

  root.querySelector('#market-mobile-selection').innerHTML = `<div class="dock-tile" aria-hidden="true">${item.memory ? `${item.memory}G` : html(item.series || '硬件')}</div><div><span class="dock-meta">${html(item.brand)} · 拟采 ${state.saleQty} ${html(qtyUnit)}${item.category === 'server' && state.customCooling ? ' · 含水冷定制' : ''}</span><strong>${html(item.name)}</strong></div>`;
  root.querySelector('#market-selected').innerHTML = `<div class="market-selected-gpu"><div class="market-selected-tile" aria-hidden="true"><b>${item.memory ? `${item.memory}G` : html(item.series || '硬件')}</b><span>${html(unit)}</span></div><div><small>${html(item.brand)}</small><h3>${html(item.name)}</h3><span>${item.stockQty != null ? `当前参考库存：${item.stockQty} ${html(unit)}` : '数量与货期请询价'}</span></div></div>`;
  if (!usageChanged) {
    controlsHost.innerHTML = `<div class="market-sale-controls">
      <label class="market-usage-label" for="market-sale-qty">拟采购数量 <span>${html(qtyUnit)}</span></label>
      <input id="market-sale-qty" type="number" min="1" max="10000" step="1" value="${state.saleQty}">
      ${item.category === 'server' ? `<label class="market-check-custom"><input id="market-custom-cooling" type="checkbox" ${state.customCooling ? 'checked' : ''}>需要定制双卡 / 四卡（水冷 / 液冷）</label>` : ''}
    </div>`;
  }
  root.querySelector('#market-usage').innerHTML = '';
  root.querySelector('#market-estimate').innerHTML = dockEstHtml;
  breakdownHost.innerHTML = `<div class="market-calculation"><span>参考单价</span><b>${unitPriceHtml}</b></div><div class="market-calculation"><span>拟采数量</span><b>${state.saleQty} ${html(qtyUnit)}</b></div>`;
  syncDrawerState(root);
}

function pointNumericValue(p) {
  if (p.price != null) return Number(p.price);
  if (p.priceStatus === 'range' && p.minPrice != null && p.maxPrice != null) {
    return (Number(p.minPrice) + Number(p.maxPrice)) / 2;
  }
  return null;
}

function formatPointPrice(p) {
  if (p.price != null) return `¥${money(p.price)} ${p.unit || ''}`.trim();
  if (p.priceStatus === 'range' && p.minPrice != null && p.maxPrice != null) {
    return `¥${money(p.minPrice)}–${money(p.maxPrice)} ${p.unit || ''}（区间）`.trim();
  }
  return '暂无报价';
}

function seriesDisplayName(s) {
  if (s.category === 'rental' && s.memory && !String(s.name || '').includes(String(s.memory))) {
    return `${s.name} ${s.memory}G`;
  }
  return s.name;
}

// Pure SVG Price Curve Renderer (shared by search trend panel & detail modal)
function buildSvgChart(seriesList, activeSeriesIdx, activePointIdx, compact = false) {
  if (!seriesList || !seriesList.length) return '';
  const series = seriesList[activeSeriesIdx] || seriesList[0];
  const points = series.points || [];
  const numericPts = points.filter(p => pointNumericValue(p) != null);
  const dates = points.map(p => p.date);
  const w = compact ? 520 : 680;
  const h = compact ? 180 : 210;
  const pad = { l: 58, r: 24, t: 20, b: 32 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;

  if (!numericPts.length) {
    const q = series.currentQuote || {};
    const qText = q.price != null
      ? `¥${money(q.price)} ${html(series.unit)}`
      : (q.priceMode === 'range' && q.minPrice != null && q.maxPrice != null)
        ? `¥${money(q.minPrice)}–${money(q.maxPrice)} ${html(series.unit)}`
        : '暂无公开报价';
    return `<div class="trend-empty-chart"><p>暂无固定数值走势点位（当前状态：${qText}）。</p></div>`;
  }

  const prices = numericPts.flatMap(p => p.priceStatus === 'range' && p.minPrice != null && p.maxPrice != null ? [Number(p.minPrice), Number(p.maxPrice)] : [pointNumericValue(p)]);
  let minP = Math.min(...prices);
  let maxP = Math.max(...prices);
  if (minP === maxP) {
    const delta = Math.max(100, Math.round(minP * 0.1));
    minP = Math.max(0, minP - delta);
    maxP = maxP + delta;
  } else {
    const span = maxP - minP;
    minP = Math.max(0, minP - span * 0.12);
    maxP = maxP + span * 0.12;
  }

  const ts = d => new Date(`${d}T00:00:00Z`).getTime();
  const tMin = dates.length > 1 ? ts(dates[0]) : ts(dates[0]) - 86400000;
  const tMax = dates.length > 1 ? ts(dates[dates.length - 1]) : ts(dates[0]) + 86400000;
  const xOf = date => dates.length <= 1 ? pad.l + pw / 2 : pad.l + ((ts(date) - tMin) / Math.max(1, tMax - tMin)) * pw;
  const yOf = val => pad.t + ph - ((Number(val) - minP) / Math.max(1e-6, maxP - minP)) * ph;

  // Split line segments on unquoted / null points
  const segments = [];
  let currentSeg = [];
  points.forEach((p, idx) => {
    const num = pointNumericValue(p);
    if (num != null) {
      currentSeg.push({ x: xOf(p.date), y: yOf(num), p, idx });
    } else if (currentSeg.length) {
      segments.push(currentSeg);
      currentSeg = [];
    }
  });
  if (currentSeg.length) segments.push(currentSeg);

  const yTicks = [minP, (minP + maxP) / 2, maxP];
  const gridLines = yTicks.map(v => {
    const y = yOf(v).toFixed(1);
    return `<line x1="${pad.l}" y1="${y}" x2="${w - pad.r}" y2="${y}" stroke="#e3eded" stroke-dasharray="3 3"/><text x="${pad.l - 8}" y="${Number(y) + 4}" text-anchor="end" font-size="11" fill="#526c72">${html(formatDisplayYuan(v))}</text>`;
  }).join('');

  const paths = segments.map(seg => {
    if (seg.length < 2) return '';
    const d = seg.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
    const area = `${d} L${seg[seg.length - 1].x.toFixed(1)},${pad.t + ph} L${seg[0].x.toFixed(1)},${pad.t + ph} Z`;
    return `<path d="${area}" fill="rgba(8,127,120,0.08)"/><path d="${d}" fill="none" stroke="#087f78" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
  }).join('');

  const selIdx = activePointIdx >= 0 && activePointIdx < points.length ? activePointIdx : points.length - 1;
  const dots = points.map((p, idx) => {
    const x = xOf(p.date).toFixed(1);
    const active = idx === selIdx;
    const num = pointNumericValue(p);
    if (num == null) {
      return `<g class="trend-pt" tabindex="0" role="button" data-trend-pt="${idx}" aria-label="${html(p.date)} 暂无报价"><circle cx="${x}" cy="${pad.t + ph - 6}" r="${active ? 6 : 4}" fill="#fff" stroke="#859ca2" stroke-width="2" stroke-dasharray="2 2"/></g>`;
    }
    const y = yOf(num).toFixed(1);
    const rangeBar = (p.priceStatus === 'range' && p.minPrice != null && p.maxPrice != null)
      ? `<line x1="${x}" y1="${yOf(p.maxPrice).toFixed(1)}" x2="${x}" y2="${yOf(p.minPrice).toFixed(1)}" stroke="#087f78" stroke-width="3" opacity="0.45"/>`
      : '';
    return `<g class="trend-pt" tabindex="0" role="button" data-trend-pt="${idx}" aria-label="${html(p.date)} ${html(formatPointPrice(p))}">${rangeBar}<circle cx="${x}" cy="${y}" r="${active ? 6.5 : 4.5}" fill="${active ? '#087f78' : '#fff'}" stroke="#087f78" stroke-width="2.2"/></g>`;
  }).join('');

  const xLabels = points.length === 1
    ? `<text x="${xOf(points[0].date).toFixed(1)}" y="${h - 8}" text-anchor="middle" font-size="11" fill="#526c72">${html(points[0].date)}</text>`
    : `<text x="${pad.l}" y="${h - 8}" text-anchor="start" font-size="11" fill="#526c72">${html(points[0].date)}</text><text x="${w - pad.r}" y="${h - 8}" text-anchor="end" font-size="11" fill="#526c72">${html(points[points.length - 1].date)}</text>`;

  const selPt = points[selIdx];
  const selSummary = selPt
    ? `${html(selPt.date)} · ${html(formatPointPrice(selPt))} · ${html(selPt.label || '本站报价')}${selPt.note ? `（${html(selPt.note)}）` : ''}`
    : '';

  return `<div class="trend-chart-box">
    <svg viewBox="0 0 ${w} ${h}" class="trend-svg" role="img" aria-label="${html(seriesDisplayName(series))} 价格走势图">
      ${gridLines}
      ${paths}
      ${dots}
      ${xLabels}
    </svg>
    <div class="trend-point-readout"><span>${selSummary}</span>${points.length < 2 ? '<small>当前仅 1 个挂牌基准点；后续每次调价或导入历史点位将自动连成折线</small>' : ''}</div>
  </div>`;
}

function renderTrendPanel(root) {
  const host = root.querySelector('#market-trend-panel');
  if (!host) return;
  const kw = state.keyword.trim();
  if (!kw) { host.innerHTML = ''; return; }
  const { loading, error, data, activeSeries, activePoint } = state.trend;
  if (loading) {
    host.innerHTML = `<section class="market-trend-card"><div class="trend-head"><h3>「${html(kw)}」价格走势</h3><span>正在查询行情…</span></div></section>`;
    return;
  }
  if (error) {
    host.innerHTML = `<section class="market-trend-card"><div class="trend-head"><h3>「${html(kw)}」价格走势</h3><button type="button" class="trend-retry" data-trend-retry>重试</button></div><p class="trend-msg">${html(error)}</p></section>`;
    return;
  }
  const series = data?.series || [];
  if (!series.length) { host.innerHTML = ''; return; }
  const idx = Math.min(activeSeries, series.length - 1);
  const current = series[idx];
  const catName = categories.find(c => c.key === current.category)?.name || current.category;
  const cq = current.currentQuote || {};
  const cqUnit = cq.unit || current.unit;
  const quoteStr = cq.price != null
    ? `当前挂牌 ¥${money(cq.price)} ${cqUnit}`
    : (cq.priceMode === 'range' && cq.minPrice != null && cq.maxPrice != null)
      ? `当前参考区间 ¥${money(cq.minPrice)}–${money(cq.maxPrice)} ${cqUnit}`
      : '当前暂无公开报价';
  const multiUnits = new Set(series.map(s => `${s.itemId}|${s.metric}`)).size < series.length;
  const tabName = s => multiUnits && s.unit ? `${seriesDisplayName(s)} (${s.unit})` : seriesDisplayName(s);

  host.innerHTML = `<section class="market-trend-card" aria-label="型号价格走势">
    <div class="trend-head">
      <div>
        <h3>「${html(kw)}」价格走势 <small>共匹配 ${data.matchedCount} 项${data.truncated ? '（展示前 8 项）' : ''}</small></h3>
        <p>${html(catName)} · ${html(seriesDisplayName(current))} · ${html(quoteStr)}</p>
      </div>
      <span class="trend-window">近 90 天（${html(data.from)} ~ ${html(data.to)}）</span>
    </div>
    <div class="trend-series-tabs" role="tablist" aria-label="选择走势型号">${series.map((s, i) => {
      const cName = categories.find(c => c.key === s.category)?.name || s.category;
      return `<button type="button" role="tab" aria-selected="${i === idx}" data-trend-series="${i}">${html(tabName(s))} <small>${html(cName)}</small></button>`;
    }).join('')}</div>
    ${buildSvgChart(series, idx, activePoint, false)}
  </section>`;
}

function scheduleTrendFetch(root) {
  clearTimeout(trendTimer);
  const kw = state.keyword.trim();
  if (!kw) {
    trendSeq++;
    state.trend = { loading: false, error: '', data: null, activeSeries: 0, activePoint: -1, keyword: '' };
    renderTrendPanel(root);
    return;
  }
  state.trend = { ...state.trend, loading: true, error: '', keyword: kw };
  renderTrendPanel(root);
  const seq = ++trendSeq;
  trendTimer = setTimeout(async () => {
    try {
      const data = await api(`/public/market/price-history?keyword=${encodeURIComponent(kw)}`);
      if (seq !== trendSeq || !root.isConnected) return;
      state.trend = { loading: false, error: '', data, activeSeries: 0, activePoint: -1, keyword: kw };
    } catch (err) {
      if (seq !== trendSeq || !root.isConnected) return;
      state.trend = { loading: false, error: err.message || '价格走势暂不可用', data: null, activeSeries: 0, activePoint: -1, keyword: kw };
    }
    renderTrendPanel(root);
  }, 260);
}

async function openDetailDialog(item, { showDialog, showInquiry }) {
  const posters = Array.isArray(item.posters) && item.posters.length
    ? item.posters
    : item.imageUrl ? [{ thumb: item.imageUrl, full: item.imageUrl, label: item.name }] : [];

  const galleryHtml = posters.length
    ? `<div class="market-detail-posters">${posters.map(p => `<a href="${html(p.full || p.thumb)}" target="_blank" rel="noopener" class="market-poster-card"><img src="${html(p.thumb)}" alt="${html(p.label || item.name)}" loading="lazy"><span>${html(p.label || '查看配置海报大图')} ↗</span></a>`).join('')}</div>`
    : '';

  let priceBar = '';
  let specRows = [];
  if (item.category === 'rental') {
    const quote = quoteGpu(item, state), mode = billingModes[state.billing];
    priceBar = `<div class="market-detail-price-bar"><div><span>${state.cards} 卡${mode.label}预估</span><strong>¥${money(quote.total)}<small>${mode.periodMonths ? ` / ${mode.unit}` : ''}</small></strong></div><span class="market-detail-date">${html(item.priceDate || '实时报价')} 更新</span></div>`;
    specRows = [
      ['设备类型', 'GPU 算力租赁'],
      ['品牌', item.brand],
      ['型号', item.name],
      ['单卡显存', `${item.memory} GB`],
      ['支持卡数', '1–8 卡可选'],
      ['当前合计显存', `${item.memory * state.cards} GB（${state.cards} 卡）`],
      ['八卡整机月价', `¥${money(item.monthly8)} / 月`],
      ['折算单卡月价', `¥${money(Math.ceil(item.monthly8 / 8))} / 月`],
      ['产品系列', item.series || 'GPU 算力'],
      ['适用方向', item.use || '通用 AI 计算']
    ];
  } else {
    const unitText = String(item.priceUnit || '元').replace(/^元\//, '');
    const isFixed = item.priceMode === 'fixed' && item.price != null;
    const isRange = item.priceMode === 'range' && item.minPrice != null && item.maxPrice != null;
    const priceDisplay = isFixed
      ? `¥${money(item.price)}<small> / ${html(unitText)}</small>`
      : isRange
        ? `¥${money(item.minPrice)}–${money(item.maxPrice)}<small> / ${html(unitText)}</small>`
        : '暂无报价（可询价）';
    priceBar = `<div class="market-detail-price-bar"><div><span>${html(currentCategoryObj().name)}参考挂牌价</span><strong>${priceDisplay}</strong></div><span class="market-detail-date">${item.stockQty != null ? `参考库存 ${item.stockQty} ${html(item.stockUnit || '台')} · ` : ''}${html(item.priceDate || '')}</span></div>`;
    const hasCapOrVram = Boolean((item.specs && (item.specs.capacity || item.specs.vram)));
    const capLabel = item.category === 'memory' ? '单条容量' : item.category === 'server' ? '单卡显存' : '显存 / 容量';
    specRows = [
      ['商品分类', currentCategoryObj().name],
      ['品牌 / 平台', item.brand],
      ['型号规格', item.model || item.name],
      ...(item.memory && !(item.category !== 'server' && hasCapOrVram) ? [[capLabel, `${item.memory} GB`]] : []),
      ...(item.stockQty != null ? [['参考库存', `${item.stockQty} ${item.stockUnit || '台'}`]] : [['参考库存', '请询价确认']]),
      ...Object.entries(item.specs || {}).map(([k, v]) => [SPEC_LABELS[k] || k, v])
    ];
  }

  showDialog(`${html(item.name)}`, `${galleryHtml}${priceBar}<dl class="market-detail-list">${specRows.map(([k, v]) => `<div><dt>${html(k)}</dt><dd>${html(v)}</dd></div>`).join('')}</dl><div id="modal-price-history" class="modal-price-history"><p class="detail-note">正在读取该型号价格走势…</p></div><p class="detail-note">${html(item.rentalNote || item.use || '实际整机配置、货期与成交价格请咨询确认。')}</p><button type="button" class="market-consult market-detail-consult">立即咨询该配置</button>`);
  document.querySelector('.market-detail-consult')?.addEventListener('click', () => {
    showInquiry(`${item.name} 咨询`);
    const field = document.querySelector('#inquiry-form textarea[name="message"]');
    if (field) field.value = summaryText(item);
  });

  // Fetch item price history into modal (guarded against stale responses when switching modals quickly)
  const seq = ++modalTrendSeq;
  const box = document.querySelector('#modal-price-history');
  const dialogEl = box?.closest('dialog');
  try {
    const res = await api(`/public/market/price-history?itemId=${encodeURIComponent(item.id)}&category=${encodeURIComponent(item.category)}`);
    if (seq !== modalTrendSeq || !box || !box.isConnected || (dialogEl && !dialogEl.open)) return;
    const s = res?.series || [];
    if (!s.length) { box.innerHTML = ''; return; }
    let activeS = 0;
    let activeP = -1;
    const draw = () => {
      if (seq !== modalTrendSeq || !box.isConnected) return;
      const cur = s[activeS] || s[0];
      const multiUnits = new Set(s.map(x => `${x.itemId}|${x.metric}`)).size < s.length;
      box.innerHTML = `<div class="modal-trend-head"><h4>价格走势（${html(cur.metricLabel || '')} · ${html(cur.unit)}）</h4>${s.length > 1 ? `<div class="modal-trend-tabs">${s.map((x, i) => `<button type="button" data-ms="${i}" aria-pressed="${i === activeS}">${html(multiUnits && x.unit ? `${x.metricLabel} (${x.unit})` : x.metricLabel)}</button>`).join('')}</div>` : ''}</div>${buildSvgChart(s, activeS, activeP, true)}`;
      box.querySelectorAll('[data-ms]').forEach(b => b.addEventListener('click', () => { activeS = Number(b.dataset.ms); activeP = -1; draw(); }));
      box.querySelectorAll('[data-trend-pt]').forEach(g => g.addEventListener('click', () => { activeP = Number(g.dataset.trendPt); draw(); }));
    };
    draw();
  } catch {
    if (seq !== modalTrendSeq || !box || !box.isConnected || (dialogEl && !dialogEl.open)) return;
    box.innerHTML = '';
  }
}

export function mountMarket({ showDialog, showInquiry }) {
  const root = document.querySelector('.market-page');
  if (!root) return;
  updateResults(root);
  updateSummary(root);
  root.querySelector('#market-sort').value = state.sort;
  if (state.keyword.trim()) scheduleTrendFetch(root);

  root.addEventListener('input', event => {
    if (event.target.id === 'market-search') {
      state.keyword = event.target.value;
      updateResults(root);
      scheduleTrendFetch(root);
    }
    if (event.target.id === 'market-sale-qty') {
      const val = event.target.valueAsNumber;
      if (Number.isInteger(val) && val >= 1 && val <= 10000) {
        state.saleQty = val;
        updateSummary(root, true);
      }
    }
    if (['market-hours', 'market-traffic'].includes(event.target.id)) {
      const input = event.target, value = input.valueAsNumber;
      input.setCustomValidity(Number.isInteger(value) && value >= 1 && value <= Number(input.max) ? '' : '请输入范围内的正整数');
      if (!input.validity.valid) { root.querySelector('#market-feedback').textContent = '请输入范围内的正整数，当前预估保留上一次有效用量。'; return; }
      root.querySelector('#market-feedback').textContent = '';
      state[input.id === 'market-hours' ? 'hours' : 'trafficGB'] = value;
      updateSummary(root, true);
    }
  });

  root.addEventListener('change', event => {
    if (event.target.id === 'market-sort') { state.sort = event.target.value; updateResults(root); }
    if (event.target.id === 'market-custom-cooling') { state.customCooling = event.target.checked; updateSummary(root, true); }
  });

  root.addEventListener('click', async event => {
    const trendNode = event.target.closest('[data-trend-pt]');
    if (trendNode) {
      state.trend.activePoint = Number(trendNode.dataset.trendPt);
      renderTrendPanel(root);
      return;
    }
    const button = event.target.closest('button');
    if (!button) return;

    if (button.hasAttribute('data-trend-retry')) { scheduleTrendFetch(root); return; }
    if (button.dataset.trendSeries !== undefined) {
      state.trend.activeSeries = Number(button.dataset.trendSeries);
      state.trend.activePoint = -1;
      renderTrendPanel(root);
      return;
    }
    if (button.dataset.marketHot) {
      state.keyword = button.dataset.marketHot;
      root.querySelector('#market-search').value = state.keyword;
      updateResults(root);
      scheduleTrendFetch(root);
      return;
    }
    if (button.dataset.marketCategory) {
      state.category = button.dataset.marketCategory;
      state.brand = '全部';
      state.memory = '全部';
      state.saleQty = 1;
      state.customCooling = false;
      const nextItems = categoryItems();
      state.selected = (nextItems.find(x => x.imageUrl) || nextItems[0])?.id ?? null;
      root.querySelectorAll('[data-market-category]').forEach(t => t.setAttribute('aria-selected', String(t.dataset.marketCategory === state.category)));
      root.querySelector('#market-dynamic-filters').innerHTML = renderDynamicFilters();
      updateResults(root);
      updateSummary(root);
      return;
    }
    if (button.hasAttribute('data-market-adjust')) {
      state.drawerOpen = !state.drawerOpen;
      syncDrawerState(root);
      if (state.drawerOpen) root.querySelector('#market-drawer-panel')?.focus?.({ preventScroll: true });
      return;
    }
    if (button.hasAttribute('data-market-drawer-close')) {
      state.drawerOpen = false;
      syncDrawerState(root);
      return;
    }
    for (const key of ['brand', 'memory', 'billing', 'cards']) {
      const value = button.getAttribute(`data-market-${key}`);
      if (value !== null) {
        state[key] = key === 'cards' ? Number(value) : value;
        if (key === 'billing' && ['hourly', 'traffic'].includes(state[key])) {
          state.drawerOpen = true;
        }
        root.querySelectorAll(`[data-market-${key}]`).forEach(item => item.setAttribute('aria-pressed', String(item === button)));
        updateResults(root);
        updateSummary(root);
        return;
      }
    }
    if (button.dataset.marketSelect) {
      state.selected = button.dataset.marketSelect;
      state.saleQty = 1;
      state.drawerOpen = true;
      updateResults(root);
      updateSummary(root);
      root.querySelector(`[data-market-select="${state.selected}"]`)?.focus({ preventScroll: true });
    }
    if (button.hasAttribute('data-market-reset')) {
      state.brand = state.memory = '全部';
      state.keyword = '';
      root.querySelector('#market-search').value = '';
      root.querySelector('#market-dynamic-filters').innerHTML = renderDynamicFilters();
      updateResults(root);
      scheduleTrendFetch(root);
      root.querySelector('#market-search').focus();
    }
    if (button.hasAttribute('data-market-consult')) {
      const item = selectedItem();
      if (!item) return;
      showInquiry(`${item.name} 咨询`);
      const field = document.querySelector('#inquiry-form textarea[name="message"]');
      if (field) field.value = summaryText(item);
    }
    if (button.hasAttribute('data-market-copy')) {
      try { await navigator.clipboard.writeText(summaryText()); root.querySelector('#market-feedback').textContent = '配置已复制，可发送给顾问。'; }
      catch { showDialog('配置清单', `<p>请选中下方内容复制。</p><textarea class="market-copy-fallback" readonly aria-label="配置清单">${html(summaryText())}</textarea>`); }
    }
    if (button.hasAttribute('data-market-rules')) {
      showDialog('计费与报价规则', `<div class="market-rules"><h3>算力租赁 · 包月/包年</h3><p>以八卡月价为基准：单卡月价 = 八卡月价 ÷ 8，除不尽向上取整；1–7 卡按单卡价格累计，8 卡直接使用整机固定月价。包年按对应月价 × 12。</p><h3>算力租赁 · 按小时 / 按流量（参考）</h3><p>按小时 = 单卡小时参考价 × 卡数 × 时长；公网出网流量暂按 ¥${money(state.trafficRate)} / GB 试算，不随卡数重复计算。</p><h3>整机 / 显卡 / 内存条（销售）</h3><p>展示挂牌参考价与已确认库存；整机均支持双卡/四卡（水冷/液冷）定制及三年维保；标示「暂无报价」的型号保留展示，欢迎随时发起询价获取实时报价。</p></div>`);
    }
    if (button.dataset.marketDetails) {
      const item = catalogItems.find(x => x.id === button.dataset.marketDetails);
      if (item) openDetailDialog(item, { showDialog, showInquiry });
    }
  });
}
