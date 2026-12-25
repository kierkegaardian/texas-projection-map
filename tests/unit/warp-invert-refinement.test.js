// @vitest-environment node
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {describe,it,expect} from 'vitest';
const root=new URL('../../',import.meta.url);
function runtime(){
 const context=createContext({performance,Float64Array,Map,Math});context.window=context;
 for(const file of ['vendor/d3.v7.min.js','container-path.js','warp-utils.js','warp-mesh.js','warp-projector.js','warp-geometry.js','warp-state.js','warp-invert.js'])runInContext(readFileSync(new URL(file,root),'utf8'),context);
 return context;
}
describe('geographic picking refinement',()=>{
 it('recovers compressed Venezuela, Serbia and Congo locations without growing the grid',()=>{
  const c=runtime(),feature=JSON.parse(readFileSync(new URL('texas.json',root),'utf8')).features[0];
  const options={baseProjection:'mercator',warpStrength:1,radialExponent:1,warpMode:'radial',meshSegments:96,poleLat:90,poleLon:0,poleSpin:0};
  const fit=c.d3.geoMercator().fitExtent([[0,0],[1000,700]],feature);
  const state=c.TexasWarpState.prepareContainer(fit,feature,{x0:0,y0:0,x1:1000,y1:700},{options,bounds:null,containerCenter:null,radialLUT:null,rotation:null,meshSourcePolygon:null,meshDestPolygon:null});
  const project=c.TexasWarpProjector.create(state);c.TexasWarpInverse.rebuild(state,project);
  const grid=state.inverseGrid;
  for(const point of [[-66.15277668228819,7.16059775233306],[20.837112494871732,44.222907023771356],[23.576839919133235,-2.8389365763047922]]){
   const xy=project(...point),actual=c.TexasWarpInverse.invert(state,project,...xy);
   expect(actual[0]).toBeCloseTo(point[0],5);expect(actual[1]).toBeCloseTo(point[1],5);
   expect(Math.hypot(...project(...actual).map((v,i)=>v-xy[i]))).toBeLessThan(1e-5);
  }
  expect(state.inverseGrid).toBe(grid);expect(grid.points).toHaveLength(4186);
 });
 it('keeps singular and out-of-range queries finite and bounded',()=>{
  const c=runtime(),state={},project=(lon,lat)=>[lon,0];c.TexasWarpInverse.rebuild(state,project);
  for(const xy of [[12.345,0],[1e4,1e4],[-1e4,-1e4]]){
   const actual=c.TexasWarpInverse.invert(state,project,...xy);expect(actual.every(Number.isFinite)).toBe(true);
   expect(actual[0]).toBeGreaterThanOrEqual(-180);expect(actual[0]).toBeLessThanOrEqual(180);
   expect(actual[1]).toBeGreaterThanOrEqual(-90);expect(actual[1]).toBeLessThanOrEqual(90);
  }
 });
});
