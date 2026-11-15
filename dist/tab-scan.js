(() => {
  'use strict';
  const $=id=>document.getElementById(id), S=TabScore;
  let source=null, working=null, originalCrop=null, crop={x:0,y:0,w:1,h:1}, score=null, selected=0;
  let generation=0, controller=null, busy=false, activeTool='tuner', dragStart=null, serviceGeneration=0;
  const player=new TabPlayer((running,pending,text)=>{
    $('scanPlayLabel').textContent=pending?'取消启动':running?'停止试听':'试听校对稿';
    $('scanPlay').classList.toggle('recording',running||pending);
    $('scanPlay').disabled=!(running||pending)&&(!score?.confirmed||!score?.events.length);
    if(text)$('scanPlaybackStatus').textContent=text;
    if(!running&&!pending)document.querySelectorAll('#scanEvents button').forEach(b=>b.classList.remove('playing'));
  },index=>{selected=index;renderSelection();document.querySelectorAll('#scanEvents button').forEach((b,i)=>b.classList.toggle('playing',i===index));});
  function status(text){$('scanStatus').textContent=text;}
  function error(text){$('scanError').hidden=!text;$('scanError').textContent=text||'';}
  function cancel(text){generation++;controller?.abort();controller=null;busy=false;$('scanRecognize').disabled=!source;$('scanCancel').hidden=true;if(text)status(text);}
  function stopAndUnconfirm(){player.stop();if(score)score.confirmed=false;}
  // Stop before typing, not only on change/blur: the playback cursor also selects events.
  $('scanEditor').addEventListener('focusin',()=>{if(player.running||player.pending)player.stop('已暂停试听，可以校对当前项。');});
  function clearScore(){player.stop('完成识别与校对后，开始试听。');score=null;originalCrop=null;selected=0;$('scanResult').hidden=true;$('scanConfirm').checked=false;$('scanConfirm').disabled=true;$('scanPlay').disabled=true;}
  function makeCanvas(width,height){const c=document.createElement('canvas');c.width=width;c.height=height;return c;}
  function installSource(canvas,name){
    cancel();clearScore();source=canvas;crop={x:0,y:0,w:1,h:1};$('scanRotation').value='0';$('scanAngle').textContent='0°';
    $('scanEmpty').hidden=true;$('scanWorkspace').hidden=false;$('scanFileName').textContent=name;
    error('');rotate();$('scanRecognize').disabled=false;status('拖动框选完整六条谱线与少量小节，再点击识别选区。');
  }
  function rotate(){
    if(!source)return;
    working=makeCanvas(source.width,source.height);const ctx=working.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,working.width,working.height);
    ctx.translate(working.width/2,working.height/2);ctx.rotate(Number($('scanRotation').value)*Math.PI/180);ctx.drawImage(source,-source.width/2,-source.height/2);
    $('scanAngle').textContent=$('scanRotation').value+'°';drawCrop();syncCropInputs();
  }
  function syncCropInputs(){for(const [id,key] of [['scanCropX','x'],['scanCropY','y'],['scanCropW','w'],['scanCropH','h']])$(id).value=String(Math.round(crop[key]*1000)/10);}
  function drawCrop(){
    if(!working)return;const canvas=$('scanCanvas');canvas.width=working.width;canvas.height=working.height;const ctx=canvas.getContext('2d');ctx.drawImage(working,0,0);
    const x=crop.x*canvas.width,y=crop.y*canvas.height,w=crop.w*canvas.width,h=crop.h*canvas.height;
    ctx.fillStyle='rgba(13,25,16,.48)';ctx.fillRect(0,0,canvas.width,y);ctx.fillRect(0,y+h,canvas.width,canvas.height-y-h);ctx.fillRect(0,y,x,h);ctx.fillRect(x+w,y,canvas.width-x-w,h);
    ctx.strokeStyle='#93b75c';ctx.lineWidth=Math.max(2,canvas.width/350);ctx.strokeRect(x+1,y+1,w-2,h-2);
  }
  const point=event=>{const rect=$('scanCanvas').getBoundingClientRect();return{x:Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width)),y:Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height))};};
  $('scanCanvas').addEventListener('pointerdown',event=>{if(!working||busy)return;dragStart=point(event);$('scanCanvas').setPointerCapture(event.pointerId);});
  $('scanCanvas').addEventListener('pointermove',event=>{
    if(!dragStart)return;const p=point(event);crop={x:Math.min(p.x,dragStart.x),y:Math.min(p.y,dragStart.y),w:Math.max(.01,Math.abs(p.x-dragStart.x)),h:Math.max(.01,Math.abs(p.y-dragStart.y))};
    crop.w=Math.min(crop.w,1-crop.x);crop.h=Math.min(crop.h,1-crop.y);drawCrop();syncCropInputs();
  });
  for(const type of ['pointerup','pointercancel'])$('scanCanvas').addEventListener(type,()=>{dragStart=null;});
  for(const id of ['scanCropX','scanCropY','scanCropW','scanCropH'])$(id).addEventListener('change',()=>{
    const values=['scanCropX','scanCropY','scanCropW','scanCropH'].map(k=>Number($(k).value)/100);
    if(values.some(v=>!Number.isFinite(v))||values[0]<0||values[1]<0||values[2]<=0||values[3]<=0||values[0]+values[2]>1.001||values[1]+values[3]>1.001){error('选区必须在照片范围内，宽度和高度大于 0。');syncCropInputs();return;}
    crop={x:values[0],y:values[1],w:values[2],h:values[3]};error('');drawCrop();
  });
  $('scanRotation').addEventListener('input',()=>{if(busy)cancel('角度已改变，请重新识别。');rotate();});
  $('scanResetCrop').addEventListener('click',()=>{cancel();crop={x:0,y:0,w:1,h:1};drawCrop();syncCropInputs();});
  $('scanFile').addEventListener('change',async event=>{
    const file=event.target.files[0];if(!file)return;cancel();const token=generation;
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024){error('请选择不超过 10 MB 的 JPG、PNG 或 WebP 图片。');event.target.value='';return;}
    const url=URL.createObjectURL(file);
    try{
      const image=new Image();image.src=url;await image.decode();if(token!==generation)return;
      if(image.naturalWidth*image.naturalHeight>24000000)throw new Error('图片超过 2400 万像素，请先裁剪或缩小。');
      const factor=Math.min(1,1800/Math.max(image.naturalWidth,image.naturalHeight)),canvas=makeCanvas(Math.round(image.naturalWidth*factor),Math.round(image.naturalHeight*factor));
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);installSource(canvas,file.name);
    }catch(e){if(token===generation)error(e.message?.includes('像素')?e.message:'图片无法解码，请换成 JPG 或 PNG 后重试。');}
    finally{URL.revokeObjectURL(url);event.target.value='';}
  });
  $('scanExample').addEventListener('click',()=>{
    const canvas=makeCanvas(1200,320),ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,1200,320);ctx.fillStyle='#333';ctx.font='18px Arial';ctx.fillText('PRINTED TAB / TWO BARS / STANDARD TUNING',40,36);
    ctx.strokeStyle='#222';ctx.lineWidth=1;ctx.beginPath();for(let s=0;s<6;s++){ctx.moveTo(40,90+s*32);ctx.lineTo(1160,90+s*32);}for(const x of [40,600,1160]){ctx.moveTo(x,90);ctx.lineTo(x,250);}ctx.stroke();
    // These values draw a picture only. Recognition never reads this array or pre-fills its result.
    const notes=[[6,0],[5,2],[4,2],[3,0],[2,0],[1,0],[2,3],[1,3],[6,3],[5,2],[4,0],[3,0],[2,3],[1,3],[1,12],[1,0]];
    notes.forEach(([string,fret],i)=>{const x=85+(i%8)*67+(i>=8?560:0),y=90+(string-1)*32;ctx.font='27px Arial';const width=ctx.measureText(String(fret)).width;ctx.fillStyle='#fff';ctx.fillRect(x-width/2-5,y-17,width+10,34);ctx.fillStyle='#111';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(fret),x,y+1);});
    ctx.textAlign='left';ctx.font='15px Arial';ctx.fillStyle='#555';ctx.fillText('Demo image — fret numbers only. Check rhythm before playback.',40,294);
    installSource(canvas,'自制示例 · 两小节（真实 OCR）');
  });
  function cropped(){
    const x=Math.round(crop.x*working.width),y=Math.round(crop.y*working.height),w=Math.min(working.width-x,Math.round(crop.w*working.width)),h=Math.min(working.height-y,Math.round(crop.h*working.height));
    const canvas=makeCanvas(w,h);canvas.getContext('2d').drawImage(working,x,y,w,h,0,0,w,h);return canvas;
  }
  function atlas(analysis){
    const clean=makeCanvas(analysis.width,analysis.height),ctx=clean.getContext('2d'),pixels=ctx.createImageData(clean.width,clean.height);
    for(let i=0;i<analysis.clean.length;i++){pixels.data[i*4]=pixels.data[i*4+1]=pixels.data[i*4+2]=analysis.clean[i]?0:255;pixels.data[i*4+3]=255;}ctx.putImageData(pixels,0,0);
    const grid=makeCanvas(1024,Math.ceil(analysis.candidates.length/8)*96),g=grid.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,grid.width,grid.height);g.imageSmoothingEnabled=false;
    analysis.candidates.forEach((c,i)=>{const scale=Math.min(48/c.height,96/c.width),w=c.width*scale,h=c.height*scale;g.drawImage(clean,c.x,c.y,c.width,c.height,i%8*128+64-w/2,Math.floor(i/8)*96+48-h/2,w,h);});
    return grid.toDataURL('image/png');
  }
  $('scanRecognize').addEventListener('click',async()=>{
    if(!working||busy||activeTool!=='scan')return;cancel();clearScore();error('');const token=generation;busy=true;$('scanRecognize').disabled=true;$('scanCancel').hidden=false;controller=new AbortController();
    let timeout;
    try{
      status('正在定位六条谱线与小节…');const image=cropped(),analysis=TabImage.analyze(image.getContext('2d').getImageData(0,0,image.width,image.height));
      status(`找到 ${analysis.measureCount} 小节、${analysis.candidates.length} 个数字候选，正在本机识别…`);
      timeout=setTimeout(()=>controller?.abort(),55000);
      const response=await fetch('./api/tab/recognize',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({image:atlas(analysis),count:analysis.candidates.length}),signal:controller.signal});
      const data=await response.json().catch(()=>({error:'当前站点没有识别服务。请在项目目录运行 npm install，然后 npm start。'}));
      if(token!==generation)return;if(!response.ok)throw new Error(data.error||'识别服务暂时不可用。');
      if(!Array.isArray(data.results))throw new Error('识别服务没有返回有效结果，请重试。');
      score=S.fromRecognition(analysis.candidates,data.results,analysis.spacing,analysis.measureCount);originalCrop=image;selected=0;
      score.bpm=Number($('scanBpm').value)||80;score.capo=Number($('scanCapo').value)||0;[score.beats,score.unit]=$('scanMeter').value.split('/').map(Number);score=S.normalize(score);
      renderScore();status(`已生成 ${score.events.length} 个发音位置。请核对品位和时值，尤其是「?」和低置信度项。`);
    }catch(e){if(token===generation){error(e.name==='AbortError'?'识别超时或已取消，请缩小选区后重试。':e.message==='Failed to fetch'?'无法连接本机识别服务，请保持 npm start 运行。':e.message);status('本次识别未完成，可调整选区后重试。');}}
    finally{clearTimeout(timeout);if(token===generation){busy=false;controller=null;$('scanRecognize').disabled=false;$('scanCancel').hidden=true;}}
  });
  $('scanCancel').addEventListener('click',()=>cancel('识别已取消，可以重新选择照片或选区。'));
  function renderScore(){
    if(!score)return;$('scanResult').hidden=false;selected=Math.max(0,Math.min(selected,score.events.length-1));
    $('scanResultSummary').textContent=`${score.measureCount} 小节 · ${score.events.length} 个发音位置 · ${score.events.filter(e=>!e.reviewed).length} 项待校对`;
    $('scanConfirm').disabled=!score.events.length;$('scanConfirm').checked=score.confirmed;$('scanPlay').disabled=!score.confirmed||!score.events.length;
    $('scanBpm').value=score.bpm;$('scanCapo').value=score.capo;
    const meter=`${score.beats}/${score.unit}`;
    if(![...$('scanMeter').options].some(option=>option.value===meter))$('scanMeter').add(new Option(meter,meter));
    $('scanMeter').value=meter;
    $('scanEvents').replaceChildren(...score.events.map((event,index)=>{const button=document.createElement('button');button.textContent=`${event.measure}.${index+1} ${event.reviewed?'✓':'◆'}`;button.className=event.reviewed?'':'unreviewed';button.setAttribute('aria-label',`第 ${index+1} 项，第 ${event.measure} 小节，${event.reviewed?'已确认':'待校对'}`);button.addEventListener('click',()=>{player.stop();selected=index;renderSelection();});return button;}));
    $('scanIssues').replaceChildren(...S.issues(score).map(text=>{const li=document.createElement('li');li.textContent=text;return li;}));
    $('scanAddBar').disabled=score.measureCount>=4;$('scanAddEvent').disabled=score.events.length>=96;
    renderSelection();
  }
  function renderSelection(){
    if(!score)return;const event=score.events[selected];$('scanEditor').hidden=!event;
    [...$('scanEvents').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===selected)));
    if(event){
      $('scanEventTitle').textContent=`第 ${selected+1} 项 · ${event.frets.every(f=>f==='')?'休止':event.reviewed?'已校对':'待校对'}`;
      $('scanConfidence').textContent=event.source.length?`数字参考置信度 ${Math.round(event.confidence)}%`:'手动编辑 / 已导入';
      for(let i=1;i<=6;i++){$('scanFret'+i).value=event.frets[i-1];$('scanFret'+i).classList.toggle('unknown',event.frets[i-1]==='?');}
      $('scanDuration').value=event.duration;$('scanEventMeasure').replaceChildren(...Array.from({length:score.measureCount},(_,i)=>new Option(`第 ${i+1} 小节`,String(i+1))));$('scanEventMeasure').value=event.measure;
      $('scanMoveLeft').disabled=selected===0||score.events[selected-1].measure!==event.measure;
      $('scanMoveRight').disabled=selected===score.events.length-1||score.events[selected+1].measure!==event.measure;
    }
    drawOverlay();drawScore();
  }
  function drawOverlay(){
    $('scanOriginal').hidden=!originalCrop;if(!originalCrop)return;const canvas=$('scanOverlay');canvas.width=originalCrop.width;canvas.height=originalCrop.height;const ctx=canvas.getContext('2d');ctx.drawImage(originalCrop,0,0);
    score.events.forEach((event,index)=>event.source.forEach(b=>{ctx.fillStyle=index===selected?'rgba(147,183,92,.35)':'rgba(231,185,140,.08)';ctx.strokeStyle=index===selected?'#5c8c27':'#b99962';ctx.lineWidth=index===selected?3:1;ctx.fillRect(b.x-3,b.y-3,b.width+6,b.height+6);ctx.strokeRect(b.x-3,b.y-3,b.width+6,b.height+6);}));
  }
  function drawScore(){
    const holder=$('scanScorePreview');holder.replaceChildren();holder.style.minWidth='340px';
    for(let bar=1;bar<=score.measureCount;bar++){
      const events=score.events.map((e,i)=>({...e,index:i})).filter(e=>e.measure===bar),w=Math.max(360,events.length*50+70),ns='http://www.w3.org/2000/svg';
      const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox',`0 0 ${w} 175`);svg.setAttribute('role','img');svg.setAttribute('aria-label',`第 ${bar} 小节六线谱，${events.length} 个发音位置`);
      const elem=(tag,attrs,text)=>{const el=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));if(text!==undefined)el.textContent=text;svg.append(el);return el;};
      elem('text',{x:12,y:17,fill:'#adbaaf','font-size':10},`小节 ${bar} · 上方为 1 弦`);
      for(let s=0;s<6;s++){elem('line',{x1:35,y1:38+s*21,x2:w-12,y2:38+s*21,stroke:'#53654c','stroke-width':1});elem('text',{x:14,y:42+s*21,fill:'#adbaaf','font-size':10},String(s+1));}
      events.forEach((event,i)=>{const x=60+i*(w-90)/Math.max(1,events.length-1);if(event.index===selected)elem('rect',{x:x-17,y:28,width:34,height:127,rx:7,fill:'#c5dfa018'});
        event.frets.forEach((f,s)=>{if(f==='')return;elem('rect',{x:x-13,y:28+s*21,width:26,height:19,fill:'#121b15'});elem('text',{x,y:43+s*21,'text-anchor':'middle',class:event.index===selected?'score-note score-selected':'score-note'},f);});
        if(event.frets.every(f=>f===''))elem('text',{x,y:94,'text-anchor':'middle',fill:'#adbaaf','font-size':13},'休');
        elem('text',{x,y:168,'text-anchor':'middle',fill:'#adbaaf','font-size':9},`${event.duration} 拍`);
      });
      holder.style.minWidth=Math.max(parseInt(holder.style.minWidth)||340,w)+'px';holder.append(svg);
    }
  }
  function mutate(fn){if(!score)return;stopAndUnconfirm();const next=structuredClone(score);try{fn(next);score=S.normalize(next);error('');renderScore();}catch(e){error(e.message);renderScore();}}
  for(let i=1;i<=6;i++)$('scanFret'+i).addEventListener('change',event=>mutate(next=>{next.events[selected].frets[i-1]=event.target.value.trim();next.events[selected].reviewed=false;}));
  $('scanDuration').addEventListener('change',event=>mutate(next=>{next.events[selected].duration=Number(event.target.value);next.events[selected].reviewed=false;}));
  $('scanEventMeasure').addEventListener('change',event=>mutate(next=>{const item=next.events[selected];item.measure=Number(event.target.value);item.reviewed=false;next.events.sort((a,b)=>a.measure-b.measure);selected=next.events.indexOf(item);}));
  $('scanReviewEvent').addEventListener('click',()=>mutate(next=>{if(next.events[selected].frets.includes('?'))throw new Error('这一项还有未知品位，请补齐或删除对应数字。');next.events[selected].reviewed=true;}));
  $('scanDeleteEvent').addEventListener('click',()=>mutate(next=>{next.events.splice(selected,1);selected=Math.max(0,selected-1);}));
  for(const [id,delta] of [['scanMoveLeft',-1],['scanMoveRight',1]])$(id).addEventListener('click',()=>mutate(next=>{const target=selected+delta;if(target<0||target>=next.events.length||next.events[target].measure!==next.events[selected].measure)return;[next.events[selected],next.events[target]]=[next.events[target],next.events[selected]];selected=target;}));
  $('scanAddEvent').addEventListener('click',()=>mutate(next=>{const measure=next.events[selected]?.measure||1;selected=next.events.length?selected+1:0;next.events.splice(selected,0,{measure,duration:.5,frets:['','','','','',''],reviewed:false,confidence:0,source:[]});}));
  $('scanAddBar').addEventListener('click',()=>mutate(next=>{if(next.measureCount>=4)return;next.measureCount++;next.events.push({measure:next.measureCount,duration:.5,frets:['','','','','',''],reviewed:false});selected=next.events.length-1;}));
  for(const [id,key] of [['scanBpm','bpm'],['scanCapo','capo']])$(id).addEventListener('change',event=>{
    if(score)mutate(next=>{next[key]=event.target.value.trim()===''?NaN:Number(event.target.value);});
    else if(!event.target.validity.valid||!event.target.value){event.target.value=key==='bpm'?'80':'0';error('请输入范围内的整数。');}
  });
  $('scanMeter').addEventListener('change',event=>{if(score)mutate(next=>{[next.beats,next.unit]=event.target.value.split('/').map(Number);});});
  $('scanConfirm').addEventListener('change',event=>{
    if(!score)return;player.stop();
    if(event.target.checked&&score.events.some(e=>e.frets.includes('?'))){event.target.checked=false;error('还有未知品位（?），请先补齐或删除后再确认。');return;}
    score.confirmed=event.target.checked;if(score.confirmed)score.events.forEach(e=>e.reviewed=true);error('');renderScore();
  });
  $('scanPlay').addEventListener('click',()=>{if(player.running||player.pending){player.stop();return;}if(activeTool!=='scan'||document.hidden)return;try{player.play(score).catch(e=>error(e.message));}catch(e){error(e.message);}});
  $('scanExport').addEventListener('click',()=>{
    if(!score)return;const url=URL.createObjectURL(new Blob([S.encode(score)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='弦准-六线谱校对稿.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('校对稿已导出（不含照片），可重新导入继续编辑。');
  });
  $('scanImport').addEventListener('change',async event=>{
    const file=event.target.files[0];if(!file)return;cancel();const token=generation;
    try{if(file.size>200000)throw new Error('校对稿超过大小限制。');const next=S.decode(await file.text());if(token!==generation)return;clearScore();score=next;source=working=null;$('scanWorkspace').hidden=true;$('scanEmpty').hidden=false;renderScore();error('');status('已导入校对稿，未包含原图；核对后重新确认即可试听。');}
    catch(e){if(token===generation)error(e instanceof SyntaxError?'校对稿不是有效 JSON。':e.message);}finally{event.target.value='';}
  });
  async function checkService(){
    const token=++serviceGeneration,abort=new AbortController(),timer=setTimeout(()=>abort.abort(),4000);$('scanService').textContent='正在连接本机识别服务…';
    try{const response=await fetch('./api/tab/status',{cache:'no-store',signal:abort.signal});if(!response.ok)throw new Error();const data=await response.json();if(token===serviceGeneration)$('scanService').textContent=data.available?(data.busy?'本机服务正在识别，请稍后。':'本机 OCR 已就绪 · 无需 API 密钥'):'请在项目目录运行 npm install 安装识别依赖。';}
    catch(_){if(token===serviceGeneration)$('scanService').textContent='识别服务未连接。请在项目目录运行 npm install，然后 npm start。静态站点仍可导入校对稿试听。';}
    finally{clearTimeout(timer);}
  }
  $('scanCheckService').addEventListener('click',checkService);
  document.addEventListener('toolchange',event=>{activeTool=event.detail.tool;if(activeTool==='scan')checkService();else{cancel(busy?'切换工具后已取消识别。':undefined);player.stop();}});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){cancel(busy?'页面进入后台后已取消识别。':undefined);player.stop('页面进入后台后已停止试听。');}});
  window.addEventListener('pagehide',()=>{cancel();player.stop();});
})();
