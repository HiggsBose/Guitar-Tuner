(function(root){
  'use strict';
  function runs(values, predicate) {
    const result=[]; let start=-1;
    for(let i=0;i<=values.length;i++) {const yes=i<values.length&&predicate(values[i]); if(yes&&start<0)start=i; if(!yes&&start>=0){result.push({start,end:i-1,center:(start+i-1)/2});start=-1;}}
    return result;
  }
  function analyze(image) {
    const {width:w,height:h,data}=image;
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<100||h<60||w>2200||h>2200||data.length!==w*h*4)throw new Error('选区大小不合适，请框选一行清晰六线谱。');
    const gray=new Uint8Array(w*h), histogram=new Uint32Array(256);
    for(let i=0;i<gray.length;i++){const a=data[i*4+3]/255;gray[i]=Math.round((.299*data[i*4]+.587*data[i*4+1]+.114*data[i*4+2])*a+255*(1-a));histogram[gray[i]]++;}
    let sum=0;for(let i=0;i<256;i++)sum+=i*histogram[i];
    let back=0,backSum=0,best=0,threshold=150;
    for(let t=0;t<255;t++){back+=histogram[t];backSum+=t*histogram[t];if(!back||back===gray.length)continue;const variance=back*(gray.length-back)*(backSum/back-(sum-backSum)/(gray.length-back))**2;if(variance>best){best=variance;threshold=t;}}
    threshold=Math.min(210,Math.max(60,threshold));
    const ink=Uint8Array.from(gray,v=>v<=threshold?1:0), rows=new Uint32Array(h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)rows[y]+=ink[y*w+x];
    const max=Math.max(...rows);
    if(max<w*.38)throw new Error('未找到六条水平谱线。请裁剪更紧，或微调旋转使谱线水平。');
    const peaks=runs(rows,v=>v>=Math.max(w*.38,max*.65));
    const groups=[];
    for(let i=0;i<=peaks.length-6;i++){
      const lines=peaks.slice(i,i+6),spacing=(lines[5].center-lines[0].center)/5;
      if(spacing>=8&&lines.every((line,j)=>!j||Math.abs(line.center-lines[j-1].center-spacing)<spacing*.17))groups.push({lines,spacing});
    }
    if(groups.length!==1)throw new Error(groups.length?'选区里有多组谱线，请只保留一行六线谱。':'无法确认六条等距谱线，请重新裁剪或调整角度。');
    const {lines,spacing}=groups[0],top=Math.round(lines[0].center),bottom=Math.round(lines[5].center);
    const cols=new Uint32Array(w);
    for(let x=0;x<w;x++)for(let y=top;y<=bottom;y++)cols[x]+=ink[y*w+x];
    const bars=runs(cols,v=>v>=(bottom-top+1)*.82).map(r=>r.center);
    const lineXs=[];for(let x=0;x<w;x++)if(lines.filter(l=>ink[Math.round(l.center)*w+x]).length>=5)lineXs.push(x);
    const left=lineXs[0]??0,right=lineXs.at(-1)??w-1;
    const interior=bars.filter(x=>x>left+spacing*.7&&x<right-spacing*.7);
    if(interior.length>3)throw new Error('一次最多识别 4 小节，请缩小选区。');
    const measureCount=interior.length+1, clean=ink.slice();
    // Remove only long horizontal runs. Rejoin vertical glyph strokes crossing a staff line.
    for(const line of lines){
      for(let y=line.start;y<=line.end;y++){
        const row=ink.subarray(y*w,(y+1)*w);
        for(const run of runs(row,v=>v===1))if(run.end-run.start>spacing*.8){
          for(let x=run.start;x<=run.end;x++){
            const before=Math.max(0,line.start-2),after=Math.min(h-1,line.end+2);
            if(!(ink[before*w+x]&&ink[after*w+x]))clean[y*w+x]=0;
          }
        }
      }
    }
    for(const bar of bars)for(let y=0;y<h;y++)for(let x=Math.max(0,Math.floor(bar)-2);x<=Math.min(w-1,Math.ceil(bar)+2);x++)clean[y*w+x]=0;
    const candidates=[];
    lines.forEach((line,rowIndex)=>{
      const y0=Math.max(0,Math.floor(line.center-spacing*.46)),y1=Math.min(h-1,Math.ceil(line.center+spacing*.46));
      const projections=new Uint16Array(w);
      for(let x=0;x<w;x++)for(let y=y0;y<=y1;y++)projections[x]+=clean[y*w+x];
      const chunks=runs(projections,v=>v>=2),merged=[];
      for(const part of chunks){const prev=merged.at(-1);if(prev&&part.start-prev.end<=Math.max(3,spacing*.28))prev.end=part.end;else merged.push({...part});}
      for(const part of merged){
        if(part.start<left+spacing*.25||part.end>right-spacing*.25)continue;
        let ymin=h,ymax=-1,count=0;
        for(let y=y0;y<=y1;y++)for(let x=part.start;x<=part.end;x++)if(clean[y*w+x]){ymin=Math.min(ymin,y);ymax=Math.max(ymax,y);count++;}
        const height=ymax-ymin+1,width=part.end-part.start+1;
        if(height<spacing*.3||width<2||width>spacing*2.3||count<8)continue;
        const x=Math.max(0,part.start-2),y=Math.max(0,ymin-2);
        candidates.push({id:candidates.length,string:rowIndex+1,x,y,width:Math.min(w-x,width+4),height:Math.min(h-y,height+4),measure:1+interior.filter(bar=>bar<part.start).length});
      }
    });
    if(!candidates.length)throw new Error('找到了谱线，但没有清晰的品位数字，请换更清晰的图片或手动录入。');
    if(candidates.length>96)throw new Error('数字过密，一次最多 96 个候选，请缩小选区。');
    return {width:w,height:h,clean,lines:lines.map(l=>l.center),spacing,bars:interior,measureCount,candidates};
  }
  const api={analyze};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TabImage=api;
})(typeof globalThis!=='undefined'?globalThis:this);
