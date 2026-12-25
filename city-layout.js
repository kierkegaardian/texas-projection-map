// @ts-check
/** Screen-space marker spacing and bounded, collision-free city labels. */
var TexasCityLayout=(()=>{
    /** @typedef {{properties?:{name?:string,scalerank?:number,pop_max?:number}}} CityFeature */
    /** @typedef {{feature:CityFeature,x:number,y:number,priority?:boolean}} City */
    /** @typedef {{x:number,y:number,k:number,width:number,height:number}} View */
    /** @typedef {{x:number,y:number,width:number,height:number}} Box */
    /** @param {City} a @param {City} b */
    function compare(a,b){
        const ap=a.feature.properties||{},bp=b.feature.properties||{};
        return Number(!!b.priority)-Number(!!a.priority)||(ap.scalerank??10)-(bp.scalerank??10)||
            (bp.pop_max??0)-(ap.pop_max??0)||(ap.name||'').localeCompare(bp.name||'');
    }
    /** @param {Box} a @param {Box} b */
    const overlaps=(a,b)=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;
    /** @param {City[]} points @param {View} view @param {(text:string)=>number} measure @param {Box[]} [blocked] */
    function layout(points,view,measure,blocked=[]){
        const {k,width,height}=view;
        if(!Number.isFinite(k)||k<=0||width<=0||height<=0)return {markers:[],labels:[]};
        const spacing=k<2?28:k<4?22:k<8?16:12;
        /** @type {Map<string,{x:number,y:number}[]>} */
        const bins=new Map();
        /** @type {City[]} */
        const markers=[];
        /** @type {{city:City,x:number,y:number}[]} */
        const projected=[];
        for(const city of points){
            const x=city.x*k+view.x,y=city.y*k+view.y;
            if(!Number.isFinite(x)||!Number.isFinite(y)||x<-8||y<-8||x>width+8||y>height+8)continue;
            projected.push({city,x,y});
        }
        projected.sort((a,b)=>compare(a.city,b.city));
        for(const p of projected){
            const col=Math.floor(p.x/spacing),row=Math.floor(p.y/spacing);
            let crowded=false;
            for(let x=col-1;x<=col+1&&!crowded;x++)for(let y=row-1;y<=row+1&&!crowded;y++){
                crowded=(bins.get(`${x}|${y}`)||[]).some(q=>(q.x-p.x)**2+(q.y-p.y)**2<spacing**2);
            }
            if(crowded&&!p.city.priority)continue;
            const key=`${col}|${row}`,bucket=bins.get(key)||[];bucket.push(p);bins.set(key,bucket);markers.push(p.city);
        }
        const maxLabels=Math.min(80,Math.max(4,Math.floor(width*height/12000)));
        /** @type {(City&{text:string,box:Box,labelX:number,labelY:number})[]} */
        const labels=[];
        for(const city of markers){
            if(labels.length>=maxLabels)break;
            const text=city.feature.properties?.name?.trim();if(!text)continue;
            const labelWidth=measure(text)+4;if(!Number.isFinite(labelWidth)||labelWidth>width-8)continue;
            const x=city.x*k+view.x,y=city.y*k+view.y;
            const positions=[{x:x+7,y:y-8},{x:x-labelWidth-7,y:y-8},{x:x-labelWidth/2,y:y-23}];
            for(const position of positions){
                const box={...position,width:labelWidth,height:16};
                if(box.x<4||box.y<4||box.x+box.width>width-4||box.y+box.height>height-4)continue;
                if(blocked.some(obstacle=>overlaps(box,obstacle)))continue;
                if(labels.some(label=>overlaps(box,label.box)))continue;
                // Keep every retained marker visible, including cities without a label.
                let coversMarker=false;
                for(let col=Math.floor((box.x-4)/spacing);col<=Math.floor((box.x+box.width+4)/spacing)&&!coversMarker;col++){
                    for(let row=Math.floor((box.y-4)/spacing);row<=Math.floor((box.y+box.height+4)/spacing)&&!coversMarker;row++){
                        coversMarker=(bins.get(`${col}|${row}`)||[]).some(p=>overlaps(box,{x:p.x-4,y:p.y-4,width:8,height:8}));
                    }
                }
                if(coversMarker)continue;
                labels.push({...city,text,box,labelX:(box.x+2-view.x)/k,labelY:(box.y+12-view.y)/k});break;
            }
        }
        return {markers,labels};
    }
    /** @param {Box[]} a @param {Box[]} b @returns {boolean} */
    function sameObstacles(a,b){
        return a.length===b.length&&a.every((box,i)=>
            box.x===b[i].x&&box.y===b[i].y&&box.width===b[i].width&&box.height===b[i].height);
    }
    /** @param {HTMLElement} container */
    function obstacles(container){
        const origin=container.getBoundingClientRect();
        return Array.from(container.querySelectorAll('#stats,#view-notice,#zoom-controls,#toggle-sidebar-btn')).map(node=>{
            const box=node.getBoundingClientRect();
            return {x:box.left-origin.left-4,y:box.top-origin.top-4,width:box.width+8,height:box.height+8,visible:box.width>0&&box.height>0};
        }).filter(box=>box.visible);
    }
    return {layout,obstacles,sameObstacles};
})();
globalThis.TexasCityLayout=TexasCityLayout;
