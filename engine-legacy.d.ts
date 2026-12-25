/** Typed contracts at the boundary with the existing D3 and geometry scripts. */
declare const TexasWarpUtils: {
    clamp(value: number, min: number, max: number): number;
    squareToDisk(u: number, v: number): WarpPoint;
    meanValueWeights(point: WarpPoint, polygon: WarpPoint[]): number[];
    lonLatToVector(lon: number, lat: number): number[];
    vectorToLonLat(vector: number[]): WarpPoint;
    rotateVector(vector: number[], axis: number[], angle: number): number[];
    resamplePolygon(points: WarpPoint[], count: number): WarpPoint[];
    cross3(a:number[], b:number[]):number[];
    dot3(a:number[], b:number[]):number;
    norm3(a:number[]):number;
};
interface WarpInversePoint { x: number; y: number; lon: number; lat: number }
interface WarpInverseGrid {
    step: number;
    points: WarpInversePoint[];
    buckets: Map<string, WarpInversePoint[]>;
    cellSize: number;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
}
interface GeoPointStream { point(x: number, y: number): void }
interface GeoStream extends GeoPointStream {
    lineStart():void; lineEnd():void; polygonStart():void; polygonEnd():void;
}
interface GeoStreamProjection { stream(sink:GeoStream):GeoStream }
interface GeoTransformPoint {
    point(this: { stream: GeoPointStream }, lon: number, lat: number): void;
}
interface GeoCircle { (): object; center(point: WarpPoint): GeoCircle; radius(radius: number): GeoCircle }
interface GeoProjection {
    stream(sink:GeoStream):GeoStream;
    (point:WarpPoint):WarpPoint;
    fitExtent(extent:[WarpPoint,WarpPoint],feature:object):GeoProjection;
    scale():number;
    scale(value:number):GeoProjection;
    translate():WarpPoint;
    translate(value:WarpPoint):GeoProjection;
}
interface GeoPolygonPathContext {
    moveTo(x:number,y:number):void;
    lineTo(x:number,y:number):void;
    closePath():void;
}
interface GeoPath {
    (feature:object):string|null;
    projection(transform:object):GeoPath;
    context(context:GeoPolygonPathContext):GeoPath;
    bounds(feature:object):[WarpPoint,WarpPoint];
    centroid(feature:object):WarpPoint;
}
declare const d3: {
    polygonArea(points:WarpPoint[]):number;
    polygonCentroid(points:WarpPoint[]):WarpPoint;
    polygonContains(points:WarpPoint[],point:WarpPoint):boolean;
    geoCentroid(feature:object):WarpPoint;
    geoCircle(): GeoCircle;
    geoTransform(transform: GeoTransformPoint): GeoStreamProjection;
    geoPath(): GeoPath;
    pathRound(digits:number):GeoPolygonPathContext & {toString():string};
    geoMercator():GeoProjection;
    geoEquirectangular():GeoProjection;
    geoEqualEarth():GeoProjection;
    geoAzimuthalEqualArea():GeoProjection;
    geoOrthographic():GeoProjection;
};
interface Window { TexasPathCache: typeof TexasPathCache }
