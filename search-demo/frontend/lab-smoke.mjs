// Run against the production bundle with intercepted API calls. No Elastic account needed.
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const server = await preview({ preview: { host: '127.0.0.1', port: 4173, strictPort: true } });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    const calls = [], errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/**', async route => {
      const body = route.request().postDataJSON();
      if (!route.request().url().endsWith('/search')) return route.fulfill({json:{ok:true}});
      calls.push(body);
      const hits = (body.rerank === false ? ['b','a'] : ['a','b']).map(id=>({
        id, title:'테스트 '+id, score:1, content:'테스트 본문',
      }));
      await route.fulfill({json:{hits,total:2,experiment:{
        settings:body, elapsedMs:42, rows:2, esql:'FROM demo',
      }}});
    });
    await page.goto('http://127.0.0.1:4173/');
    const button = name => page.getByRole('button',{name});
    const search = page.getByRole('button',{name:'검색',exact:true});
    await page.getByPlaceholder(/검색어를 입력/).fill('휴가');
    await search.click();
    await page.getByText('A · 기준').waitFor();
    await button(/설정 열기/).click();
    await button('Linear').click();
    await page.getByLabel('Jina 재정렬').uncheck();
    await page.getByLabel('결합 후 상한').selectOption('20');
    assert.equal(calls.length,1);
    await search.click();
    await page.getByText('B · 최근').waitFor();
    assert.equal(calls[1].fusion,'linear');
    assert.equal(calls[1].rerank,false);
    assert.equal(calls[1].rerankCandidates,20);
    await page.getByLabel('a 관련성').selectOption('0');
    await page.getByLabel('b 관련성').selectOption('2');
    await page.getByText('nDCG@10 1.000').waitFor();
    const download = page.waitForEvent('download');
    await button('JSON 저장').click();
    assert.equal((await download).suggestedFilename(),'hybrid-experiment.json');
    await page.setViewportSize({width:390,height:850});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
    await button(/3-way 비교/).click();
    await search.click();
    await page.getByText('A · 기준').waitFor();
    assert.equal(calls.length,5);
    assert.equal(calls.find(x=>x.size===5 && x.searchType==='hybrid').fusion,'linear');
    assert.equal(await page.getByText('B · 최근').count(),0);
    assert.deepEqual(errors,[]);
  } finally {
    await server.close();
  }
} finally {
  await browser.close();
}
