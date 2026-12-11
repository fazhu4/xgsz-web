const api = require('../../utils/api');
const { money, formatYuan } = require('../../utils/market');

const CAT_NAMES = {
  rental: '租赁',
  server: '整机',
  gpu: '显卡',
  memory: '内存',
  token: 'Token',
  accessory: '配件'
};

function pointNumericValue(p) {
  if (p.price != null) return Number(p.price);
  if (p.priceStatus === 'range' && p.minPrice != null && p.maxPrice != null) {
    return (Number(p.minPrice) + Number(p.maxPrice)) / 2;
  }
  return null;
}

function formatPointPrice(p) {
  if (p.price != null) return '¥' + money(p.price) + ' ' + (p.unit || '');
  if (p.priceStatus === 'range' && p.minPrice != null && p.maxPrice != null) {
    return '¥' + money(p.minPrice) + '–' + money(p.maxPrice) + ' ' + (p.unit || '') + '（区间）';
  }
  return '暂无报价';
}

function seriesDisplayName(s) {
  if (s.category === 'rental' && s.memory && !String(s.name || '').includes(String(s.memory))) {
    return s.name + ' ' + s.memory + 'G';
  }
  return s.name;
}

Component({
  properties: {
    keyword: { type: String, value: '', observer: 'scheduleFetch' },
    itemId: { type: String, value: '', observer: 'scheduleFetch' },
    category: { type: String, value: '' },
    collapsible: { type: Boolean, value: true },
    defaultExpanded: { type: Boolean, value: false }
  },

  data: {
    visible: false,
    expanded: false,
    loading: false,
    error: '',
    seriesList: [],
    activeSeries: 0,
    hasNumericPoints: false,
    titleText: '',
    subtitleText: '',
    selectedPointText: '',
    singlePointHint: ''
  },

  lifetimes: {
    attached() {
      this._seq = 0;
      this._plotted = [];
      if (this.properties.defaultExpanded) {
        this.setData({ expanded: true });
      }
      this.scheduleFetch();
    },
    detached() {
      clearTimeout(this._timer);
      this._seq = (this._seq || 0) + 1;
    }
  },

  methods: {
    scheduleFetch() {
      clearTimeout(this._timer);
      const kw = String(this.properties.keyword || '').trim();
      const itemId = String(this.properties.itemId || '').trim();
      if (!kw && !itemId) {
        this._seq = (this._seq || 0) + 1;
        this.setData({ visible: false, seriesList: [], error: '', loading: false });
        return;
      }
      this.setData({
        visible: true,
        expanded: this.properties.defaultExpanded ? true : this.data.expanded,
        titleText: itemId ? '价格走势' : '「' + kw + '」价格走势',
        subtitleText: '正在读取行情…'
      });
      this._timer = setTimeout(() => this.fetchHistory(), 220);
    },

    reload() {
      this.fetchHistory();
    },

    fetchHistory() {
      const kw = String(this.properties.keyword || '').trim();
      const itemId = String(this.properties.itemId || '').trim();
      if (!kw && !itemId) return;
      const seq = ++this._seq;
      this.setData({ loading: true, error: '' });
      const params = itemId
        ? { itemId, category: this.properties.category || '' }
        : { keyword: kw };

      api.getPriceHistory(params).then((res) => {
        if (seq !== this._seq) return;
        const raw = (res && res.series) || [];
        if (!raw.length) {
          this.setData({ visible: false, loading: false, seriesList: [] });
          return;
        }
        const multiUnits = raw.length > new Set(raw.map(s => s.itemId + '|' + s.metric)).size;
        const seriesList = raw.map((s, idx) => {
          const cName = CAT_NAMES[s.category] || s.category;
          const displayName = seriesDisplayName(s);
          const baseTitle = itemId ? (s.metricLabel || displayName) : (displayName + ' · ' + cName);
          const tabTitle = multiUnits && s.unit ? baseTitle + ' (' + s.unit + ')' : baseTitle;
          return Object.assign({}, s, {
            displayName,
            key: s.itemId + '-' + s.metric + '-' + s.basis + '-' + idx,
            tabTitle
          });
        });
        this.setData({ visible: true, loading: false, seriesList, activeSeries: 0 });
        this.syncCurrentSeries(seriesList[0], -1);
      }).catch((err) => {
        if (seq !== this._seq) return;
        this.setData({
          loading: false,
          error: (err && err.message) || '走势加载失败',
          subtitleText: '走势暂不可用'
        });
      });
    },

    toggleExpand() {
      if (!this.properties.collapsible) return;
      const next = !this.data.expanded;
      this.setData({ expanded: next });
      if (next && this.data.seriesList.length) {
        this.syncCurrentSeries(this.data.seriesList[this.data.activeSeries], -1);
      }
    },

    selectSeries(event) {
      const idx = Number(event.currentTarget.dataset.index);
      const series = this.data.seriesList[idx];
      if (!series) return;
      this.setData({ activeSeries: idx });
      this.syncCurrentSeries(series, -1);
    },

    syncCurrentSeries(series, pointIdx) {
      if (!series) return;
      const points = series.points || [];
      const numeric = points.filter(p => pointNumericValue(p) != null);
      const quote = series.currentQuote || {};
      const quoteUnit = quote.unit || series.unit;
      const quoteText = quote.price != null
        ? '当前挂牌 ¥' + formatYuan(quote.price) + ' ' + quoteUnit
        : (quote.priceMode === 'range' && quote.minPrice != null && quote.maxPrice != null)
          ? '当前参考区间 ¥' + formatYuan(quote.minPrice) + '–' + formatYuan(quote.maxPrice) + ' ' + quoteUnit
          : '当前暂无公开报价';
      const subtitleText = (series.displayName || series.name) + ' · ' + quoteText;
      const idx = pointIdx >= 0 && pointIdx < points.length ? pointIdx : points.length - 1;
      const pt = points[idx];
      const selectedPointText = pt
        ? pt.date + ' · ' + formatPointPrice(pt) + (pt.label ? ' · ' + pt.label : '')
        : quoteText;
      const singlePointHint = points.length < 2
        ? '当前仅含挂牌基准点，后台调价或接入外部点位后自动连成折线'
        : '左右滑动或点击曲线节点查看各日报价';

      this.setData({
        hasNumericPoints: numeric.length > 0,
        subtitleText,
        selectedPointText,
        singlePointHint
      });

      if (this.data.expanded && numeric.length > 0) {
        wx.nextTick(() => this.drawCanvas(series, idx));
      }
    },

    drawCanvas(series, selectedIdx) {
      const points = series.points || [];
      const numeric = points.filter(p => pointNumericValue(p) != null);
      if (!numeric.length) return;

      this.createSelectorQuery().select('#trendCanvas').fields({ node: true, size: true }).exec((res) => {
        const target = res && res[0];
        if (!target || !target.node || !target.width || !target.height) return;
        const canvas = target.node;
        const width = target.width;
        const height = target.height;
        const dpr = (wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : wx.getSystemInfoSync().pixelRatio) || 2;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, width, height);

        const pad = { l: 48, r: 16, t: 16, b: 24 };
        const pw = width - pad.l - pad.r;
        const ph = height - pad.t - pad.b;

        const prices = numeric.reduce((acc, p) => {
          if (p.priceStatus === 'range' && p.minPrice != null && p.maxPrice != null) {
            acc.push(Number(p.minPrice), Number(p.maxPrice));
          } else {
            acc.push(pointNumericValue(p));
          }
          return acc;
        }, []);
        let minP = Math.min(...prices);
        let maxP = Math.max(...prices);
        if (minP === maxP) {
          const delta = Math.max(100, Math.round(minP * 0.1));
          minP = Math.max(0, minP - delta);
          maxP = maxP + delta;
        } else {
          const span = maxP - minP;
          minP = Math.max(0, minP - span * 0.14);
          maxP = maxP + span * 0.14;
        }

        const ts = d => new Date(d + 'T00:00:00Z').getTime();
        const tMin = points.length > 1 ? ts(points[0].date) : ts(points[0].date) - 86400000;
        const tMax = points.length > 1 ? ts(points[points.length - 1].date) : ts(points[0].date) + 86400000;
        const xOf = d => points.length <= 1 ? pad.l + pw / 2 : pad.l + ((ts(d) - tMin) / Math.max(1, tMax - tMin)) * pw;
        const yOf = v => pad.t + ph - ((Number(v) - minP) / Math.max(1e-6, maxP - minP)) * ph;

        // Grid lines + Y labels
        ctx.strokeStyle = '#e3eded';
        ctx.lineWidth = 1;
        ctx.fillStyle = '#546e75';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        [minP, (minP + maxP) / 2, maxP].forEach((val) => {
          const y = yOf(val);
          ctx.beginPath();
          ctx.setLineDash([3, 3]);
          ctx.moveTo(pad.l, y);
          ctx.lineTo(width - pad.r, y);
          ctx.stroke();
          ctx.fillText(formatYuan(val), pad.l - 6, y);
        });
        ctx.setLineDash([]);

        // Line segments (split at unquoted points)
        const plotted = [];
        let seg = [];
        const flushSeg = () => {
          if (seg.length >= 2) {
            ctx.beginPath();
            seg.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
            ctx.strokeStyle = '#087f78';
            ctx.lineWidth = 2.2;
            ctx.stroke();

            ctx.lineTo(seg[seg.length - 1].x, pad.t + ph);
            ctx.lineTo(seg[0].x, pad.t + ph);
            ctx.closePath();
            ctx.fillStyle = 'rgba(8, 127, 120, 0.09)';
            ctx.fill();
          }
          seg = [];
        };

        points.forEach((p, idx) => {
          const x = xOf(p.date);
          const num = pointNumericValue(p);
          if (num != null) {
            const y = yOf(num);
            const ptObj = { x, y, idx, p, hasVal: true };
            seg.push(ptObj);
            plotted.push(ptObj);
          } else {
            flushSeg();
            plotted.push({ x, y: pad.t + ph - 5, idx, p, hasVal: false });
          }
        });
        flushSeg();
        this._plotted = plotted;

        // Points
        plotted.forEach((pt) => {
          const active = pt.idx === selectedIdx;
          if (pt.p.priceStatus === 'range' && pt.p.minPrice != null && pt.p.maxPrice != null) {
            ctx.beginPath();
            ctx.moveTo(pt.x, yOf(pt.p.maxPrice));
            ctx.lineTo(pt.x, yOf(pt.p.minPrice));
            ctx.strokeStyle = 'rgba(8, 127, 120, 0.45)';
            ctx.lineWidth = 3;
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, active ? 5 : 3.5, 0, Math.PI * 2);
          if (!pt.hasVal) {
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#8fa3a8';
            ctx.lineWidth = 1.5;
          } else {
            ctx.fillStyle = active ? '#087f78' : '#ffffff';
            ctx.strokeStyle = '#087f78';
            ctx.lineWidth = 2;
          }
          ctx.fill();
          ctx.stroke();
        });

        // X date labels
        ctx.fillStyle = '#546e75';
        ctx.font = '10px sans-serif';
        ctx.textBaseline = 'bottom';
        if (points.length === 1) {
          ctx.textAlign = 'center';
          ctx.fillText(points[0].date, xOf(points[0].date), height - 4);
        } else {
          ctx.textAlign = 'left';
          ctx.fillText(points[0].date, pad.l, height - 4);
          ctx.textAlign = 'right';
          ctx.fillText(points[points.length - 1].date, width - pad.r, height - 4);
        }
      });
    },

    onCanvasTouch(event) {
      if (!this._plotted || !this._plotted.length) return;
      const touch = event.touches && event.touches[0];
      if (!touch) return;
      const tx = touch.x;
      let nearest = this._plotted[0];
      let minDist = Math.abs(tx - nearest.x);
      for (let i = 1; i < this._plotted.length; i++) {
        const d = Math.abs(tx - this._plotted[i].x);
        if (d < minDist) {
          minDist = d;
          nearest = this._plotted[i];
        }
      }
      const series = this.data.seriesList[this.data.activeSeries];
      if (series && nearest) {
        this.syncCurrentSeries(series, nearest.idx);
      }
    }
  }
});
