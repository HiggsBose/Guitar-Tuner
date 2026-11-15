const assert=require('node:assert/strict');
const fs=require('node:fs');
const {recognize}=require('./tab-ocr.cjs');
(async()=>{
  const payload={image:'data:image/png;base64,'+fs.readFileSync('tests/fixtures/tab-digits.png').toString('base64'),count:8};
  const result=await recognize(payload);
  assert.deepEqual(result.map(r=>r.text),['0','3','7','12','24','5','10','2']);
  const extracted=await recognize({image:'data:image/png;base64,'+fs.readFileSync('tests/fixtures/tab-extracted-digits.png').toString('base64'),count:17});
  assert.deepEqual(extracted.map(r=>r.text),['0','3','3','1','2','0','0','3','3','0','0','2','0','2','2','0','3']);
  const browser=await recognize({image:'data:image/png;base64,'+fs.readFileSync('tests/fixtures/tab-browser-digits.png').toString('base64'),count:16});
  assert.deepEqual(browser.map(r=>r.text),['0','3','3','12','0','0','3','3','0','0','2','0','2','2','0','3']);
  const controller=new AbortController();controller.abort();await assert.rejects(recognize(payload,{signal:controller.signal}),/取消/);
  await assert.rejects(recognize(payload,{timeout:1}),/超时/);
  console.log('Passed real OCR: eight printed fret images including open strings/two digits, cancellation and timeout.');
})().catch(error=>{console.error(error);process.exitCode=1;});
