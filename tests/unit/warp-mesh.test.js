import { describe, it, expect } from 'vitest';
import '../../warp-utils.js';
import '../../warp-mesh.js';

describe('buffered mean-value mesh mapping', () => {
    it('preserves the reference map across detail levels, seams and boundary points', () => {
        let maximumError = 0;
        for (const count of [12, 24, 96, 256, 512]) {
            const radius = 1 / Math.cos(Math.PI / count);
            const source = Array.from({length:count}, (_,i) => [radius*Math.cos(2*Math.PI*i/count),radius*Math.sin(2*Math.PI*i/count)]);
            // Concave destination: warping must preserve the reference weights.
            const destination = source.map(([x,y],i) => [300+220*x*(i%3 ? 1 : 0.5), 200+180*y]);
            const project = window.TexasWarpMesh.create(source,destination);
            const points = [[0,0], ...source];
            for (const radius of [0.1,0.7,0.999999999,1]) {
                for (let angle=0;angle<6.28;angle+=0.031) points.push([radius*Math.cos(angle),radius*Math.sin(angle)]);
            }
            for (const [x,y] of points) {
                const weights = window.TexasWarpUtils.meanValueWeights([x,y],source);
                const reference = weights.reduce((out,w,i) => [out[0]+w*destination[i][0],out[1]+w*destination[i][1]],[0,0]);
                const actual = project(x,y);
                maximumError = Math.max(maximumError,Math.hypot(actual[0]-reference[0],actual[1]-reference[1]));
            }
        }
        expect(maximumError).toBeLessThan(1e-7);
    });
});
