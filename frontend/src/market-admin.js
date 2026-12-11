import { api, getContent, html as esc, loadContent } from './content-store.js';
import { marketCategories, officialPosters, money } from './market-pricing.js';
import { imageField } from './cms-admin.js';
import './market-admin.css';

const input = (label, name, value, type = 'text', attrs = '') =>
  `<label class="field">${label}<input name="${name}" type="${type}" value="${esc(value ?? '')}" ${attrs}></label>`;

const select = (label, name, value, options) =>
  `<label class="field">${label}<select name="${name}">${options.map(([val, text]) => `<option value="${esc(val)}" ${String(value) === String(val) ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;

export class MarketAdmin {
  constructor({ modal, closeModal, notify, refresh }) {
    Object.assign(this, { modal, closeModal, notify, refresh });
    this.activeCategory = 'all';
    document.addEventListener('click', event => this.click(event));
    document.addEventListener('submit', event => this.submit(event));
    document.addEventListener('change', event => this.change(event));
  }

  catalogItems(content = getContent()) {
    if (Array.isArray(content.marketCatalog?.items) && content.marketCatalog.items.length) {
      return content.marketCatalog.items;
    }
    return (content.market || []).map(row => ({
      ...row, category: 'rental', priceMode: 'fixed', price: row.monthly8, priceUnit: '元/8卡·月'
    }));
  }

  render(content, filter = '') {
    const all = this.catalogItems(content);
    const categories = content.marketCatalog?.categories || marketCategories;
    const rows = all.filter(row => {
      const catOk = this.activeCategory === 'all' || row.category === this.activeCategory;
      const text = `${row.name} ${row.model || ''} ${row.brand} ${row.memory || ''} ${row.use || ''} ${(row.aliases || []).join(' ')}`.toLowerCase();
      return catOk && text.includes(filter.toLowerCase());
    });

    const catTabs = `<div class="market-admin-tabs" role="tablist" aria-label="后台分类筛选">
      <button type="button" role="tab" data-market-admin-cat="all" aria-selected="${this.activeCategory === 'all'}">全部 (${all.length})</button>
      ${categories.map(c => {
        const cnt = all.filter(x => x.category === c.key).length;
        return `<button type="button" role="tab" data-market-admin-cat="${esc(c.key)}" aria-selected="${this.activeCategory === c.key}">${esc(c.name)} (${cnt})</button>`;
      }).join('')}
    </div>`;

    const catName = key => categories.find(c => c.key === key)?.name || key;
    const priceCell = row => {
      if (row.category === 'rental') {
        return `<b>¥${money(row.monthly8)} / 8卡·月</b><small class="cell-sub">单卡 ¥${money(Math.ceil(row.monthly8 / 8))} · 时价 ¥${money(row.hourly)}</small>`;
      }
      if (row.priceMode === 'range' && row.minPrice != null && row.maxPrice != null) {
        return `<b>¥${money(row.minPrice)}–${money(row.maxPrice)}</b><small class="cell-sub">${esc(row.priceUnit)}</small>`;
      }
      if (row.priceMode === 'unquoted' || row.price == null) {
        return `<span class="badge gray">暂无报价</span>`;
      }
      return `<b>¥${money(row.price)}</b><small class="cell-sub">${esc(row.priceUnit)}</small>`;
    };

    return `<section class="panel market-admin-panel">
      <div class="list-toolbar">
        <div>
          <h2>算力与硬件目录 <span class="count">${all.length}</span></h2>
          <p>支持算力租赁、整机出售、显卡、内存条、Token 与配件；改价时自动记录当日价格走势点位。</p>
        </div>
        <button class="primary" data-market-admin-new>新增市场商品</button>
      </div>
      ${catTabs}
      <div class="search-row">
        <label><input id="search" aria-label="搜索内容" value="${esc(filter)}" placeholder="搜索型号、品牌、别名或配置"></label>
        <span>当前显示 ${rows.length} 项 · ${rows.filter(x => x.published).length} 项上架</span>
      </div>
      <div class="table-scroll" tabindex="0" role="region" aria-label="算力市场资源列表">
        <table>
          <thead><tr><th>分类</th><th>商品 / 品牌</th><th>规格 / 库存</th><th>报价</th><th>排序 / 状态</th><th>操作</th></tr></thead>
          <tbody>${rows.map(row => `<tr>
            <td><span class="category-label">${esc(catName(row.category))}</span></td>
            <td><b>${esc(row.name)}</b><small class="cell-sub">${esc(row.brand)}${row.series ? ` / ${esc(row.series)}` : ''}</small></td>
            <td>${row.memory ? `${row.memory} GB` : '—'}<small class="cell-sub">${row.stockQty != null ? `库存 ${row.stockQty} ${esc(row.stockUnit || '')}` : '库存待确认'}</small></td>
            <td>${priceCell(row)}</td>
            <td><span class="badge ${row.published ? 'green' : 'gray'}">${row.published ? '已上架' : '已下架'}</span><small class="cell-sub">排序 ${row.sortOrder}</small></td>
            <td><div class="table-actions">
              <button data-market-admin-edit="${esc(row.id)}">编辑</button>
              <button data-market-admin-history="${esc(row.id)}">走势点位</button>
              <button data-market-admin-toggle="${esc(row.id)}">${row.published ? '下架' : '上架'}</button>
              <button class="danger-text" data-market-admin-delete="${esc(row.id)}">删除</button>
            </div></td>
          </tr>`).join('') || '<tr><td colspan="6"><div class="empty-state"><h3>没有匹配的商品</h3><p>切换分类、修改搜索词，或点击「新增市场商品」。</p></div></td></tr>'}</tbody>
        </table>
      </div>
    </section>
    <section class="panel market-rate-panel">
      <div class="panel-head"><div><h2>公网流量参考单价（租赁用）</h2><p>仅计出网流量，不含 GPU 租用费，也不随卡数重复计算。</p></div></div>
      <form id="market-settings-form" data-version="${content.marketSettings?.version || 0}">
        <div class="market-rate-fields">${input('公网出网单价（元 / GB）', 'trafficRate', content.marketSettings?.trafficRate, 'number', 'required min="0" max="999999.99" step="0.01"')}<button class="primary" type="submit">保存流量单价</button></div>
        <p class="form-error" role="alert" tabindex="-1"></p>
      </form>
    </section>
    <p class="page-note">上架资源会在官网和小程序算力市场同步展示；在后台修改固定报价时，系统会自动以当天日期记录一条价格走势点位。</p>`;
  }

  edit(id) {
    const defaultCat = this.activeCategory === 'all' ? 'server' : this.activeCategory;
    const row = id
      ? this.catalogItems().find(item => item.id === id)
      : {
          category: defaultCat,
          brand: 'NVIDIA',
          memory: defaultCat === 'memory' ? 64 : 24,
          monthly8: 0,
          hourly: 0,
          priceMode: 'fixed',
          price: 0,
          priceUnit: defaultCat === 'server' ? '元/台' : defaultCat === 'memory' ? '元/条' : '元/卡',
          stockUnit: defaultCat === 'memory' ? '条' : defaultCat === 'gpu' ? '张' : '台',
          sortOrder: 100,
          published: true,
          aliases: [],
          specs: {},
          posters: []
        };
    if (!row) return;

    const catOptions = marketCategories.map(c => [c.key, c.name]);
    const isExisting = Boolean(id);
    const posterPresetOptions = `<option value="">-- 可快速选用官网内置海报 --</option>${officialPosters.map(p => `<option value="${esc(p.thumb)}" data-full="${esc(p.full)}" data-label="${esc(p.label)}">${esc(p.label)}</option>`).join('')}`;
    const specsLines = Object.entries(row.specs || {}).map(([k, v]) => `${k}: ${v}`).join('\n');

    this.modal(id ? `编辑 · ${esc(row.name)}` : '新增市场商品', `<form id="market-edit-form" data-id="${esc(id || '')}" data-version="${row.version || 0}">
      <div class="modal-body">
        <div class="form-columns">
          ${isExisting ? `<label class="field">商品分类<input value="${esc(marketCategories.find(c => c.key === row.category)?.name || row.category)}" disabled><input type="hidden" name="category" value="${esc(row.category)}"></label>` : select('商品分类', 'category', row.category, catOptions)}
          ${input('展示排序', 'sortOrder', row.sortOrder, 'number', 'required min="0" max="999999" step="1"')}
        </div>
        <div class="form-columns">
          ${input('商品名称', 'name', row.name, 'text', 'required maxlength="120" placeholder="例如 RTX 5090 32G 整机"')}
          ${input('品牌 / 平台', 'brand', row.brand, 'text', 'required maxlength="80" placeholder="例如 NVIDIA / 浪潮"')}
        </div>
        <div class="form-columns">
          ${input('核心型号', 'model', row.model || row.name, 'text', 'maxlength="120" placeholder="例如 5090 32G"')}
          ${input('显存 / 容量数值（选填，整数）', 'memory', row.memory ?? '', 'number', 'min="0" max="100000" step="1"')}
        </div>
        <div class="form-columns">
          ${input('系列 / 分类标签', 'series', row.series, 'text', 'maxlength="60" placeholder="例如 GPU 整机、DDR5"')}
          ${input('搜索别名（逗号分隔，如 5090, rtx 5090）', 'aliases', (row.aliases || []).join(', '), 'text', 'maxlength="400"')}
        </div>

        <div id="market-edit-rental-fields" ${row.category === 'rental' ? '' : 'hidden'}>
          <div class="form-columns">
            ${input('八卡整机月价（元）', 'monthly8', row.monthly8 ?? '', 'number', 'min="0" max="999999999.99" step="0.01"')}
            ${input('单卡小时参考价（元）', 'hourly', row.hourly ?? '', 'number', 'min="0" max="999999.99" step="0.01"')}
          </div>
          <p id="market-admin-price-preview" class="market-editor-calculation" role="status"></p>
          ${input('租赁补充说明', 'rentalNote', row.rentalNote || '', 'text', 'maxlength="300" placeholder="例如：近期参考或交付说明"')}
        </div>

        <div id="market-edit-sale-fields" ${row.category !== 'rental' ? '' : 'hidden'}>
          <div class="form-columns">
            ${select('报价方式', 'priceMode', row.priceMode || 'fixed', [['fixed', '固定挂牌价'], ['range', '区间报价'], ['unquoted', '暂无报价（询价）']])}
            ${input('价格单位', 'priceUnit', row.priceUnit || '元/台', 'text', 'maxlength="30" placeholder="元/台 / 元/卡 / 元/条"')}
          </div>
          <div id="market-sale-fixed-row">
            ${input('挂牌价格（元）', 'price', row.price ?? '', 'number', 'min="0" max="999999999999.99" step="0.01"')}
          </div>
          <div class="form-columns" id="market-sale-range-row" ${row.priceMode === 'range' ? '' : 'hidden'}>
            ${input('区间最低价（元）', 'minPrice', row.minPrice ?? '', 'number', 'min="0" max="999999999999.99" step="0.01"')}
            ${input('区间最高价（元）', 'maxPrice', row.maxPrice ?? '', 'number', 'min="0" max="999999999999.99" step="0.01"')}
          </div>
          <div class="form-columns" id="market-sale-stock-row">
            ${input('参考库存（留空表示待确认）', 'stockQty', row.stockQty ?? '', 'number', 'min="0" max="10000000" step="1"')}
            ${input('库存单位', 'stockUnit', row.stockUnit || '台', 'text', 'maxlength="20" placeholder="台 / 张 / 条"')}
          </div>
        </div>

        ${input('配置 / 适用说明', 'use', row.use, 'text', 'maxlength="400" placeholder="例如 配置：2T内存，浪潮机头，三年维保"')}
        <label class="field">结构化规格（每行一项，格式 键: 值）<textarea name="specs" rows="3" maxlength="1500" placeholder="systemMemory: 2T 内存&#10;chassis: 浪潮机头&#10;warranty: 三年维保">${esc(specsLines)}</textarea></label>

        <div class="market-poster-picker">
          <label class="field">快速套用官网海报<select id="market-poster-preset">${posterPresetOptions}</select></label>
          ${imageField('商品主图 / 海报缩略图', 'imageUrl', row.imageUrl || '')}
        </div>

        <label class="checkbox"><input name="published" type="checkbox" ${row.published !== false ? 'checked' : ''}>在官网和小程序上架展示</label>
        <p class="form-error" role="alert" tabindex="-1"></p>
      </div>
      <div class="modal-footer"><button type="button" class="secondary" data-close>取消</button><button type="submit" class="primary">保存商品</button></div>
    </form>`);

    const form = document.querySelector('#market-edit-form');
    this.syncEditControls(form);
    const preview = () => {
      const amount = form.elements.monthly8.valueAsNumber;
      const box = form.querySelector('#market-admin-price-preview');
      if (box) box.textContent = Number.isFinite(amount) && amount >= 0
        ? `折算单卡月价 ¥${money(Math.ceil(amount / 8))}；8 卡整机固定价 ¥${money(amount)} / 月。`
        : '请填写有效的八卡月价。';
    };
    form.elements.monthly8?.addEventListener('input', preview);
    preview();
  }

  syncEditControls(form) {
    if (!form) return;
    const isRental = (form.elements.category?.value || 'server') === 'rental';
    const rentalBox = form.querySelector('#market-edit-rental-fields');
    const saleBox = form.querySelector('#market-edit-sale-fields');
    if (rentalBox) {
      rentalBox.hidden = !isRental;
      rentalBox.querySelectorAll('input,select,textarea').forEach(el => { el.disabled = !isRental; });
    }
    if (saleBox) {
      saleBox.hidden = isRental;
      saleBox.querySelectorAll('input,select,textarea').forEach(el => { el.disabled = isRental; });
    }
    if (!isRental) {
      const mode = form.elements.priceMode?.value || 'fixed';
      const fixedRow = form.querySelector('#market-sale-fixed-row');
      const rangeRow = form.querySelector('#market-sale-range-row');
      if (fixedRow) {
        fixedRow.hidden = mode !== 'fixed';
        fixedRow.querySelectorAll('input').forEach(el => { el.disabled = mode !== 'fixed'; });
      }
      if (rangeRow) {
        rangeRow.hidden = mode !== 'range';
        rangeRow.querySelectorAll('input').forEach(el => { el.disabled = mode !== 'range'; });
      }
    }
  }

  syncHistoryControls(form) {
    if (!form) return;
    const st = form.elements.priceStatus?.value || 'fixed';
    const fixedEl = form.querySelector('#history-fixed-wrap');
    const rangeEl = form.querySelector('#history-range-wrap');
    if (fixedEl) {
      fixedEl.hidden = st !== 'fixed';
      fixedEl.querySelectorAll('input').forEach(el => { el.disabled = st !== 'fixed'; });
    }
    if (rangeEl) {
      rangeEl.hidden = st !== 'range';
      rangeEl.querySelectorAll('input').forEach(el => { el.disabled = st !== 'range'; });
    }
  }

  async openHistoryModal(id) {
    try {
      const data = await api(`/admin/market/${encodeURIComponent(id)}/price-history`);
      const item = data.item;
      const points = data.points || [];
      this._historyPoints = points;
      const metricOptions = item.category === 'rental'
        ? `<option value="monthly8">八卡月租 (monthly8)</option><option value="hourly">小时参考 (hourly)</option>`
        : `<option value="sale">挂牌单价 (sale)</option>`;
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
      const pointPriceText = p => {
        if (p.priceStatus === 'range' && p.minPrice != null && p.maxPrice != null) {
          return `¥${money(p.minPrice)}–${money(p.maxPrice)} ${esc(p.unit)}（区间）`;
        }
        if (p.priceStatus === 'unquoted' || p.price == null) return '暂无报价';
        return `¥${money(p.price)} ${esc(p.unit)}`;
      };

      this.modal(`价格走势点位 · ${esc(item.name)}`, `<div class="modal-body market-history-modal">
        <form id="market-history-add-form" data-item-id="${esc(id)}" data-edit-version="">
          <p class="market-editor-note" id="history-form-mode">新增历史或近期报价点位（支持固定价、区间价与暂无报价；同日同口径同依据点位可点击下方编辑更新）。</p>
          <div class="form-columns">
            <label class="field">日期<input name="date" type="date" value="${today}" required></label>
            <label class="field">报价口径<select name="metric">${metricOptions}</select></label>
          </div>
          <div class="form-columns">
            <label class="field">数据依据<select name="basis"><option value="site">本站报价 (site)</option><option value="manual">手工补录 (manual)</option></select></label>
            <label class="field">点位状态<select name="priceStatus"><option value="fixed">固定报价</option><option value="range">区间报价</option><option value="unquoted">暂无报价（断线）</option></select></label>
          </div>
          <div id="history-fixed-wrap">
            <label class="field">价格（元）<input name="price" type="number" min="0" step="0.01" placeholder="固定报价时必填"></label>
          </div>
          <div class="form-columns" id="history-range-wrap" hidden>
            <label class="field">区间最低价（元）<input name="minPrice" type="number" min="0" step="0.01" placeholder="最低价"></label>
            <label class="field">区间最高价（元）<input name="maxPrice" type="number" min="0" step="0.01" placeholder="最高价"></label>
          </div>
          <div class="form-columns">
            <label class="field">来源<input name="source" value="site" maxlength="40" placeholder="site / market-feed"></label>
            <label class="field">备注（走势点位对外展示）<input name="note" maxlength="200" placeholder="例如：周度行情同步（对外展示）"></label>
          </div>
          <p class="form-error" role="alert" tabindex="-1"></p>
          <div class="table-actions"><button type="submit" class="primary" id="history-submit-btn">新增价格点位</button><button type="button" class="secondary" id="history-cancel-edit" hidden>取消编辑</button></div>
        </form>
        <div class="market-history-table-wrap">
          <h3>已记录点位（${points.length}）</h3>
          <table><thead><tr><th>日期</th><th>口径 / 依据</th><th>价格 / 状态</th><th>来源</th><th>备注</th><th>操作</th></tr></thead>
          <tbody>${points.map((p, idx) => `<tr><td>${esc(p.date)}</td><td>${esc(p.metric)} · ${esc(p.basis || 'site')}</td><td>${pointPriceText(p)}</td><td>${esc(p.source)}</td><td>${esc(p.note || '—')}</td><td><button type="button" class="link-button" data-history-edit="${idx}">编辑</button></td></tr>`).join('') || '<tr><td colspan="6">暂无历史点位</td></tr>'}</tbody></table>
        </div>
      </div><div class="modal-footer"><button type="button" class="secondary" data-close>关闭</button></div>`);
      this.syncHistoryControls(document.querySelector('#market-history-add-form'));
    } catch (error) {
      this.error(error, null);
    }
  }

  change(event) {
    const historyForm = event.target.closest('#market-history-add-form');
    if (historyForm && event.target.name === 'priceStatus') {
      this.syncHistoryControls(historyForm);
      return;
    }
    const form = event.target.closest('#market-edit-form');
    if (!form) return;
    if (event.target.name === 'category') {
      const isRental = event.target.value === 'rental';
      const cat = event.target.value;
      if (!isRental) {
        form.elements.priceUnit.value = cat === 'server' ? '元/台' : cat === 'memory' ? '元/条' : '元/卡';
        form.elements.stockUnit.value = cat === 'memory' ? '条' : cat === 'gpu' ? '张' : '台';
      }
      this.syncEditControls(form);
    }
    if (event.target.name === 'priceMode') {
      this.syncEditControls(form);
    }
    if (event.target.id === 'market-poster-preset') {
      const val = event.target.value;
      if (val) {
        const inputEl = form.querySelector('[name="imageUrl"]');
        inputEl.value = val;
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  }

  async click(event) {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.marketAdminCat) {
      this.activeCategory = button.dataset.marketAdminCat;
      const panel = document.querySelector('#page-content');
      const filterVal = document.querySelector('#search')?.value || '';
      if (panel) panel.innerHTML = this.render(getContent(), filterVal);
      return;
    }
    if (button.id === 'history-cancel-edit') {
      const form = document.querySelector('#market-history-add-form');
      if (!form) return;
      form.dataset.editVersion = '';
      form.elements.date.readOnly = false;
      form.elements.metric.disabled = false;
      form.elements.basis.disabled = false;
      form.elements.price.value = '';
      form.elements.minPrice.value = '';
      form.elements.maxPrice.value = '';
      form.elements.note.value = '';
      form.querySelector('#history-submit-btn').textContent = '新增价格点位';
      button.hidden = true;
      form.querySelector('#history-form-mode').textContent = '新增历史或近期报价点位（支持固定价、区间价与暂无报价；同日同口径同依据点位可点击下方编辑更新）。';
      return;
    }
    if (button.dataset.historyEdit !== undefined) {
      const pt = (this._historyPoints || [])[Number(button.dataset.historyEdit)];
      const form = document.querySelector('#market-history-add-form');
      if (!pt || !form) return;
      form.dataset.editVersion = String(pt.version || 1);
      form.elements.date.value = pt.date || '';
      form.elements.date.readOnly = true;
      form.elements.metric.value = pt.metric || 'sale';
      form.elements.metric.disabled = true;
      form.elements.basis.value = pt.basis || 'site';
      form.elements.basis.disabled = true;
      form.elements.priceStatus.value = pt.priceStatus || 'fixed';
      form.elements.price.value = pt.price ?? '';
      form.elements.minPrice.value = pt.minPrice ?? '';
      form.elements.maxPrice.value = pt.maxPrice ?? '';
      form.elements.source.value = pt.source || 'site';
      form.elements.note.value = pt.note || '';
      this.syncHistoryControls(form);
      form.querySelector('#history-submit-btn').textContent = '更新此点位';
      form.querySelector('#history-cancel-edit').hidden = false;
      form.querySelector('#history-form-mode').textContent = `正在编辑 ${pt.date} · ${pt.metric} · ${pt.basis || 'site'}（v${pt.version || 1}）`;
      form.querySelector('.form-error').textContent = '';
      return;
    }
    if (button.hasAttribute('data-market-admin-new')) return this.edit();
    if (button.dataset.marketAdminEdit) return this.edit(button.dataset.marketAdminEdit);
    if (button.dataset.marketAdminHistory) return this.openHistoryModal(button.dataset.marketAdminHistory);

    const id = button.dataset.marketAdminToggle || button.dataset.marketAdminDelete || button.dataset.marketAdminConfirm;
    if (!id) return;
    const row = this.catalogItems().find(item => item.id === id);
    if (!row) return;

    if (button.dataset.marketAdminDelete) {
      this.modal('删除市场商品？', `<div class="modal-body"><p>确定删除「${esc(row.name)}」？删除后会同步清理该商品的价格走势点位，且不会在重启后自动恢复。</p><p class="form-error" role="alert" tabindex="-1"></p></div><div class="modal-footer"><button type="button" class="secondary" data-close>取消</button><button class="danger" data-market-admin-confirm="${esc(id)}">确认删除</button></div>`);
      return;
    }

    button.disabled = true;
    try {
      if (button.dataset.marketAdminToggle) {
        const payload = this.buildCatalogPayload(row, { published: !row.published });
        await api(`/admin/market/catalog/${encodeURIComponent(row.id)}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await api(`/admin/market/catalog/${encodeURIComponent(row.id)}?version=${row.version}`, { method: 'DELETE' });
        this.closeModal();
      }
      const ok = await this.refresh();
      this.notify(ok ? (button.dataset.marketAdminToggle ? '商品展示状态已更新。' : '商品及走势记录已删除。') : '操作已保存，但刷新列表失败，请刷新页面。');
    } catch (error) {
      this.error(error, document.querySelector('dialog'));
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  }

  buildCatalogPayload(base, overrides = {}) {
    const merged = { ...base, ...overrides };
    return {
      category: merged.category,
      name: merged.name,
      model: merged.model || merged.name,
      aliases: merged.aliases || [],
      brand: merged.brand,
      memory: merged.memory != null && merged.memory !== '' ? Number(merged.memory) : null,
      series: merged.series || '',
      use: merged.use || '',
      specs: merged.specs || {},
      priceMode: merged.priceMode || 'fixed',
      price: merged.price != null && merged.price !== '' ? Number(merged.price) : null,
      minPrice: merged.minPrice != null && merged.minPrice !== '' ? Number(merged.minPrice) : null,
      maxPrice: merged.maxPrice != null && merged.maxPrice !== '' ? Number(merged.maxPrice) : null,
      priceUnit: merged.priceUnit || '元/台',
      monthly8: merged.monthly8 != null ? Number(merged.monthly8) : null,
      hourly: merged.hourly != null ? Number(merged.hourly) : null,
      rentalNote: merged.rentalNote || '',
      stockQty: merged.stockQty != null && merged.stockQty !== '' ? Number(merged.stockQty) : null,
      stockUnit: merged.stockUnit || '台',
      imageUrl: merged.imageUrl || '',
      posters: merged.posters || [],
      sortOrder: Number(merged.sortOrder || 0),
      published: Boolean(merged.published),
      version: Number(merged.version || 0)
    };
  }

  error(error, container) {
    const node = container?.querySelector('.form-error');
    if (error.status === 401) {
      if (node) {
        node.innerHTML = '登录状态已过期，当前输入仍保留。<a href="#/overview" target="_blank" rel="noopener">新窗口登录后再点保存 ↗</a>';
        node.focus();
      } else {
        this.refresh();
      }
      return;
    }
    if (node) {
      if (error.status === 409 && container?.id === 'market-settings-form') {
        node.innerHTML = `${esc(error.message)} <button type="button" class="link-button" data-retry>加载最新配置</button>`;
      } else {
        node.textContent = error.message;
      }
      node.focus();
    }
    else this.notify(error.message);
  }

  async submit(event) {
    const form = event.target;
    if (!['market-edit-form', 'market-settings-form', 'market-history-add-form'].includes(form.id)) return;
    event.preventDefault();
    if (form.dataset.saving || form.dataset.uploading) return;
    const disabledControls = [...form.querySelectorAll('input:disabled,select:disabled,textarea:disabled')];
    disabledControls.forEach(c => c.disabled = false);
    const data = Object.fromEntries(new FormData(form));
    disabledControls.forEach(c => c.disabled = true);
    const submit = form.querySelector('[type="submit"]'), original = submit.textContent;
    form.dataset.saving = 'true';
    submit.textContent = '正在保存…';
    const reenable = [...form.querySelectorAll('input:not(:disabled),select:not(:disabled),textarea:not(:disabled),button:not(:disabled)')];
    reenable.forEach(c => c.disabled = true);

    try {
      if (form.id === 'market-settings-form') {
        await api('/admin/market-settings', { method: 'PUT', body: JSON.stringify({ trafficRate: Number(data.trafficRate), version: Number(form.dataset.version) }) });
        const ok = await this.refresh();
        this.notify(ok ? '流量单价已保存，官网试算会同步更新。' : '流量单价已保存，但刷新列表失败，请刷新页面。');
      } else if (form.id === 'market-history-add-form') {
        const itemId = form.dataset.itemId;
        const editVersion = Number(form.dataset.editVersion || 0);
        const point = {
          date: data.date,
          metric: data.metric,
          basis: data.basis || 'site',
          priceStatus: data.priceStatus,
          price: data.priceStatus === 'fixed' ? (data.price === '' ? null : Number(data.price)) : null,
          minPrice: data.priceStatus === 'range' ? (data.minPrice === '' ? null : Number(data.minPrice)) : null,
          maxPrice: data.priceStatus === 'range' ? (data.maxPrice === '' ? null : Number(data.maxPrice)) : null,
          source: data.source.trim() || 'site',
          note: data.note.trim(),
          version: editVersion
        };
        if (editVersion > 0) {
          await api(`/admin/market/${encodeURIComponent(itemId)}/price-history`, { method: 'PUT', body: JSON.stringify(point) });
        } else {
          await api(`/admin/market/${encodeURIComponent(itemId)}/price-history`, { method: 'POST', body: JSON.stringify([point]) });
        }
        this.closeModal();
        await this.openHistoryModal(itemId);
        this.notify(editVersion > 0 ? '价格点位已更新。' : '价格点位已记录。');
      } else {
        const id = form.dataset.id;
        const existing = id ? this.catalogItems().find(x => x.id === id) || {} : {};
        const specs = {};
        String(data.specs || '').split('\n').forEach(line => {
          const idx = line.indexOf(':');
          if (idx > 0) {
            const k = line.slice(0, idx).trim();
            const v = line.slice(idx + 1).trim();
            if (k && v) specs[k] = v;
          }
        });
        const aliases = String(data.aliases || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
        const imgUrl = String(data.imageUrl || '').trim();
        const preset = officialPosters.find(p => p.thumb === imgUrl);
        let posters = Array.isArray(existing.posters) ? [...existing.posters] : [];
        if (!imgUrl) {
          posters = [];
        } else if (imgUrl !== (existing.imageUrl || '')) {
          const entry = preset
            ? { thumb: preset.thumb, full: preset.full, label: preset.label }
            : { thumb: imgUrl, full: imgUrl, label: data.name.trim() };
          posters = [entry, ...posters.filter(p => p.thumb !== imgUrl && p.thumb !== existing.imageUrl)];
        }

        const isRental = data.category === 'rental';
        const mode = isRental ? 'fixed' : data.priceMode;
        const payload = this.buildCatalogPayload(existing, {
          category: data.category,
          name: data.name.trim(),
          model: data.model.trim() || data.name.trim(),
          aliases,
          brand: data.brand.trim(),
          memory: data.memory === '' ? null : Number(data.memory),
          series: data.series.trim(),
          use: data.use.trim(),
          specs,
          priceMode: mode,
          price: !isRental && mode === 'fixed' && data.price !== '' ? Number(data.price) : null,
          minPrice: !isRental && mode === 'range' && data.minPrice !== '' ? Number(data.minPrice) : null,
          maxPrice: !isRental && mode === 'range' && data.maxPrice !== '' ? Number(data.maxPrice) : null,
          priceUnit: data.priceUnit?.trim() || '元/台',
          monthly8: isRental && data.monthly8 !== '' ? Number(data.monthly8) : null,
          hourly: isRental && data.hourly !== '' ? Number(data.hourly) : null,
          rentalNote: isRental ? (data.rentalNote?.trim() || '') : '',
          stockQty: !isRental && data.stockQty !== '' ? Number(data.stockQty) : null,
          stockUnit: data.stockUnit?.trim() || '台',
          imageUrl: imgUrl,
          posters,
          sortOrder: Number(data.sortOrder),
          published: data.published === 'on',
          version: Number(form.dataset.version)
        });
        if (!payload.name || !payload.brand) throw new Error('商品名称和品牌不能为空。');
        if (payload.category === 'rental' && (payload.monthly8 == null || !Number.isFinite(payload.monthly8) || payload.hourly == null || !Number.isFinite(payload.hourly))) {
          throw new Error('算力租赁必须填写有效的八卡整机月价和单卡小时参考价（如为免费测试请显式填写 0）。');
        }
        await api(id ? `/admin/market/catalog/${encodeURIComponent(id)}` : '/admin/market/catalog', {
          method: id ? 'PUT' : 'POST',
          body: JSON.stringify(payload)
        });
        this.closeModal();
        const ok = await this.refresh();
        this.notify(ok ? '商品已保存，官网和小程序会同步更新。' : '商品已保存，但刷新列表失败，请刷新页面。');
      }
    } catch (error) {
      this.error(error, form);
    } finally {
      if (form.isConnected) {
        delete form.dataset.saving;
        reenable.forEach(c => c.disabled = false);
        submit.textContent = original;
        if (form.id === 'market-edit-form') this.syncEditControls(form);
        if (form.id === 'market-history-add-form') this.syncHistoryControls(form);
      }
    }
  }
}
