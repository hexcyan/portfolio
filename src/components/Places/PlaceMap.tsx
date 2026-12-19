"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import styles from "./Places.module.css";
import { buildMapStyle, readMapPalette } from "./map-style";

export interface MapPin {
    id: string;
    lat: number;
    lng: number;
    label: string;
    /** Tag colour; a pin without one uses the accent */
    color?: string;
}

interface PlaceMapProps {
    pins: MapPin[];
    /** Pin drawn selected (larger, with its name showing), as the focused pin always is */
    activeId?: string | null;
    onSelect?: (id: string) => void;
    /** Clicking the map reports the spot (the local admin places a pin this way) */
    onPick?: (lat: number, lng: number) => void;
    /** Points to keep in view while there are no pins: every place, when a filter (or a new entry) leaves none to show */
    extent?: { lat: number; lng: number }[];
    /** Pin the map flies to and stays on (the open place). Without one, every pin is fitted into view. */
    focusId?: string | null;
    /** Zoom used for the focused pin or a single pin; several pins are fitted into view instead */
    zoom?: number;
    className?: string;
}

type MapLibre = typeof import("maplibre-gl");

// room around the fitted pins: more at the sides and top, where a pin's name label opens
const FIT_PADDING = { top: 64, bottom: 40, left: 88, right: 88 };
const FIT_MAX_ZOOM = 15;

/** The themed map (MapLibre + OpenFreeMap tiles). The library loads only when a map is on the page. */
export default function PlaceMap({ pins, extent, activeId, focusId, onSelect, onPick, zoom = 14, className }: PlaceMapProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<MapLibreMap | null>(null);
    const libRef = useRef<MapLibre | null>(null);
    const markersRef = useRef(new Map<string, { marker: Marker; el: HTMLButtonElement }>());
    const fitKeyRef = useRef<string | null>(null);
    const [ready, setReady] = useState(false);
    const [failed, setFailed] = useState(false);

    // handlers are attached once; they read the latest callbacks from here
    const onSelectRef = useRef(onSelect);
    const onPickRef = useRef(onPick);
    useEffect(() => {
        onSelectRef.current = onSelect;
        onPickRef.current = onPick;
    });

    useEffect(() => {
        let cancelled = false;
        let map: MapLibreMap | null = null;
        let themeWatch: MutationObserver | null = null;
        const markers = markersRef.current;

        import("maplibre-gl")
            .then((lib) => {
                if (cancelled || !containerRef.current) return;
                // v6 ships its worker as a separate file; the bundler emits it and hands back its URL
                if (!lib.getWorkerUrl()) {
                    lib.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
                }
                map = new lib.Map({
                    container: containerRef.current,
                    style: buildMapStyle(readMapPalette()),
                    center: [0, 20],
                    zoom: 1,
                    attributionControl: false, // credited in .mapCredit below
                    dragRotate: false,
                    pitchWithRotate: false,
                    touchPitch: false,
                    reduceMotion: false, // motion is always on, as everywhere on this site
                });
                map.touchZoomRotate.disableRotation();
                map.keyboard.disableRotation();
                map.on("click", (e) => onPickRef.current?.(e.lngLat.lat, e.lngLat.lng));

                themeWatch = new MutationObserver(() => map?.setStyle(buildMapStyle(readMapPalette())));
                themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

                libRef.current = lib;
                mapRef.current = map;
                setReady(true);
            })
            .catch(() => {
                if (!cancelled) setFailed(true);
            });

        return () => {
            cancelled = true;
            themeWatch?.disconnect();
            markers.forEach((m) => m.marker.remove());
            markers.clear();
            map?.remove();
            mapRef.current = null;
            fitKeyRef.current = null;
        };
    }, []);

    // one DOM marker per pin, kept in step with the list
    useEffect(() => {
        const map = mapRef.current;
        const lib = libRef.current;
        if (!ready || !map || !lib) return;
        const markers = markersRef.current;

        const wanted = new Set(pins.map((p) => p.id));
        for (const [id, m] of markers) {
            if (!wanted.has(id)) {
                m.marker.remove();
                markers.delete(id);
            }
        }

        for (const pin of pins) {
            let entry = markers.get(pin.id);
            if (!entry) {
                // MapLibre positions the button with its own transform, so the diamond is a child
                const el = document.createElement("button");
                el.type = "button";
                el.className = styles.pin;
                const dot = document.createElement("span");
                dot.className = styles.pinDot;
                const name = document.createElement("span");
                name.className = styles.pinLabel;
                el.append(dot, name);
                const id = pin.id;
                el.addEventListener("click", (e) => {
                    e.stopPropagation(); // not a click on the map itself
                    onSelectRef.current?.(id);
                });
                const marker = new lib.Marker({ element: el, anchor: "center" })
                    .setLngLat([pin.lng, pin.lat])
                    .addTo(map);
                entry = { marker, el };
                markers.set(pin.id, entry);
            } else {
                entry.marker.setLngLat([pin.lng, pin.lat]);
            }
            entry.el.setAttribute("aria-label", pin.label);
            (entry.el.lastElementChild as HTMLElement).textContent = pin.label;
            if (pin.color) entry.el.style.setProperty("--pin-color", pin.color);
            else entry.el.style.removeProperty("--pin-color");
            entry.el.classList.toggle(styles.pinActive, pin.id === activeId || pin.id === focusId);
        }
    }, [ready, pins, activeId, focusId]);

    // what the camera frames: the pins, or the fallback extent while there are none
    const framed = pins.length > 0 ? pins : extent;

    const fit = useCallback(
        (animate: boolean) => {
            const map = mapRef.current;
            const lib = libRef.current;
            if (!map || !lib || !framed || framed.length === 0) return;
            if (framed.length === 1) {
                // first view jumps to `zoom`; after that only pan, keeping a closer zoom the visitor chose
                const target = { center: [framed[0].lng, framed[0].lat] as [number, number] };
                if (animate) map.easeTo({ ...target, zoom: Math.max(map.getZoom(), zoom), duration: 500 });
                else map.jumpTo({ ...target, zoom });
                return;
            }
            const bounds = new lib.LngLatBounds();
            framed.forEach((p) => bounds.extend([p.lng, p.lat]));
            map.fitBounds(bounds, { padding: FIT_PADDING, maxZoom: FIT_MAX_ZOOM, animate, duration: 600 });
        },
        [framed, zoom]
    );

    // Camera: fly to the focused pin, or bring every pin into view when the set changes
    // (first load, a filter, a moved pin, a place closed again)
    useEffect(() => {
        const map = mapRef.current;
        if (!ready || !map || !framed || framed.length === 0) return;
        const focus = focusId ? pins.find((p) => p.id === focusId) : undefined;
        const key = focus
            ? `@${focus.id}:${focus.lat},${focus.lng}`
            : (pins.length > 0 ? "pins:" : "extent:") + framed.map((p) => `${p.lat},${p.lng}`).join("|");
        if (key === fitKeyRef.current) return;
        const first = fitKeyRef.current === null;
        const hadPins = fitKeyRef.current?.startsWith("pins:") ?? false;
        fitKeyRef.current = key;

        if (focus) {
            const center: [number, number] = [focus.lng, focus.lat];
            if (first) map.jumpTo({ center, zoom });
            // keep a closer zoom the visitor chose; essential = animate whatever the OS motion setting says
            else map.flyTo({ center, zoom: Math.max(map.getZoom(), zoom), maxDuration: 1800, essential: true });
            return;
        }
        // a lone pin moved to a spot already on screen (the admin's click-to-place): leave the camera alone.
        // Coming from no pin at all (the overview) is different: that pin was just opened, so go to it.
        if (hadPins && pins.length === 1 && map.getBounds().contains([pins[0].lng, pins[0].lat])) return;
        fit(!first);
    }, [ready, pins, framed, focusId, zoom, fit]);

    return (
        <div className={`${styles.map} ${onPick ? styles.mapPicking : ""} ${className ?? ""}`}>
            <div ref={containerRef} className={styles.mapCanvas} />
            {failed ? (
                <span className={styles.mapNote}>The map could not start in this browser.</span>
            ) : (
                !ready && <span className={styles.mapNote}>Loading map…</span>
            )}
            {ready && (
                <div className={styles.mapControls}>
                    <button type="button" onClick={() => mapRef.current?.zoomIn()} aria-label="Zoom in" title="Zoom in">
                        +
                    </button>
                    <button type="button" onClick={() => mapRef.current?.zoomOut()} aria-label="Zoom out" title="Zoom out">
                        −
                    </button>
                    {(framed?.length ?? 0) > 1 && (
                        <button type="button" onClick={() => fit(true)} aria-label="Show every place" title="Show every place">
                            ⤢
                        </button>
                    )}
                </div>
            )}
            <span className={styles.mapCredit}>
                <a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a>{" "}
                <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">© OpenMapTiles</a>{" "}
                Data from{" "}
                <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>
            </span>
        </div>
    );
}
