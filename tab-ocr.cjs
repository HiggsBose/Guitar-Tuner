'use strict';
const path=require('node:path');
const {fork}=require('node:child_process');
function available(){try{require.resolve('tesseract.js');require.resolve('@tesseract.js-data/eng');return true;}catch{return false;}}
function validatePayload(payload){
  if(!payload||!Number.isInteger(payload.count)||payload.count<1||payload.count>96)throw new Error('候选数量无效，最多 96 个。');
  if(typeof payload.image!=='string'||payload.image.length>2000000||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(payload.image))throw new Error('仅接受有大小限制的 PNG 数字图片。');
  const buffer=Buffer.from(payload.image.slice(22),'base64');
  if(buffer.length<33||buffer.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||buffer.toString('ascii',12,16)!=='IHDR')throw new Error('PNG 图片无效。');
  if(buffer.readUInt32BE(16)!==1024||buffer.readUInt32BE(20)!==Math.ceil(payload.count/8)*96)throw new Error('数字图片尺寸无效。');
  return {image:buffer.toString('base64'),count:payload.count};
}
function recognize(payload,{signal,timeout=45000}={}){
  const input=validatePayload(payload);
  if(!available())return Promise.reject(Object.assign(new Error('识别依赖尚未安装，请在项目目录运行 npm install。'),{status:503}));
  return new Promise((resolve,reject)=>{
    if(signal?.aborted){reject(new Error('识别已取消。'));return;}
    const child=fork(path.join(__dirname,'tab-ocr-worker.cjs'),[],{stdio:['ignore','ignore','ignore','ipc'],execArgv:['--max-old-space-size=192']});
    let finished=false;
    const finish=(error,result)=>{if(finished)return;finished=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);child.kill();error?reject(error):resolve(result);};
    const abort=()=>finish(new Error('识别已取消。'));
    const timer=setTimeout(()=>finish(Object.assign(new Error('识别超时，请缩小选区后重试。'),{status:504})),timeout);
    signal?.addEventListener('abort',abort,{once:true});
    child.on('message',message=>message.ok?finish(null,message.results):finish(new Error('数字识别失败，请更换清晰图片后重试。')));
    child.on('error',()=>finish(new Error('无法启动本机识别服务。')));
    child.on('exit',()=>finish(new Error('识别服务中断，请重试。')));
    child.send(input,error=>{if(error)finish(new Error('无法传递识别任务。'));});
  });
}
module.exports={available,validatePayload,recognize};
