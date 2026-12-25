import {describe,it,expect} from 'vitest';
import d3Source from '../../vendor/d3.v7.min.js?raw';
import world from '../../world.json';

const getD3 = new Function(`${d3Source}; return d3;`);
const geo = getD3();
describe('packaged world polygon winding',()=>{
 it('represents each country as less than a hemisphere, rather than its complement',()=>{
  expect(world.features.filter(feature=>geo.geoArea(feature)>=2*Math.PI).map(feature=>feature.properties.name)).toEqual([]);
 });
 it('keeps Bermuda local in containment, projected extent, and centroid',()=>{
  const feature=world.features.find(feature=>feature.id==='BMU');
  expect(geo.geoContains(feature,[-64.75,32.31])).toBe(true);
  expect(geo.geoContains(feature,[0,0])).toBe(false);
  expect(geo.geoContains(feature,[-30,30])).toBe(false);
  const center=geo.geoCentroid(feature);
  expect(center[0]).toBeGreaterThan(-65);expect(center[0]).toBeLessThan(-64);
  expect(center[1]).toBeGreaterThan(32);expect(center[1]).toBeLessThan(33);
  const bounds=geo.geoPath(geo.geoEquirectangular().scale(100).translate([0,0])).bounds(feature);
  expect(bounds[1][0]-bounds[0][0]).toBeLessThan(1);
  expect(bounds[1][1]-bounds[0][1]).toBeLessThan(1);
 });
});
