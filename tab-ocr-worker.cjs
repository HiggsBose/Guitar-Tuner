'use strict';
// One short-lived process per job bounds native OCR memory and makes cancellation immediate.
process.once('message',async ({image,count})=>{
  let worker;
  try{
    const {createWorker,PSM}=require('tesseract.js');
    const {langPath,gzip}=require('@tesseract.js-data/eng');
    worker=await createWorker('eng',1,{langPath,gzip,cacheMethod:'none',errorHandler:()=>{}},{load_system_dawg:'0',load_freq_dawg:'0'});
    // Page-level sparse layout may discard a grid of isolated 0/2/3 glyphs entirely.
    // Each candidate is already segmented; recognize its bounded tile as one line.
    await worker.setParameters({tessedit_char_whitelist:'0123456789',tessedit_pageseg_mode:PSM.SINGLE_LINE,user_defined_dpi:'300'});
    const buffer=Buffer.from(image,'base64'),results=[];
    for(let id=0;id<count;id++){
      const options={rectangle:{left:id%8*128,top:Math.floor(id/8)*96,width:128,height:96}};
      let {data}=await worker.recognize(buffer,options,{text:true});
      if(!/^(?:[0-9]|1[0-9]|2[0-4])$/.test(data.text.trim())){
        // Some printed zero glyphs are discarded as the letter O in line mode.
        await worker.setParameters({tessedit_pageseg_mode:PSM.SINGLE_WORD});
        const retry=await worker.recognize(buffer,options,{text:true});
        if(/^(?:[0-9]|1[0-9]|2[0-4])$/.test(retry.data.text.trim()))data=retry.data;
        await worker.setParameters({tessedit_pageseg_mode:PSM.SINGLE_LINE});
      }
      results.push({id,text:data.text.trim(),confidence:data.confidence||0});
    }
    await worker.terminate();worker=null;process.send({ok:true,results},()=>process.exit(0));
  }catch(_){if(worker)await worker.terminate().catch(()=>{});process.send?.({ok:false},()=>process.exit(1));}
});
