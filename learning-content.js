window.TexasLearningContent = (function() {
    const lessons = [
        {
            id: "distortion-basics",
            title: "Lesson 1: Distortion Basics",
            goal: "See how forcing the world into Texas changes shape and spacing.",
            blurb: "This lesson compares a regular world map with the Texas-shaped version so you can spot what gets stretched, bent, or squeezed.",
            preset: {
                containerName: "Texas",
                viewMode: "compare",
                baseProjection: "equirectangular",
                warpStrength: 1,
                radialExponent: 1,
                warpMode: "radial",
                meshSegments: 96,
                poleLat: 90,
                poleLon: 0,
                poleSpin: 0,
                showGhost: true,
                showGrid: true,
                heatmap: false,
                choropleth: "none",
                toggles: {
                    weather: false,
                    rivers: false,
                    lakes: false,
                    roads: false,
                    cities: false,
                    peaks: false,
                    txCounties: false
                },
                quizMode: "off"
            },
            steps: [
                "Drag the compare handle and notice how coastlines and country shapes stop lining up.",
                "Look at the grid circles and find places that look stretched or squeezed.",
                "Use the ghost outline to compare the Texas map with the regular world map."
            ],
            takeaway: "Maps always make tradeoffs. When we force the world into Texas, shape and spacing change a lot.",
            completionMode: "manual"
        },
        {
            id: "projection-story",
            title: "Lesson 2: Projection Story",
            goal: "Compare how different base projections tell different stories before the Texas warp happens.",
            blurb: "Mercator, Equal Area, and Orthographic all start with different priorities. This lesson helps you compare them on purpose.",
            preset: {
                containerName: "Texas",
                viewMode: "compare",
                baseProjection: "mercator",
                warpStrength: 1,
                radialExponent: 1,
                warpMode: "radial",
                meshSegments: 96,
                poleLat: 90,
                poleLon: 0,
                poleSpin: 0,
                showGhost: false,
                showGrid: false,
                heatmap: false,
                choropleth: "none",
                toggles: {
                    weather: false,
                    rivers: false,
                    lakes: false,
                    roads: false,
                    cities: false,
                    peaks: false,
                    txCounties: false
                },
                quizMode: "off"
            },
            steps: [
                "Tap Mercator, Equal Area, and Orthographic in the preset row.",
                "After each change, compare what grows, shrinks, or shifts on the left side of the split view.",
                "Decide which base projection feels best for area, globe-like shape, or familiar navigation."
            ],
            takeaway: "A projection is not just a picture. It is a choice about what to preserve and what to distort.",
            completionMode: "manual"
        },
        {
            id: "data-vs-shape",
            title: "Lesson 3: Data vs Shape",
            goal: "See that land size and people are different kinds of information.",
            blurb: "The map outline shows shape, but the data layer shows a different story. This lesson focuses on population.",
            preset: {
                containerName: "Texas",
                viewMode: "warped",
                baseProjection: "mercator",
                warpStrength: 1,
                radialExponent: 1,
                warpMode: "radial",
                meshSegments: 96,
                poleLat: 90,
                poleLon: 0,
                poleSpin: 0,
                showGhost: false,
                showGrid: false,
                heatmap: false,
                choropleth: "population",
                toggles: {
                    weather: false,
                    rivers: false,
                    lakes: false,
                    roads: false,
                    cities: true,
                    peaks: false,
                    txCounties: false
                },
                quizMode: "off"
            },
            steps: [
                "Turn on the population layer and compare bright, dark, large, and small countries.",
                "Hover or tap a few countries to compare population with land area and density.",
                "Use city labels to notice where people cluster even when the land outline looks smaller."
            ],
            takeaway: "A big country is not always a crowded one. Shape, area, and population are different map questions.",
            completionMode: "manual"
        },
        {
            id: "county-swap",
            title: "Lesson 4: County Swap",
            goal: "Translate a warped world location into Texas county space.",
            blurb: "This lesson uses the county overlay and quiz HUD to show how a real city can land inside a Texas county after the warp.",
            preset: {
                containerName: "Texas",
                viewMode: "warped",
                baseProjection: "mercator",
                warpStrength: 1,
                radialExponent: 1,
                warpMode: "radial",
                meshSegments: 96,
                poleLat: 90,
                poleLon: 0,
                poleSpin: 0,
                showGhost: false,
                showGrid: false,
                heatmap: false,
                choropleth: "none",
                toggles: {
                    weather: false,
                    rivers: false,
                    lakes: false,
                    roads: false,
                    cities: false,
                    peaks: false,
                    txCounties: true
                },
                quizMode: "county-swap"
            },
            steps: [
                "Press Start in Practice to place a city into Texas space.",
                "Use the county outline and marker to decide which county contains the landed city.",
                "Tap the map again to move to the next city and compare new landings."
            ],
            takeaway: "A warped map can translate world places into a totally different local grid, like Texas counties.",
            completionMode: "manual",
            hudPrompt: "County Swap lesson: find the Texas county that matches the marker.",
            hudHint: "Use the county outlines and tap the county that contains the landed city."
        },
        {
            id: "flag-command",
            title: "Lesson 5: Flag Command",
            goal: "Recognize places from their flags instead of their map labels.",
            blurb: "This turns practice into a faster recognition drill. You see the flag first, then hunt for the right place on the map.",
            preset: {
                containerName: "Texas",
                viewMode: "warped",
                baseProjection: "mercator",
                warpStrength: 1,
                radialExponent: 1,
                warpMode: "radial",
                meshSegments: 96,
                poleLat: 90,
                poleLon: 0,
                poleSpin: 0,
                showGhost: false,
                showGrid: false,
                heatmap: false,
                choropleth: "none",
                toggles: {
                    weather: false,
                    rivers: false,
                    lakes: false,
                    roads: false,
                    cities: false,
                    peaks: false,
                    txCounties: false
                },
                quizMode: "flag-country"
            },
            steps: [
                "Press Start in Practice and use the flag card instead of a text label.",
                "Score three right in a row without turning on city labels or other hints.",
                "Switch to Flag Battle (U.S. State) and see whether your recognition still holds up."
            ],
            takeaway: "Maps are not just about shapes. Good geography knowledge also means recognizing symbols and connecting them back to place.",
            completionMode: "manual",
            hudPrompt: "Flag Command: match the flag to the correct place.",
            hudHint: "Stay in warped or compare view if you want the Texas gimmick. The quiz works in flat view too."
        }
    ];

    function getLessons() {
        return lessons.map((lesson) => ({
            ...lesson,
            steps: lesson.steps.slice(),
            preset: {
                ...lesson.preset,
                toggles: { ...lesson.preset.toggles }
            }
        }));
    }

    return {
        getLessons
    };
})();
