// @vitest-environment jsdom
import {describe,it,expect} from 'vitest';
import '../../map-share-state.js';

const state={
 v:1,containerName:'Texas',viewMode:'compare',baseProjection:'equal-area',warpStrength:.7,
 radialExponent:1.2,warpMode:'radial',meshSegments:96,poleLat:42,poleLon:-75,poleSpin:0,
 showGhost:true,showGrid:false,heatmap:true,choropleth:'none',
 toggles:{rivers:true,lakes:false,roads:false,cities:true,peaks:false,txCounties:true},
 theme:'modern',skin:'classic',showBorder:true,clip:true,compareSplit:.34
};

describe('map-only share links',()=>{
 it('round trips settings and removes debug query parameters',()=>{
  const url=TexasMapShareState.urlFor(state,'https://example.org/map?perfdebug=1');
  expect(url).not.toContain('perfdebug');
  expect(TexasMapShareState.parse(new URL(url).hash)).toEqual(state);
  expect(TexasMapShareState.parse('')).toBeNull();
  expect(url).not.toContain('learner');
 });
 it('rejects invalid and out-of-range settings',()=>{
  const encoded=value=>`#map=${encodeURIComponent(JSON.stringify(value))}`;
  expect(()=>TexasMapShareState.parse(encoded({...state,warpStrength:9}))).toThrow('unsupported');
  expect(()=>TexasMapShareState.parse(encoded({...state,toggles:{...state.toggles,roads:'yes'}}))).toThrow('unsupported');
  expect(()=>TexasMapShareState.parse('#map=%ZZ')).toThrow('could not be read');
  expect(()=>TexasMapShareState.parse('#map='+'x'.repeat(4096))).toThrow('too large');
 });
});
