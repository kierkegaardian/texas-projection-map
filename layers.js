// layers.js

/* global TexasLayersCore, TexasLayersOverlays */

window.TexasLayers = (function() {
    const core = TexasLayersCore;
    const overlays = TexasLayersOverlays;

    return {
        init: core.init,
        setGeometryProvider: overlays.setGeometryProvider,
        getRenderState: overlays.getRenderState,
        clearHover: overlays.clearHover,
        getCityHoverHtml: overlays.getCityHoverHtml,
        selectCity: overlays.selectCity,
        setLegendCallback: core.setLegendCallback,
        setSkin: core.setSkin,
        getCurrentSkin: core.getCurrentSkin,
        setChoropleth: core.setChoropleth,
        setZoomScale: overlays.setZoomScale,
        setViewport: core.setViewport,
        refreshViewport: overlays.refreshViewport,
        setFeatureToggle: overlays.setFeatureToggle,
        setFeatureToggles: overlays.setFeatureToggles,
        invalidateGeometry: overlays.invalidateGeometry,
        getCountryFill: core.getCountryFill,
        getHoverHtml: core.getHoverHtml,
        getChoroplethInfo: core.getChoroplethInfo,
        setLastCountryHtml: core.setLastCountryHtml,
        getLastCountryHtml: core.getLastCountryHtml,
        renderFeatures: overlays.renderFeatures
    };
})();
