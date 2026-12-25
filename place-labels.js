// @ts-check
/** @typedef {{placeLabel?:unknown,lat?:unknown,lon?:unknown}} PlaceLabelEntry */
/** @typedef {PlaceLabelEntry & {postalLabel?:unknown,savedPlaceLabel?:unknown,location?:{ok?:unknown}|null}} PinLabelState */
var TexasPlaceLabels = (() => {
    // Exact status strings emitted by earlier app versions or the geocoder.
    const status=/^(?:Location lookup (?:failed|unavailable)(?: \(\d{3}\))?\.?|Location unavailable\.?|Locating\.\.\.|Unknown|Unable to geocode)$/i;
    /** @param {unknown} value */
    function clean(value) {
        const label=typeof value==='string'?value.trim():'';
        return status.test(label)?'':label;
    }
    /** @param {PlaceLabelEntry} entry */
    function display(entry) {
        const label=clean(entry.placeLabel);
        if(label)return label;
        const {lat,lon}=entry;
        return typeof lat==='number'&&Number.isFinite(lat)&&Math.abs(lat)<=90&&
            typeof lon==='number'&&Number.isFinite(lon)&&Math.abs(lon)<=180
            ? `Lat ${lat.toFixed(2)}, Lon ${lon.toFixed(2)}`:'Pinned place';
    }
    /** @param {PinLabelState|null} state @param {number} lat @param {number} lon */
    function fromPin(state,lat,lon) {
        if(state?.lat!==lat||state?.lon!==lon)return display({lat,lon});
        const live=state?.location?.ok===false?'':clean(state?.placeLabel);
        const postal=typeof state?.postalLabel==='string'?state.postalLabel.trim():'';
        const label=live?(postal?`${live} (${postal})`:live):clean(state?.savedPlaceLabel);
        return display({placeLabel:label,lat,lon});
    }
    /** Carry a reopened entry's label only while inspecting those exact coordinates.
     * @param {PinLabelState|null} next @param {PinLabelState|null} previous
     * @returns {PinLabelState|null}
     */
    function remember(next,previous) {
        if(!next||!previous||next.lat!==previous.lat||next.lon!==previous.lon)return next;
        return {...next,savedPlaceLabel:previous.savedPlaceLabel};
    }
    return {clean,display,fromPin,remember};
})();
globalThis.TexasPlaceLabels=TexasPlaceLabels;
