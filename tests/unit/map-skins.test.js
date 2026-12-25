// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
const root=new URL('../../',import.meta.url);

describe('bundled map color choices',()=>{
 it('renders a valid color for every country with every advertised skin',()=>{
  const context=createContext({});context.window=context;
  for(const file of ['vendor/d3.v7.min.js','layers-config.js'])runInContext(readFileSync(new URL(file,root),'utf8'),context);
  const countries=JSON.parse(readFileSync(new URL('world.json',root),'utf8')).features;
  const skins=context.TexasLayerConfig.buildSkins();expect(skins).toHaveProperty('pastel');
  for(const [id,skin] of Object.entries(skins))for(let index=0;index<countries.length;index++){
   const fill=skin.fill(countries[index],index);
   expect(context.d3.color(fill),`${id} country ${index}`).not.toBeNull();
  }
 });
});
