import test from 'node:test';
import assert from 'node:assert/strict';

import * as pricing from '../src/market-pricing.js';
import {readFile} from 'node:fs/promises';
const {market:gpuCatalog}=JSON.parse(await readFile(new URL('../../website/src/main/resources/seed-market.json',import.meta.url),'utf8'));

test('包含公司价目表的全部13款型号与八卡月价', () => {
  assert.deepEqual(gpuCatalog.map(x => [x.id.replace(/^gpu-/,''), x.memory, x.monthly8]), [
    ['4090d',24,7300],['4090',24,9500],['5090',32,16500],['l20',48,13500],
    ['910b2',64,16000],['pro6000d',84,40000],['pro6000',96,54000],
    ['a100',80,39000],['a800',80,36000],['h100',80,95000],
    ['h20-96',96,44000],['h20-141',141,62000],['h200',141,156000],
  ]);
});

test('单卡除不尽时向上补齐到元，1至7卡按单卡价累计', () => {
  assert.equal(typeof pricing.quoteGpu, 'function');
  const gpu = gpuCatalog[0];
  for (let cards=1; cards<=7; cards++) {
    assert.equal(pricing.quoteGpu(gpu, {cards, billing:'monthly'}).total, 913*cards);
  }
  assert.equal(pricing.quoteGpu(gpuCatalog[1], {cards:1, billing:'monthly'}).total, 1188);
});

test('全部型号八卡月价保持公司固定报价', () => {
  for (const gpu of gpuCatalog) {
    assert.equal(pricing.quoteGpu(gpu,{cards:8,billing:'monthly'}).total,gpu.monthly8,gpu.name);
  }
  const custom={monthly8:7300.25,hourly:1.39};
  assert.equal(pricing.quoteGpu(custom,{cards:8,billing:'monthly'}).total,7300.25);
});

test('小时按所选卡数与时长计算并保留分', () => {
  assert.equal(typeof pricing.quoteGpu, 'function');
  const gpu = gpuCatalog[0];
  assert.equal(pricing.quoteGpu(gpu, {cards:3, billing:'hourly', hours:5}).total, 20.85);
  assert.equal(pricing.quoteGpu(gpu, {cards:8, billing:'hourly', hours:5}).total, 55.6);
});

test('公网出网流量只按GB计算，不随GPU卡数重复计费', () => {
  assert.equal(typeof pricing.quoteGpu, 'function');
  const gpu = gpuCatalog[0];
  assert.equal(pricing.quoteGpu(gpu, {cards:1,billing:'traffic',trafficGB:100}).total,80);
  assert.equal(pricing.quoteGpu(gpu, {cards:8,billing:'traffic',trafficGB:100}).total,80);
});

test('拒绝非法卡数、时长、流量以及未知计费方式', () => {
  assert.equal(typeof pricing.quoteGpu, 'function');
  const gpu = gpuCatalog[0];
  for (const cards of [0,9,1.5,NaN]) assert.throws(()=>pricing.quoteGpu(gpu,{cards,billing:'monthly'}));
  assert.throws(()=>pricing.quoteGpu(gpu,{cards:1,billing:'hourly',hours:-1}));
  assert.throws(()=>pricing.quoteGpu(gpu,{cards:1,billing:'traffic',trafficGB:Infinity}));
  assert.throws(()=>pricing.quoteGpu(gpu,{cards:1,billing:'invalid'}));
});

test('采用后台维护的流量单价，修改后不再使用默认价格', () => {
  assert.equal(pricing.quoteGpu(gpuCatalog[0],{cards:8,billing:'traffic',trafficGB:100,trafficRate:1.25}).total,125);
});

test('包年按对应月价乘 12，八卡以固定整机月价为基准', () => {
  assert.equal(pricing.billingModes.yearly.label, '包年');
  assert.equal(pricing.billingModes.yearly.unit, '年');
  const gpu = gpuCatalog.find(row => row.id === 'gpu-4090d');
  assert.equal(pricing.quoteGpu(gpu, {cards:1,billing:'yearly'}).total, 10956);
  assert.equal(pricing.quoteGpu(gpu, {cards:7,billing:'yearly'}).total, 76692);
  assert.equal(pricing.quoteGpu(gpu, {cards:8,billing:'yearly'}).total, 87600);
  assert.equal(pricing.quoteGpu({monthly8:7300.25}, {cards:8,billing:'yearly'}).total, 87603);
});
