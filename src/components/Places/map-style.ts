// The places map is drawn from the theme's colour roles, so it changes with the theme like the rest of the
// window. Tiles are OpenFreeMap's (OpenMapTiles schema); nothing here names a theme.

import type { StyleSpecification } from "maplibre-gl";

type RGBA = [number, number, number, number];

export interface MapPalette {
    land: string;
    water: string;
    green: string;
    building: string;
    roadMinor: string;
    road: string;
    roadMajor: string;
    rail: string;
    boundary: string;
    label: string;
    labelMuted: string;
    labelWater: string;
}

let probe: CanvasRenderingContext2D | null = null;

/** Any CSS colour to RGBA, by painting one canvas pixel with it. */
function rgba(css: string): RGBA {
    if (!probe) {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        probe = canvas.getContext("2d", { willReadFrequently: true });
    }
    if (!probe) return [0, 0, 0, 1];
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = "transparent"; // an unparsable value below leaves this in place
    probe.fillStyle = css.trim();
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
}

/** `fg` painted over an opaque `bg`. */
function over(fg: RGBA, bg: RGBA): RGBA {
    const a = fg[3];
    return [0, 1, 2].map((i) => fg[i] * a + bg[i] * (1 - a)).concat(1) as RGBA;
}

/** `amount` of `b` mixed into `a` (both opaque). */
function mix(a: RGBA, b: RGBA, amount: number): RGBA {
    return [0, 1, 2].map((i) => a[i] * (1 - amount) + b[i] * amount).concat(1) as RGBA;
}

function luma(c: RGBA): number {
    return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
}

/** Mixes `b` into `a` until the two differ in lightness by `step`, and never more than `max` of the way. */
function shade(a: RGBA, b: RGBA, step: number, max = 0.7): RGBA {
    const gap = Math.abs(luma(a) - luma(b));
    return mix(a, b, gap === 0 ? 0 : Math.min(max, step / gap));
}

function hex(c: RGBA): string {
    return "#" + [0, 1, 2].map((i) => Math.round(c[i]).toString(16).padStart(2, "0")).join("");
}

/** Reads the current theme's roles from <html> and derives the map colours from them. */
export function readMapPalette(): MapPalette {
    const css = getComputedStyle(document.documentElement);
    const role = (name: string) => rgba(css.getPropertyValue(name));

    const desk = over(role("--background"), [0, 0, 0, 1]);
    const land = over(role("--box-bg"), desk); // the window body as it appears on the desktop
    const ink = over(role("--text-color"), land);
    const accent = over(role("--cyan"), land);
    const bar = over(role("--statusbar-bg"), land);

    // water leans toward the bar colour by a fixed step of lightness: enough to read as sea in every theme,
    // without a white window (xp) getting a sea as dark as its status bar
    const water = shade(land, bar, 0.12);

    return {
        land: hex(land),
        water: hex(water),
        green: hex(mix(land, accent, 0.08)),
        building: hex(mix(land, ink, 0.1)),
        roadMinor: hex(mix(land, ink, 0.14)),
        road: hex(mix(land, ink, 0.26)),
        roadMajor: hex(mix(land, ink, 0.4)),
        rail: hex(mix(land, accent, 0.5)),
        boundary: hex(mix(land, ink, 0.45)),
        label: hex(ink),
        labelMuted: hex(mix(land, ink, 0.65)),
        labelWater: hex(mix(water, ink, 0.55)),
    };
}

const TILES = "https://tiles.openfreemap.org";

const isLine = ["match", ["geometry-type"], ["LineString", "MultiLineString"], true, false];
const isArea = ["match", ["geometry-type"], ["Polygon", "MultiPolygon"], true, false];
const roadClass = (...classes: string[]) => ["all", isLine, ["match", ["get", "class"], classes, true, false]];

/** Latin name with the local-script name under it (東京 under Tokyo), as OpenMapTiles styles do. */
const NAME = [
    "case",
    ["has", "name:nonlatin"],
    ["concat", ["get", "name:latin"], "\n", ["get", "name:nonlatin"]],
    ["coalesce", ["get", "name_en"], ["get", "name"]],
];

/** One line for the small labels (neighbourhoods, stations): two lines each crowd a street-level view. */
const NAME_SHORT = ["coalesce", ["get", "name:latin"], ["get", "name_en"], ["get", "name"]];

const width = (...stops: number[]) => ["interpolate", ["exponential", 1.4], ["zoom"], ...stops];

export function buildMapStyle(p: MapPalette): StyleSpecification {
    const label = (color: string) => ({
        "text-color": color,
        "text-halo-color": p.land,
        "text-halo-width": 1.2,
    });
    const place = (
        id: string,
        filter: unknown,
        font: string,
        size: unknown,
        color: string,
        extra: Record<string, unknown> = {},
        zoom: { minzoom?: number; maxzoom?: number } = {}
    ) => ({
        id,
        type: "symbol",
        source: "openmaptiles",
        "source-layer": "place",
        ...zoom,
        filter,
        layout: { "text-field": NAME, "text-font": [font], "text-size": size, "text-max-width": 8, ...extra },
        paint: label(color),
    });

    const style = {
        version: 8,
        glyphs: `${TILES}/fonts/{fontstack}/{range}.pbf`,
        sources: { openmaptiles: { type: "vector", url: `${TILES}/planet` } },
        layers: [
            { id: "land", type: "background", paint: { "background-color": p.land } },
            {
                id: "park",
                type: "fill",
                source: "openmaptiles",
                "source-layer": "park",
                filter: isArea,
                paint: { "fill-color": p.green },
            },
            {
                id: "wood",
                type: "fill",
                source: "openmaptiles",
                "source-layer": "landcover",
                minzoom: 8,
                filter: ["all", isArea, ["==", ["get", "class"], "wood"]],
                paint: { "fill-color": p.green },
            },
            {
                id: "water",
                type: "fill",
                source: "openmaptiles",
                "source-layer": "water",
                filter: ["all", isArea, ["!=", ["get", "brunnel"], "tunnel"]],
                paint: { "fill-color": p.water },
            },
            {
                id: "waterway",
                type: "line",
                source: "openmaptiles",
                "source-layer": "waterway",
                minzoom: 9,
                filter: isLine,
                paint: { "line-color": p.water, "line-width": width(9, 0.6, 16, 4) },
            },
            {
                id: "building",
                type: "fill",
                source: "openmaptiles",
                "source-layer": "building",
                minzoom: 14,
                paint: { "fill-color": p.building, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0, 15, 1] },
            },
            {
                id: "runway",
                type: "line",
                source: "openmaptiles",
                "source-layer": "aeroway",
                minzoom: 10,
                filter: ["all", isLine, ["==", ["get", "class"], "runway"]],
                paint: { "line-color": p.road, "line-width": width(10, 1, 16, 24) },
            },
            {
                id: "road-minor",
                type: "line",
                source: "openmaptiles",
                "source-layer": "transportation",
                minzoom: 12,
                filter: roadClass("minor", "service", "track"),
                layout: { "line-cap": "round", "line-join": "round" },
                paint: { "line-color": p.roadMinor, "line-width": width(12, 0.5, 16, 3, 20, 14) },
            },
            {
                id: "road",
                type: "line",
                source: "openmaptiles",
                "source-layer": "transportation",
                minzoom: 8,
                filter: roadClass("primary", "secondary", "tertiary", "trunk"),
                layout: { "line-cap": "round", "line-join": "round" },
                paint: { "line-color": p.road, "line-width": width(8, 0.4, 12, 1.4, 16, 6, 20, 22) },
            },
            {
                id: "road-major",
                type: "line",
                source: "openmaptiles",
                "source-layer": "transportation",
                minzoom: 5,
                filter: roadClass("motorway"),
                layout: { "line-cap": "round", "line-join": "round" },
                paint: { "line-color": p.roadMajor, "line-width": width(5, 0.4, 10, 1.4, 16, 7, 20, 24) },
            },
            {
                id: "rail",
                type: "line",
                source: "openmaptiles",
                "source-layer": "transportation",
                minzoom: 8,
                filter: ["all", isLine, ["==", ["get", "class"], "rail"], ["!", ["has", "service"]]],
                paint: { "line-color": p.rail, "line-width": width(8, 0.5, 14, 1.4, 18, 3) },
            },
            {
                id: "transit",
                type: "line",
                source: "openmaptiles",
                "source-layer": "transportation",
                minzoom: 12,
                filter: ["all", isLine, ["==", ["get", "class"], "transit"]],
                paint: { "line-color": p.rail, "line-width": width(12, 0.5, 18, 2.4), "line-dasharray": [3, 2] },
            },
            {
                id: "boundary-region",
                type: "line",
                source: "openmaptiles",
                "source-layer": "boundary",
                minzoom: 5,
                filter: ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]],
                paint: { "line-color": p.boundary, "line-width": 0.6, "line-dasharray": [2, 3], "line-opacity": 0.6 },
            },
            {
                id: "boundary-country",
                type: "line",
                source: "openmaptiles",
                "source-layer": "boundary",
                filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]],
                paint: { "line-color": p.boundary, "line-width": width(2, 0.6, 10, 1.6) },
            },
            {
                id: "water-name",
                type: "symbol",
                source: "openmaptiles",
                "source-layer": "water_name",
                filter: ["match", ["geometry-type"], ["Point", "MultiPoint"], true, false],
                layout: {
                    "text-field": NAME,
                    "text-font": ["Noto Sans Italic"],
                    "text-size": ["interpolate", ["linear"], ["zoom"], 0, 10, 8, 13],
                    "text-letter-spacing": 0.15,
                    "text-max-width": 5,
                },
                paint: { "text-color": p.labelWater },
            },
            {
                id: "station",
                type: "symbol",
                source: "openmaptiles",
                "source-layer": "poi",
                minzoom: 13,
                filter: ["all", ["==", ["get", "class"], "railway"], ["==", ["get", "subclass"], "station"]],
                layout: {
                    "text-field": NAME_SHORT,
                    "text-padding": 6,
                    "text-font": ["Noto Sans Italic"],
                    "text-size": ["interpolate", ["linear"], ["zoom"], 13, 10, 17, 12],
                    "text-max-width": 7,
                },
                paint: label(p.rail),
            },
            place(
                "place-other",
                ["match", ["get", "class"], ["city", "continent", "country", "state", "town", "village"], false, true],
                "Noto Sans Regular",
                ["interpolate", ["linear"], ["zoom"], 11, 10, 15, 12],
                p.labelMuted,
                { "text-field": NAME_SHORT, "text-letter-spacing": 0.05, "text-padding": 8 },
                { minzoom: 12 }
            ),
            place(
                "place-village",
                ["==", ["get", "class"], "village"],
                "Noto Sans Regular",
                ["interpolate", ["linear"], ["zoom"], 10, 10, 14, 13],
                p.labelMuted,
                { "text-field": NAME_SHORT },
                { minzoom: 10 }
            ),
            place(
                "place-town",
                ["==", ["get", "class"], "town"],
                "Noto Sans Regular",
                ["interpolate", ["linear"], ["zoom"], 7, 10, 12, 14],
                p.label,
                {},
                { minzoom: 7 }
            ),
            place(
                "place-state",
                ["==", ["get", "class"], "state"],
                "Noto Sans Italic",
                ["interpolate", ["linear"], ["zoom"], 5, 10, 8, 13],
                p.labelMuted,
                { "text-letter-spacing": 0.1 },
                { minzoom: 5, maxzoom: 8 }
            ),
            place(
                "place-city",
                ["==", ["get", "class"], "city"],
                "Noto Sans Bold",
                ["interpolate", ["exponential", 1.2], ["zoom"], 3, 10, 7, 13, 11, 17],
                p.label,
                {},
                { minzoom: 3 }
            ),
            place(
                "place-country",
                ["==", ["get", "class"], "country"],
                "Noto Sans Bold",
                ["interpolate", ["linear"], ["zoom"], 1, 10, 5, 16],
                p.label,
                { "text-max-width": 6.25 },
                { maxzoom: 7 }
            ),
        ],
    };

    return style as unknown as StyleSpecification;
}
