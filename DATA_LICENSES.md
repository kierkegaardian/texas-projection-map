# Data, Asset, and Third-Party Library Licenses

Application source code is licensed under the MIT License (see [LICENSE](LICENSE)).
Bundled geographic datasets, imagery, flag assets, and third-party libraries retain
their respective licenses:

## Geographic & Statistical Datasets

- **Natural Earth** (`world.json`, `roads-data.js`, `data/ne_10m_populated_places_simple.json`,
  `data/ne_50m_populated_places_simple.json`, `data/ne_110m_populated_places_simple.json`,
  `data/ne_110m_lakes.json`, `data/ne_110m_rivers_lake_centerlines.json`,
  `data/ne_110m_geography_regions_elevation_points.json`): **Public Domain**
  (<https://www.naturalearthdata.com/about/terms-of-use/>).
- **U.S. Census Bureau / USGS National Atlas** (`states.json`, `texas.json`,
  `tx_counties.json`): **U.S. Government Public Domain**.
- **World Bank Open Data** (`data/country_stats.json` country indicators):
  **CC BY 4.0** (<https://datacatalog.worldbank.org/public-licenses>).
- **NASA Earth Observatory Blue Marble Next Generation** (`data/blue_marble_2048.png`,
  `data/topography_2048x1024.jpg`, `data/topography_5400.jpg`): **Public Domain**
  (<https://earthobservatory.nasa.gov/features/BlueMarble>).
- **GEBCO Bathymetry** (`data/gebco_bathy_2048x1024_8bit.jpg`): **Public Domain**
  (GEBCO Compilation Group, <https://www.gebco.net/>).

## Flag Assets

- **Flagpedia / FlagCDN & Wikimedia Commons** (`data/flags/`): **Public Domain / CC0**.
  See [data/flags/NOTICE.md](data/flags/NOTICE.md) and `data/flags/manifest.json`
  for per-file source URLs and SHA-256 hashes.

## Third-Party Libraries

- **D3.js v7** (`vendor/d3.v7.min.js`): **ISC License** — Copyright Mike Bostock.
- **Three.js** (`vendor/three.min.js`): **MIT License** — Copyright Three.js Authors.
