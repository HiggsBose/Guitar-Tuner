const assert=require('node:assert/strict');
const fs=require('node:fs');
assert.ok(fs.existsSync('tab-ocr.cjs'),'OCR service module must exist');
const {validatePayload}=require('./tab-ocr.cjs');
function header(w,h){const b=Buffer.alloc(40);Buffer.from('89504e470d0a1a0a','hex').copy(b);b.write('IHDR',12);b.writeUInt32BE(w,16);b.writeUInt32BE(h,20);return 'data:image/png;base64,'+b.toString('base64');}
assert.throws(()=>validatePayload({image:'https://example.com/photo.png',count:1}),/PNG|图片/);
assert.throws(()=>validatePayload({image:header(100000,100000),count:1}),/尺寸/);
assert.throws(()=>validatePayload({image:header(1024,96),count:0}),/数量/);
assert.throws(()=>validatePayload({image:header(1024,96),count:97}),/数量/);
assert.throws(()=>validatePayload({image:'data:image/png;base64,xxx',count:1}),/PNG/);
assert.equal(validatePayload({image:header(1024,96),count:1}).count,1);
console.log('Passed OCR payload boundaries: URLs rejected, PNG signature, dimensions and candidate limits.');
const {Readable}=require('node:stream');
const {EventEmitter}=require('node:events');
const {createTabAPI}=require('./tab-api.cjs');
function request(body='',headers={},method='POST'){
  const req=Readable.from([Buffer.from(body)]);req.headers={host:'localhost:4173','content-type':'application/json',...headers};req.method=method;return req;
}
function response(){const res=new EventEmitter();res.writeHead=(status)=>{res.status=status;return res;};res.end=(body)=>{res.body=JSON.parse(body);res.writableEnded=true;return res;};return res;}
(async()=>{
  const payload=JSON.stringify({image:header(1024,96),count:1});
  let calls=0;
  const api=createTabAPI({available:()=>true,recognizer:async()=>{calls++;return [{id:0,text:'12',confidence:91}];}});
  async function run(body=payload,headers={},method='POST',route='/api/tab/recognize',handler=api){const res=response();await handler(request(body,headers,method),res,route);return res;}
  assert.equal((await run()).body.results[0].text,'12');assert.equal(calls,1);
  assert.equal((await run('',{},'GET','/api/tab/status')).body.available,true);
  assert.equal((await run(payload,{host:'evil.example'})).status,403);
  assert.equal((await run(payload,{origin:'https://evil.example'})).status,403);
  assert.equal((await run(payload,{'sec-fetch-site':'cross-site'})).status,403);
  assert.equal((await run(payload,{'content-type':'text/plain'})).status,415);
  assert.equal((await run(payload,{},'GET')).status,405);
  assert.equal((await run('{broken')).status,400);
  assert.equal((await run('x'.repeat(2100001))).status,413);
  assert.equal((await run()).status,200,'oversize request must release busy slot');
  assert.equal((await run(payload,{},'POST','/api/tab/recognize',createTabAPI({available:()=>false}))).status,503);
  assert.equal(await api(request(),response(),'/index.html'),false);
  let started;const ready=new Promise(resolve=>started=resolve);
  const pendingAPI=createTabAPI({available:()=>true,recognizer:(_,{signal})=>new Promise((resolve,reject)=>{started();signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true});})});
  const res=response();const pending=pendingAPI(request(payload),res,'/api/tab/recognize');await ready;
  assert.equal((await run(payload,{},'POST','/api/tab/recognize',pendingAPI)).status,429);
  res.destroyed=true;res.emit('close');await pending;
  assert.equal((await run('',{},'GET','/api/tab/status',pendingAPI)).body.busy,false);
  console.log('Passed OCR API: success, local origin, methods, content type, malformed/oversize payloads, unavailable engine, concurrency, cancellation and busy reset.');
})().catch(error=>{console.error(error);process.exitCode=1;});
