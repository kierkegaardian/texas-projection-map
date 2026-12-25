# Offline quiz flags

These files supply the existing country and U.S. state quiz clues. They were
retrieved on 2026-09-05 and are bundled so quizzes require no external connection.
The inventory covers the existing 180 country features and 52 state/DC/Puerto Rico
features; it does not add geographic regions or quiz modes.

Most PNGs come from [Flagpedia / FlagCDN](https://flagpedia.net/download/api),
which provides free programmatic downloads based on Wikimedia Commons vector
files. Original proportions and 320-pixel width are retained. Four SVGs come
directly from Wikimedia Commons: [Washington, D.C.](https://commons.wikimedia.org/wiki/File:Flag_of_Washington,_D.C.svg),
[Puerto Rico](https://commons.wikimedia.org/wiki/File:Flag_of_Puerto_Rico.svg),
[Northern Cyprus](https://commons.wikimedia.org/wiki/File:Flag_of_the_Turkish_Republic_of_Northern_Cyprus.svg)
and [Somaliland](https://commons.wikimedia.org/wiki/File:Flag_of_Somaliland.svg).
The D.C. file is offered under CC0. Consult the linked source descriptions for
the underlying images' attribution and licensing information.

`manifest.json` records each source URL, retrieval time, SHA-256, byte count and
PNG dimensions, along with all quiz-to-file mappings. Four obsolete codes produced
by the prior Intl name lookup were corrected: Germany `dd` to `de`, Vanuatu `nh`
to `vu`, Yemen `yd` to `ye`, and Zimbabwe `rh` to `zw`. D.C.'s obsolete direct URL
was replaced with the current original file. Northern Cyprus and Somaliland now
have distinct flags matching their existing map labels instead of reusing Cyprus
and Somalia. Their shared `-99` source ID is not used as a flag lookup key; the
bundled names are unique. No map regions or labels were added.

The normal web build verifies inventory coverage and asset hashes before copying
these files. No runtime image requests go to the original providers.
