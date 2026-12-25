// @ts-check
/** Coalesce layout changes and restore a camera only for the latest owned resize. */
var TexasViewportResize=(()=>{
    /** @typedef {{width:number,height:number}} Size */
    /** @param {Size} a @param {Size|null} b */
    const same=(a,b)=>!!b&&a.width===b.width&&a.height===b.height;
    /** @param {Size} size */
    const valid=size=>Number.isFinite(size.width)&&Number.isFinite(size.height)&&size.width>0&&size.height>0;
    /**
     * @template Anchor
     * @param {{measure:()=>Size,current:()=>Size,capture:()=>Anchor,owns:(anchor:Anchor)=>boolean,
     * resize:(size:Size)=>Promise<boolean>,restore:(anchor:Anchor,size:Size)=>void,
     * onError:(error:unknown)=>void,delayMs?:number}} options
     */
    function create(options){
        /** @type {ReturnType<typeof setTimeout>|null} */ let timer=null;
        /** @type {Size|null} */ let target=null;
        /** @type {Anchor|null} */ let anchor=null;
        let revision=0,running=0,disposed=false,dirty=false;
        function clearTimer(){if(timer!==null)clearTimeout(timer);timer=null;}
        function notify(){
            if(disposed)return;
            const size=options.measure();
            if(!valid(size)){++revision;clearTimer();target=null;anchor=null;return;}
            if(same(size,target))return;
            target={...size};const version=++revision;clearTimer();
            if(same(size,options.current())&&running===0&&!dirty){anchor=null;return;}
            if(anchor===null||!options.owns(anchor))anchor=options.capture();
            timer=setTimeout(async()=>{
                timer=null;
                if(anchor===null||!options.owns(anchor))anchor=options.capture();
                const saved=anchor;++running;dirty=true;
                try{
                    const ready=await options.resize(size);
                    if(version===revision){dirty=!ready;if(!ready)target=null;}
                    if(!disposed&&version===revision&&ready&&same(size,options.current())&&options.owns(saved))options.restore(saved,size);
                }catch(error){if(!disposed&&version===revision){target=null;options.onError(error);}}
                finally{--running;if(version===revision)anchor=null;}
            },options.delayMs??80);
        }
        function dispose(){disposed=true;++revision;clearTimer();anchor=null;target=null;}
        return {notify,dispose};
    }
    return {create};
})();
globalThis.TexasViewportResize=TexasViewportResize;
