'use strict';
const OCR=require('./tab-ocr.cjs');
function createTabAPI({recognizer=OCR.recognize,available=OCR.available}={}){
  let busy=false;
  const json=(res,status,data)=>{if(!res.destroyed&&!res.writableEnded)res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end(JSON.stringify(data));};
  return async function handle(req,res,pathname){
    if(!pathname.startsWith('/api/tab/'))return false;
    const host=req.headers.host||'';
    if(!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)){json(res,403,{error:'识别服务仅允许本机访问。'});return true;}
    if(req.headers.origin && req.headers.origin!==`http://${host}` || req.headers['sec-fetch-site']==='cross-site'){json(res,403,{error:'请从本机应用页面发起识别。'});return true;}
    if(pathname==='/api/tab/status'&&req.method==='GET'){json(res,200,{available:available(),busy,engine:'local-tesseract',maxCandidates:96});return true;}
    if(pathname!=='/api/tab/recognize'){json(res,404,{error:'接口不存在。'});return true;}
    if(req.method!=='POST'){json(res,405,{error:'请使用 POST。'});return true;}
    if(!String(req.headers['content-type']||'').startsWith('application/json')){json(res,415,{error:'请求格式必须为 JSON。'});return true;}
    if(busy){json(res,429,{error:'正在处理另一张谱子，请稍后重试。'});return true;}
    if(!available()){json(res,503,{error:'请先在项目目录运行 npm install 安装识别依赖。'});return true;}
    busy=true;const controller=new AbortController();
    const cancel=()=>{if(!res.writableEnded)controller.abort();};res.on('close',cancel);
    let timer=setTimeout(()=>{controller.abort();json(res,408,{error:'上传超时，请重试。'});req.destroy();},10000);
    try{
      let size=0;const chunks=[];
      for await(const chunk of req){size+=chunk.length;if(size>2100000){json(res,413,{error:'图片请求过大，请缩小选区。'});req.destroy();return true;}chunks.push(chunk);}
      clearTimeout(timer);timer=null;
      let payload;
      try{payload=JSON.parse(Buffer.concat(chunks).toString('utf8'));OCR.validatePayload(payload);}catch(error){json(res,400,{error:error instanceof SyntaxError?'请求 JSON 无效。':error.message});return true;}
      const results=await recognizer(payload,{signal:controller.signal});
      json(res,200,{results});
    }catch(error){if(!controller.signal.aborted)json(res,error.status||500,{error:error.message||'识别失败，请重试。'});}
    finally{clearTimeout(timer);res.removeListener('close',cancel);busy=false;}
    return true;
  };
}
module.exports={createTabAPI};
