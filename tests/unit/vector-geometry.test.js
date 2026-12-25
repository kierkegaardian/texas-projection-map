import {describe,it,expect} from 'vitest';
import '../../vector-geometry.js';

describe('GPU polygon packets',()=>{
    it('retains separate oriented rings for holes and packs cover ranges per country',()=>{
        const builder=window.TexasVectorGeometry.create();
        builder.add('M0,0L10,0L10,10L0,10ZM2,2L2,8L8,8L8,2Z');
        builder.add(null);
        builder.add('M20,20L25,20L25,25Z');
        const data=builder.finish();
        expect(Array.from(data.rings)).toEqual([0,4,4,4,20,3]);
        expect(Array.from(data.countries)).toEqual([0,2,8,2,2,14,2,3,23]);
        expect(Array.from(data.bounds)).toEqual([0,0,10,10,0,0,0,0,20,20,25,25]);
        const area=(start,count)=>{
            let sum=0;for(let i=0;i<count;i++){
                const a=(start+i)*2,b=(start+(i+1)%count)*2;
                sum+=data.vertices[a]*data.vertices[b+1]-data.vertices[b]*data.vertices[a+1];
            }return sum/2;
        };
        expect(area(0,4)).toBe(100);expect(area(4,4)).toBe(-36);
    });
    it('supports geographic path exponents and rejects nonpolygon geometry',()=>{
        const builder=window.TexasVectorGeometry.create();
        builder.add('M1e-3,-2.5L3,4L-5,6Z');
        expect(builder.finish().vertices[0]).toBeCloseTo(0.001);
        expect(()=>builder.add('M0,0C1,2,3,4,5,6Z')).toThrow();
        expect(()=>builder.add('L1,2')).toThrow();
        expect(()=>builder.add('M1,NaNZ')).toThrow();
    });
    it('owns independently transferable buffers',()=>{
        const builder=window.TexasVectorGeometry.create();builder.add('M0,0L1,0L1,1Z');
        const data=builder.finish();
        expect(new Set([data.vertices.buffer,data.rings.buffer,data.countries.buffer,data.bounds.buffer]).size).toBe(4);
        expect(data.vertices).toBeInstanceOf(Float32Array);expect(data.rings).toBeInstanceOf(Uint32Array);
    });
});
