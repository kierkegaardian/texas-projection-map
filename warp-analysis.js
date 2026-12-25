// @ts-check
/** @typedef {{values:Float64Array<ArrayBuffer>,maxStretch:number}} WarpHeatmap */

var TexasWarpAnalysis=(()=>{
    /** @param {WarpPoint} a @param {WarpPoint} b */
    function haversineKm(a,b) {
        const lon1=a[0]*Math.PI/180,lat1=a[1]*Math.PI/180,lon2=b[0]*Math.PI/180,lat2=b[1]*Math.PI/180;
        const sinLat=Math.sin((lat2-lat1)/2),sinLon=Math.sin((lon2-lon1)/2);
        const h=sinLat*sinLat+Math.cos(lat1)*Math.cos(lat2)*sinLon*sinLon;
        return 2*6371*Math.asin(Math.min(1,Math.sqrt(h)));
    }
    /** @param {(lon:number,lat:number)=>WarpPoint} project @returns {Generator<void,WarpHeatmap,unknown>} */
    function* heatmap(project) {
        const values=[],stretches=[];
        for(let lat=-80;lat<=80;lat+=12)for(let lon=-180;lon<180;lon+=12){
            const p0=project(lon,lat),east=project(lon+0.8,lat),north=project(lon,lat+0.8);
            if([p0,east,north].every(p=>p&&Number.isFinite(p[0])&&Number.isFinite(p[1]))){
                const kmE=haversineKm([lon,lat],[lon+0.8,lat]),kmN=haversineKm([lon,lat],[lon,lat+0.8]);
                const sE=Math.hypot(east[0]-p0[0],east[1]-p0[1])/kmE;
                const sN=Math.hypot(north[0]-p0[0],north[1]-p0[1])/kmN;
                if(kmE>=1e-6&&kmN>=1e-6&&Number.isFinite(sE)&&Number.isFinite(sN)&&sE>0&&sN>0){
                    const stretch=Math.max(sE,sN)/Math.max(1e-9,Math.min(sE,sN));
                    values.push(p0[0],p0[1],stretch);stretches.push(stretch);
                }
            }
            yield;
        }
        stretches.sort((a,b)=>a-b);
        return {values:new Float64Array(values),maxStretch:stretches.length?Math.max(2,Math.min(16,stretches[Math.floor(stretches.length*0.97)]||8)):8};
    }
    return {heatmap,haversineKm};
})();
globalThis.TexasWarpAnalysis=TexasWarpAnalysis;
