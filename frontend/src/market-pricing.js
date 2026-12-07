export const billingModes = {
  monthly:{label:'包月',unit:'月',periodMonths:1},
  yearly:{label:'包年',unit:'年',periodMonths:12},
  hourly:{label:'按小时',unit:'小时'}, traffic:{label:'按流量',unit:'GB'},
};

export const marketCategories = [
  { key: 'rental', name: '算力租赁', badge: '可租', description: '1–8 卡灵活租用，支持包月、包年、按小时与按流量试算' },
  { key: 'server', name: '整机出售', badge: '在售', description: '现货/定制 GPU 整机服务器，均可定制双卡四卡（水冷/液冷）' },
  { key: 'gpu', name: '显卡', badge: '在售', description: '专业计算卡、加速模组与工作站显卡' },
  { key: 'memory', name: '内存条', badge: '在售', description: 'DDR5 / DDR4 服务器内存条，可批量询价' },
  { key: 'token', name: 'Token', badge: '待上架', description: 'API 与推理 Token 资源即将开放' },
  { key: 'accessory', name: '配件', badge: '待上架', description: '网络、存储与散热等配套硬件即将开放' }
];

export const officialPosters = [
  { id: 'poster-5090-8x', label: 'RTX 5090 八卡高性能主机', thumb: '/assets/posters/poster-5090-8x-thumb.jpg', full: '/assets/posters/poster-5090-8x-full.jpg' },
  { id: 'poster-pro6000d-8x', label: 'PRO 6000D 八卡高性能主机', thumb: '/assets/posters/poster-pro6000d-8x-thumb.jpg', full: '/assets/posters/poster-pro6000d-8x-full.jpg' },
  { id: 'poster-pro6000se-8x', label: 'PRO 6000 SE 八卡高性能主机', thumb: '/assets/posters/poster-pro6000se-8x-thumb.jpg', full: '/assets/posters/poster-pro6000se-8x-full.jpg' },
  { id: 'poster-k100-ai', label: '海光 K100 AI 四卡/八卡主机', thumb: '/assets/posters/poster-k100-ai-thumb.jpg', full: '/assets/posters/poster-k100-ai-full.jpg' },
  { id: 'poster-watercool-2x4x', label: '双卡/四卡水冷整机定制', thumb: '/assets/posters/poster-watercool-2x4x-thumb.jpg', full: '/assets/posters/poster-watercool-2x4x-full.jpg' },
  { id: 'poster-v100-16g-2x', label: 'V100 16G 双卡 SXM 主机', thumb: '/assets/posters/poster-v100-16g-2x-thumb.jpg', full: '/assets/posters/poster-v100-16g-2x-full.jpg' },
  { id: 'poster-v100-16g-4x', label: 'V100 16G 四卡 SXM 主机', thumb: '/assets/posters/poster-v100-16g-4x-thumb.jpg', full: '/assets/posters/poster-v100-16g-4x-full.jpg' },
  { id: 'poster-v100-16g-8x', label: 'V100 16G 八卡 SXM 主机', thumb: '/assets/posters/poster-v100-16g-8x-thumb.jpg', full: '/assets/posters/poster-v100-16g-8x-full.jpg' },
  { id: 'poster-v100-32g-4x', label: 'V100 32G 四卡 SXM 主机', thumb: '/assets/posters/poster-v100-32g-4x-thumb.jpg', full: '/assets/posters/poster-v100-32g-4x-full.jpg' },
  { id: 'poster-v100-32g-8x', label: 'V100 32G 八卡 SXM 主机', thumb: '/assets/posters/poster-v100-32g-8x-thumb.jpg', full: '/assets/posters/poster-v100-32g-8x-full.jpg' },
  { id: 'poster-warranty-3y', label: '三年整机质保与定制方案', thumb: '/assets/posters/poster-warranty-3y-thumb.jpg', full: '/assets/posters/poster-warranty-3y-full.jpg' },
  { id: 'poster-lab-coop', label: '高校与实验室 GPU 合作方案', thumb: '/assets/posters/poster-lab-coop-thumb.jpg', full: '/assets/posters/poster-lab-coop-full.jpg' },
  { id: 'poster-gpu-scenes', label: 'GPU 服务器应用场景', thumb: '/assets/posters/poster-gpu-scenes-thumb.jpg', full: '/assets/posters/poster-gpu-scenes-full.jpg' }
];

export function quoteGpu(gpu,{cards=1,billing='monthly',hours=1,trafficGB=100,trafficRate=0.8}={}) {
  if (!Number.isInteger(cards)||cards<1||cards>8) throw new RangeError('请选择1至8张卡');
  if (!Object.hasOwn(billingModes,billing)) throw new RangeError('未知计费方式');
  const monthly=Math.ceil(gpu.monthly8/8);
  const {periodMonths}=billingModes[billing];
  const unitPrice=periodMonths?monthly*periodMonths:billing==='hourly'?gpu.hourly:trafficRate;
  const usage=billing==='hourly'?hours:billing==='traffic'?trafficGB:1;
  if (!Number.isFinite(usage)||usage<=0) throw new RangeError('用量必须大于0');
  const wholeMachine=cards===8&&Boolean(periodMonths);
  const total=wholeMachine?gpu.monthly8*periodMonths:unitPrice*(billing==='traffic'?1:cards)*usage;
  return {unitPrice,total:Math.round((total+Number.EPSILON)*100)/100,monthly,wholeMachine};
}

export const money = value => new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2}).format(value);

export function formatDisplayYuan(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  if (num >= 10000) {
    const wan = Math.round((num / 10000 + Number.EPSILON) * 100) / 100;
    return `${money(wan)}万`;
  }
  return money(num);
}
