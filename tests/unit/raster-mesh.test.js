import {describe,it,expect,vi} from 'vitest';
import '../../raster-mesh.js';

describe('shared raster geometry',()=>{
    it('projects grid vertices once and preserves normalized coordinates and UV orientation',()=>{
        const project=vi.fn((lon,lat)=>[lon+180,90-lat]);
        const mesh=window.TexasRasterMesh.immediate(project,360,180,20);
        expect(project).toHaveBeenCalledTimes(19*10);
        expect(mesh).toBeInstanceOf(Float32Array);
        expect(mesh.length).toBe(18*9*6*4);
        expect(Array.from(mesh.slice(0,4))).toEqual([-1,1,0,0]);
        const last=Array.from(mesh.slice(-4));
        expect(last[0]).toBeCloseTo(160/180);expect(last[1]).toBe(-1);
        expect(last[2]).toBeCloseTo(340/360);expect(last[3]).toBe(1);
    });
    it('handles partial edge cells and filters invalid or discontinuous cells',()=>{
        const mesh=window.TexasRasterMesh.immediate((lon,lat)=>[lon+180,90-lat],360,180,8);
        expect(mesh.length).toBe(45*23*6*4);
        expect(mesh.every(Number.isFinite)).toBe(true);
        expect(Math.max(...mesh.filter((_,i)=>i%4===3))).toBe(1);
        expect(window.TexasRasterMesh.immediate(()=>null,360,180,20).length).toBe(0);
        const discontinuous=(lon,lat)=>[lon<0?0:1000,lat];
        expect(window.TexasRasterMesh.immediate(discontinuous,360,180,20).length).toBeLessThan(18*9*6*4);
    });
    it('rejects invalid dimensions instead of creating an unbounded grid loop',()=>{
        for(const step of [0,-1,NaN,Infinity,100])expect(()=>window.TexasRasterMesh.immediate(()=>[0,0],360,180,step)).toThrow();
    });
});
