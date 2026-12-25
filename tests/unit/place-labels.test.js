import {describe,expect,it} from 'vitest';
import '../../place-labels.js';
const labels=globalThis.TexasPlaceLabels;

describe('offline place labels',()=>{
    it('displays coordinates for known inherited statuses without changing stored entries',()=>{
        for(const placeLabel of ['Location lookup failed.','Location lookup unavailable (429).',
            'Location lookup unavailable.','Location unavailable','Locating...','Unknown','Unable to geocode','']) {
            const entry=Object.freeze({placeLabel,lat:30.25,lon:-97.75,note:'Keep this note'});
            expect(labels.display(entry)).toBe('Lat 30.25, Lon -97.75');
            expect(entry.placeLabel).toBe(placeLabel);
        }
        expect(labels.display({placeLabel:'  Austin, TX (ZIP 78701) ',lat:30,lon:-97})).toBe('Austin, TX (ZIP 78701)');
        expect(labels.display({placeLabel:'Unknown River'})).toBe('Unknown River');
        expect(labels.display({placeLabel:'Location lookup failed.',lat:NaN,lon:0})).toBe('Pinned place');
        expect(labels.display({placeLabel:'',lat:91,lon:0})).toBe('Pinned place');
    });

    it('never treats arbitrary current provider errors as place names',()=>{
        expect(labels.fromPin({lat:1,lon:2,location:{ok:false},placeLabel:'Provider maintenance <html>',postalLabel:'stale'},1,2)).toBe('Lat 1.00, Lon 2.00');
        expect(labels.fromPin({lat:30,lon:-97,location:{ok:true},placeLabel:'Austin, TX',postalLabel:'ZIP 78701'},30,-97)).toBe('Austin, TX (ZIP 78701)');
    });

    it('retains a reopened name through an offline refresh only at the same point',()=>{
        const saved={lat:30,lon:-97,placeLabel:'Austin',savedPlaceLabel:'Austin'};
        const failed={lat:30,lon:-97,location:{ok:false},placeLabel:''};
        expect(labels.fromPin({...saved,...failed},30,-96.995)).toBe('Lat 30.00, Lon -97.00');
        expect(labels.fromPin(labels.remember(failed,saved),30,-97)).toBe('Austin');
        expect(labels.fromPin(labels.remember({...failed,lon:-96.999},saved),30,-96.999)).toBe('Lat 30.00, Lon -97.00');
        expect(labels.remember(null,saved)).toBeNull();
        const updated={...failed,location:{ok:true},placeLabel:'New authoritative name'};
        expect(labels.fromPin(labels.remember(updated,saved),30,-97)).toBe('New authoritative name');
    });
});
