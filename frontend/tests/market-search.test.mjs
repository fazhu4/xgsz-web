import test from 'node:test'
import assert from 'node:assert/strict'
import { matchesKeyword } from '../src/market-search.js'
const item = { name:'RTX 4090D', memory:24, brand:'NVIDIA', aliases:['Ada'] }
test('型号支持全角、短横线、反序的显存和品牌组合',()=>{
  for (const keyword of ['４０９０Ｄ','RTX-4090D','24GB 4090D','Ada NVIDIA','']) assert.ok(matchesKeyword(item,keyword),keyword)
})
test('无关关键词和纯标点不命中',()=>{
  for (const keyword of ['48GB 4090D','---','。','A100']) assert.equal(matchesKeyword(item,keyword),false)
})
