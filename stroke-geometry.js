// @ts-check
/** Numeric stroke geometry from a D3 drawing context; no SVG text round trip. */
var TexasStrokeGeometry=(()=>{
    /** @typedef {[number,number]} Point */
    /** @typedef {{width:number,color:[number,number,number,number],scaling:boolean}} Style */
    /** @typedef {{points:Point[],closed:boolean}} Line */
    /** @typedef {{vertices:Float32Array<ArrayBuffer>,ranges:Uint32Array<ArrayBuffer>,bounds:Float64Array<ArrayBuffer>,styles:Float32Array<ArrayBuffer>}} Packed */
    /** @param {number} [byteLimit] */
    function create(byteLimit=4000000){
        if(!Number.isSafeInteger(byteLimit)||byteLimit<0||byteLimit>4000000)throw new Error('Invalid stroke buffer budget.');
        /** @type {number[]} */const vertices=[];
        /** @type {number[]} */const ranges=[];
        /** @type {number[]} */const bounds=[];
        /** @type {number[]} */const styles=[];
        /** @type {Line[]} */let lines=[];
        /** @type {Line|null} */let line=null;
        /** @type {Style|null} */let style=null;
        let points=0,reserved=0,finished=false;
        const pointLimit=Math.min(65536,Math.floor(byteLimit/16));
        function available(){if(finished)throw new Error('Stroke builder is finished.');}
        /** @param {Style} next */
        function begin(next){
            available();if(style)throw new Error('Unfinished stroke feature.');
            if(!next||!Number.isFinite(next.width)||next.width<0||typeof next.scaling!=='boolean'||!Array.isArray(next.color)||next.color.length!==4||!next.color.every(n=>Number.isFinite(n)&&n>=0&&n<=1))throw new Error('Invalid stroke style.');
            if(reserved+72+vertices.length*4>byteLimit)throw new Error('Stroke buffer budget exceeded.');
            reserved+=72;style={...next,color:[...next.color]};lines=[];line=null;points=0;
        }
        /** Match geoPath's default three-digit SVG coordinate rounding. @param {number} x @param {number} y @returns {Point} */
        function point(x,y){
            if(!style)throw new Error('Stroke feature not started.');
            if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(Math.fround(x))||!Number.isFinite(Math.fround(y)))throw new Error('Invalid stroke coordinate.');
            if(++points>pointLimit)throw new Error('Stroke recording budget exceeded.');
            return [Math.round(x*1000)/1000||0,Math.round(y*1000)/1000||0];
        }
        const context={
            /** @param {number} x @param {number} y */
            moveTo(x,y){const p=point(x,y);line={points:[p],closed:false};lines.push(line);},
            /** @param {number} x @param {number} y */
            lineTo(x,y){const p=point(x,y);if(!line)throw new Error('Line without a move.');const last=line.points.at(-1);if(!last||last[0]!==p[0]||last[1]!==p[1])line.points.push(p);},
            closePath(){if(!line)throw new Error('Close without a line.');line.closed=true;line=null;},
            arc(){throw new Error('Point arcs are not stroke geometry.');}
        };
        function end(){
            available();if(!style)throw new Error('Stroke feature not started.');
            const start=vertices.length/4,half=style.width/2;
            let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,pad=0;
            /** @param {Point} p @param {number} x @param {number} y */
            const vertex=(p,x,y)=>{
                if(reserved+(vertices.length+4)*4>byteLimit)throw new Error('Stroke buffer budget exceeded.');
                if(!Number.isFinite(Math.fround(x))||!Number.isFinite(Math.fround(y)))throw new Error('Stroke offset exceeds Float32.');
                vertices.push(p[0],p[1],x,y);minX=Math.min(minX,p[0]);minY=Math.min(minY,p[1]);maxX=Math.max(maxX,p[0]);maxY=Math.max(maxY,p[1]);pad=Math.max(pad,Math.abs(x),Math.abs(y));
            };
            for(const path of lines){
                const {points,closed}=path,first=points[0],last=points.at(-1);
                if(closed&&points.length>1&&first[0]===last?.[0]&&first[1]===last?.[1])points.pop();
                const count=points.length;if(count<2||half===0)continue;
                const edges=closed?count:count-1;
                for(let i=0;i<edges;i++){
                    const a=points[i],b=points[(i+1)%count],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
                    const nx=-dy/length*half,ny=dx/length*half;
                    vertex(a,nx,ny);vertex(a,-nx,-ny);vertex(b,nx,ny);
                    vertex(b,nx,ny);vertex(a,-nx,-ny);vertex(b,-nx,-ny);
                }
                for(let i=closed?0:1;i<(closed?count:count-1);i++){
                    const p=points[i],a=points[(i-1+count)%count],b=points[(i+1)%count];
                    const dx=p[0]-a[0],dy=p[1]-a[1],ex=b[0]-p[0],ey=b[1]-p[1];
                    const dl=Math.hypot(dx,dy),el=Math.hypot(ex,ey),ux=dx/dl,uy=dy/dl,vx=ex/el,vy=ey/el;
                    const cross=ux*vy-uy*vx;if(Math.abs(cross)<1e-12)continue;
                    const side=cross>0?-1:1,nx=-uy*side,ny=ux*side,mx=-vy*side,my=vx*side;
                    const sumX=nx+mx,sumY=ny+my,denom=1+ux*vx+uy*vy;
                    const tx=sumX/denom,ty=sumY/denom;
                    if(denom>0&&Number.isFinite(tx)&&Number.isFinite(ty)&&Math.hypot(tx,ty)<=4){
                        vertex(p,0,0);vertex(p,nx*half,ny*half);vertex(p,tx*half,ty*half);
                        vertex(p,0,0);vertex(p,tx*half,ty*half);vertex(p,mx*half,my*half);
                    }else{vertex(p,0,0);vertex(p,nx*half,ny*half);vertex(p,mx*half,my*half);}
                }
            }
            const count=vertices.length/4-start,cover=vertices.length/4;
            if(!count)minX=minY=maxX=maxY=0;
            // Store the cover separately, keeping its exact original stroke padding.
            const box=[minX,minY,maxX,maxY,pad];
            for(const [x,y,ox,oy] of [[minX,minY,-pad,-pad],[maxX,minY,pad,-pad],[maxX,maxY,pad,pad],[minX,minY,-pad,-pad],[maxX,maxY,pad,pad],[minX,maxY,-pad,pad]])vertex([x,y],ox,oy);
            ranges.push(start,count,cover);bounds.push(...box);styles.push(...style.color,style.scaling?1:0);
            lines=[];line=null;style=null;
        }
        /** @returns {Packed} */
        function finish(){
            available();if(style)throw new Error('Unfinished stroke feature.');finished=true;
            const result={vertices:new Float32Array(vertices),ranges:new Uint32Array(ranges),bounds:new Float64Array(bounds),styles:new Float32Array(styles)};
            vertices.length=ranges.length=bounds.length=styles.length=0;return result;
        }
        return {context,begin,end,finish};
    }
    return {create};
})();
globalThis.TexasStrokeGeometry=TexasStrokeGeometry;
