// @vitest-environment node
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {describe, it, expect} from 'vitest';

const scope = {};
runInNewContext(readFileSync(new URL('../../county-data.js', import.meta.url), 'utf8'), scope);
const read = scope.TexasCountyData.read;

describe('county data validation', () => {
  it('accepts the bundled collection without copying the county geometry', () => {
    const data = JSON.parse(readFileSync(new URL('../../tx_counties.json', import.meta.url), 'utf8'));
    expect(read(data)).toBe(data);
    expect(data.features).toHaveLength(254);
  });
  it('rejects malformed collections and features before publication', () => {
    for (const data of [null, {}, {type:'FeatureCollection',features:[]},
      {type:'FeatureCollection',features:[null]},
      {type:'FeatureCollection',features:[{type:'Feature',properties:{COUNTY:'Test'},geometry:{type:'Polygon',coordinates:[[[NaN,0],[1,0],[0,1],[NaN,0]]]}}]}]) {
      expect(() => read(data)).toThrow(/Invalid Texas county/);
      expect(scope.TexasCountyData.embedded(data)).toBeNull();
    }
  });
});
