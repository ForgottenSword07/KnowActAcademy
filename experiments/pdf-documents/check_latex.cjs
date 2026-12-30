const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
const context={module:{exports:{}}};context.exports=context.module.exports;
vm.runInNewContext(fs.readFileSync(path.join(root,'dist/vendor/katex/katex.min.js'),'utf8'),context);
const katex=context.module.exports;
const payload=JSON.parse(fs.readFileSync(0,'utf8'));

function validateList(texts,displayMode){
  const result={};
  for(const text of texts||[]){
    try{
      katex.renderToString(text,{displayMode,throwOnError:true,trust:false,strict:'ignore',maxExpand:500,maxSize:10,output:'mathml'});
      result[text]=null;
    }catch(error){
      result[text]=error.message;
    }
  }
  return result;
}

if(Array.isArray(payload)){
  process.stdout.write(JSON.stringify(validateList(payload,false)));
}else{
  process.stdout.write(JSON.stringify({
    inline:validateList(payload.inline,false),
    display:validateList(payload.display,true),
  }));
}
