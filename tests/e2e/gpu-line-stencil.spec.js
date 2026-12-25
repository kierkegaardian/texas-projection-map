// @ts-check
const {test,expect}=require('@playwright/test');
const path=require('node:path');
test.use({video:'off',launchOptions:{args:['--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']}});

test('stencil rollover preserves translucent self-overlaps and clears retained frames',async({page})=>{
 for(const file of ['gpu-program.js','stroke-geometry.js','gpu-lines.js'])await page.addScriptTag({path:path.resolve(file)});
 const result=await page.evaluate(()=>{
  const builder=TexasStrokeGeometry.create();
  for(let i=0;i<511;i++){
   const left=i%255===0,index=i/255;
   builder.begin({width:8,color:left?[index===0?1:0,index===1?1:0,index===2?1:0,0.5]:[1,0,0,1],scaling:false});
   const x=left?10:80,y=left?20:45;
   // Repeat the same segment inside a feature; its alpha must only be applied once.
   builder.context.moveTo(x,y);builder.context.lineTo(x+25,y);builder.context.lineTo(x,y);
   builder.end();
  }
  const data=builder.finish(),canvas=document.createElement('canvas'),painter=TexasGpuLines.create(canvas);
  const view={width:128,height:64,x:0,y:0,k:1,dpr:1},gl=painter.context;
  const pixel=(x,y)=>{const bytes=new Uint8Array(4);gl.readPixels(x,canvas.height-y-1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,bytes);return [...bytes];};
  const draw=(geometry,camera)=>{if(!painter.draw(geometry,camera))throw Error('GPU draw failed');};
  try{
   draw(data,view);const first=pixel(20,20),state=painter.getState();
   draw(data,{...view,x:30});const moved=pixel(50,20),vacated=pixel(20,20),reused=painter.getState();
   const replacement=TexasStrokeGeometry.create();replacement.begin({width:8,color:[0,1,0,0.5],scaling:false});
   replacement.context.moveTo(10,20);replacement.context.lineTo(35,20);replacement.end();
   draw(replacement.finish(),view);const replaced=pixel(20,20),oldRight=pixel(90,45);
   draw(TexasStrokeGeometry.create().finish(),{...view,width:140,height:72});
   const cleared=new Uint8Array(canvas.width*canvas.height*4);gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,cleared);
   return {first,state,moved,vacated,reused,replaced,oldRight,empty:cleared.every(n=>n===0),final:painter.getState(),error:gl.getError()};
  }finally{painter.dispose();gl.getExtension('WEBGL_lose_context')?.loseContext();}
 });
 // Premultiplied source-over: half-red, half-green, then half-blue at the left.
 for(const actual of [result.first,result.moved])for(const [i,value] of [32,64,128,224].entries())expect(Math.abs(actual[i]-value)).toBeLessThanOrEqual(1);
 expect(result.vacated).toEqual([0,0,0,0]);expect(result.oldRight).toEqual([0,0,0,0]);
 expect(result.replaced).toEqual([0,128,0,128]);expect(result.empty).toBe(true);expect(result.error).toBe(0);
 expect(result.state.draws).toBe(511);expect(result.reused.draws).toBe(1022);
 expect(result.reused.uploads).toBe(1);expect(result.final.uploads).toBe(3);
});
