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
    let failNext = false, stall = false;
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/**', async route => {
      const body = route.request().postDataJSON();
      if (!route.request().url().endsWith('/search')) return route.fulfill({json:{ok:true}});
      calls.push(body);
      if (stall) return;
      if (failNext) {
        failNext = false;
        return route.fulfill({status:503,json:{error:'mock'}});
      }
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
    await button('English').click();
    await button(/First day onboarding/).click();
    assert.equal(await page.getByRole('textbox',{name:'Query'}).inputValue(),'First day onboarding');
    await button(/^FUSE/).click();
    await page.getByText(/semantic weights/).waitFor();
    assert.equal(calls.length,0);
    await page.getByRole('button',{name:/^Hybrid .*BM25/}).click();
    await button('한국어').click();
    await page.getByPlaceholder(/검색어를 입력/).fill('휴가');
    await search.click();
    await page.getByText('A · 기준').waitFor();
    await button(/설정 열기/).click();
    await page.getByLabel('제목 가중치').focus();
    await page.getByRole('tooltip').filter({hasText:'가중치를 높이면'}).first().waitFor();
    await button('Linear').click();
    await page.getByLabel('Jina 재정렬').uncheck();
    await page.getByLabel('결합 후 상한').selectOption('20');
    assert.equal(calls.length,1);
    await search.click();
    await page.getByText('B · 최근').waitFor();
    assert.equal(calls[1].fusion,'linear');
    assert.equal(calls[1].rerank,false);
    assert.equal(calls[1].rerankCandidates,20);
    await page.getByText('↑ 1',{exact:true}).waitFor();
    await page.getByText('↓ 1',{exact:true}).waitFor();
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
    await page.getByText(/BM25 #2/).waitFor();
    await button('발표 모드').click();
    await button('발표 종료').waitFor();
    assert.equal(await page.getByText('A · 기준').isVisible(),false);
    await button('발표 종료').click();
    await page.getByText('A · 기준').waitFor();
    await button('일괄 벤치마크').click();
    const bench = page.getByTestId('benchmark');
    const upload = data => bench.locator('input[type=file]').setInputFiles({
      name:'manual.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(data)),
    });
    await bench.getByText('검색 20회',{exact:true}).waitFor();
    await upload([]);
    await bench.getByRole('alert').waitFor();
    assert.equal(await button('정답 세트를 불러오세요').isDisabled(),true);
    await upload([{query:'테스트',relevant:[{title:'테스트 b',grade:2}]}]);
    await bench.getByText('검색 4회',{exact:true}).waitFor();
    assert.equal(calls.length,5);
    const run = button('벤치마크 실행');
    await run.click();
    await bench.getByText(/실행 완료 · 4\/4/).waitFor();
    assert.equal(calls.length,9);
    assert.equal(calls[7].fusion,'rrf');
    assert.equal(calls[8].fusion,'linear');
    await bench.getByText('0.631',{exact:true}).first().waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
    await button('English').click();
    await bench.getByText('Quality, latency and cost').waitFor();
    await bench.getByText('Estimate cost with unit prices').click();
    await bench.getByLabel('Per semantic query').fill('2');
    await bench.getByLabel('Per rerank candidate').fill('1');
    await bench.getByRole('button',{name:'Select Vector',exact:true}).focus();
    await page.keyboard.press('Enter');
    await bench.getByText(/Est. per query 2/).waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
    await button('한국어').click();
    assert.equal(calls.length,9);
    const report = page.waitForEvent('download');
    await button('결과 JSON').click();
    assert.equal((await report).suggestedFilename(),'search-benchmark.json');
    await page.setViewportSize({width:1280,height:850});
    await bench.getByLabel('Hybrid 자동 탐색').check();
    await bench.getByLabel('p95 상한').fill('0');
    assert.equal(await run.isDisabled(),true);
    await bench.getByLabel('p95 상한').fill('60000');
    await bench.getByText('검색 6회',{exact:true}).waitFor();
    await run.click();
    await bench.getByText(/실행 완료 · 6.6/).waitFor();
    await bench.getByText('기준 실험 대비 변화').waitFor();
    await bench.getByText('p95 · 짧을수록 좋음').waitFor();
    await bench.getByText(/Hybrid 기준 대비/).waitFor();
    await button('발표 모드').click();
    await bench.getByText('품질 · 지연 시간 · 비용').waitFor();
    assert.equal(await bench.getByText('평가 설정').isVisible(),false);
    assert.equal(await button('추천 설정 적용').count(),0);
    await button('발표 종료').click();
    await button('추천 설정 적용').click();
    assert.equal(await bench.getByLabel('Hybrid 자동 탐색').isChecked(),false);
    await bench.getByLabel('표시할 결과').selectOption({index:1});
    await bench.getByText(/실행 완료 · 4.4/).waitFor();
    await page.setViewportSize({width:390,height:850});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
    await page.setViewportSize({width:1280,height:850});
    failNext = true;
    await run.click();
    await bench.getByText(/일부 실패/).waitFor();
    await bench.getByText(/공통 성공 0\/1/).waitFor();
    stall = true;
    const pending = page.waitForRequest('**/api/search');
    await run.click();
    await pending;
    await button('실행 중지').click();
    await bench.getByText(/중지됨/).waitFor();
    await button('이력 지우기').click();
    await bench.getByText('시작 가이드').waitFor();
    await button('검색 실험').click();
    await page.getByText('A · 기준').waitFor();
    await page.setViewportSize({width:390,height:850});
    await button('English').click();
    await button('Open AI assistant').click();
    await button('Close chat').waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
    await button('Close chat').click();
    await page.reload();
    await button('한국어').waitFor();
    assert.deepEqual(errors,[]);
  } finally {
    await server.close();
  }
} finally {
  await browser.close();
}
