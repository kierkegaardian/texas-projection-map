// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {crc32} from 'node:zlib';
import '../../map-export.js';

describe('map PNG metadata',()=>{
 it('adds a valid UTF-8 iTXt chunk without changing the existing PNG bytes',()=>{
  const png=new Uint8Array(45);
  png.set([137,80,78,71,13,10,26,10]);
  new DataView(png.buffer).setUint32(8,13);
  png.set([73,72,68,82],12); // IHDR
  png.set([73,69,78,68],37); // IEND
  const source='data:image/png;base64,'+btoa(String.fromCharCode(...png));
  const settings={v:1,containerName:'Texas',toggles:{cities:true}};
  const output=globalThis.TexasMapExport.embedPngSettings(source,settings);
  const bytes=Uint8Array.from(atob(output.split(',')[1]),char=>char.charCodeAt(0));
  const view=new DataView(bytes.buffer);
  const size=view.getUint32(33);
  expect(String.fromCharCode(...bytes.subarray(37,41))).toBe('iTXt');
  expect(view.getUint32(41+size)).toBe(crc32(bytes.subarray(37,41+size)));
  const payload=new TextDecoder().decode(bytes.subarray(41,41+size));
  expect(payload).toContain('TexasProjectionSettings\0\0\0\0\0');
  expect(payload).toContain('"containerName":"Texas"');
  expect(bytes.subarray(0,33)).toEqual(png.subarray(0,33));
  expect(bytes.subarray(33+size+12)).toEqual(png.subarray(33));
 });
});
