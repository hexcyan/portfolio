// /src/lib/places.ts
//
// The Places tab's data is one JSON file on the CDN, places/metadata.json, like the gallery's and the
// board's metadata. The local admin (/places/admin) is its only writer; the site reads it and picks up
// changes without a redeploy.
//
//   {
//     "categories": [ { "id": "food", "label": "Food", "color": "#f2a600" }, ... ],
//     "places": [ {
//       "slug": "ichiran-shibuya",          the address: /places/ichiran-shibuya
//       "name": "Ichiran Shibuya",
//       "nameLocal": "一蘭 渋谷店",           optional, name in the local script
//       "category": "food",                 which group of the list it sits in
//       "also": ["places"],                 optional: other categories whose filter should bring it up too
//       "order": 2,                         optional, position among same-rated entries of its category
//       "lat": 35.661, "lng": 139.7011,     optional, together: leave both out for something not on the map
//       "area": "Shibuya, Tokyo",           optional
//       "tags": ["ramen"],                  optional, ids from the unified tag system, for filtering
//       "visited": "2026-11-03",            optional
//       "rating": 4,                        optional, 1 to 5
//       "summary": "One line for the list", optional
//       "photos": [ { "path": "places/ichiran-shibuya/bowl.jpg", "caption": "The house bowl" } ],
//       "links": [ { "label": "Tabelog", "url": "https://tabelog.com/..." } ],
//       "review": "Markdown, with the blog's MDX components"
//     }, ... ]
//   }
//
// Most entries are places. One without lat/lng is something that is not on the map (a drink you can buy
// anywhere): it is listed, tagged and reviewed the same way, with no pin.
//
// `categories` is in the order the list shows them, each with the colour of its pins. A category that an
// entry names but the list leaves out still gets its own group, after the listed ones.
//
// Photos are separate files under places/<slug>/ on the same CDN; this file only holds their paths.

import { getCDNConfig } from "./cdn";

export interface PlaceLink {
    label: string;
    url: string;
}

export interface PlacePhotoRef {
    /** CDN path: places/<slug>/<file> for a place's own photos (a gallery image's path works too) */
    path: string;
    caption?: string;
}

export interface PlaceCategory {
    id: string;
    label: string;
    /** Pin colour; a category without one uses the accent */
    color?: string;
}

export interface PlaceMeta {
    slug: string;
    name: string;
    nameLocal?: string;
    /** Id of the category it is grouped under: its one home, which also colours its pin */
    category?: string;
    /** Other categories it belongs to as well: filtering the list by one of them brings it up too */
    also: string[];
    /** Position within its category among entries with the same rating, lowest first */
    order?: number;
    /** Both set, or both missing: an entry without them has no pin */
    lat?: number;
    lng?: number;
    area?: string;
    tags: string[];
    /** YYYY-MM-DD */
    visited?: string;
    rating?: number;
    summary?: string;
    photos: PlacePhotoRef[];
    links: PlaceLink[];
}

export interface Place extends PlaceMeta {
    /** Markdown body */
    review: string;
}

export interface PlacesData {
    /** in display order; every category an entry uses is here */
    categories: PlaceCategory[];
    /** in the order their category shows them */
    places: Place[];
}

const { storageZone, apiKey } = getCDNConfig();
const DATA_FILE = "places/metadata.json";
const dataUrl = () => `https://la.storage.bunnycdn.com/${storageZone}/${DATA_FILE}`;

export const PLACE_SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;

function text(value: unknown): string | undefined {
    if (value == null) return undefined;
    const s = String(value).trim();
    return s || undefined;
}

function record(value: unknown): Record<string, unknown> {
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function photoRefs(value: unknown): PlacePhotoRef[] {
    if (!Array.isArray(value)) return [];
    const refs: PlacePhotoRef[] = [];
    for (const item of value) {
        const path = text(typeof item === "string" ? item : record(item).path);
        if (!path || refs.some((r) => r.path === path)) continue;
        const caption = typeof item === "string" ? undefined : text(record(item).caption);
        refs.push(caption ? { path, caption } : { path });
    }
    return refs;
}

/** "street-food" → "Street food": the label of a category nobody has named yet. */
export function categoryLabel(id: string): string {
    const words = id.replace(/[-_]+/g, " ").trim();
    return words.charAt(0).toUpperCase() + words.slice(1);
}

/** One stored entry, checked and tidied. Null if it has no slug or name. */
function toPlace(raw: unknown): Place | null {
    const data = record(raw);
    const slug = text(data.slug);
    const name = text(data.name);
    if (!slug || !name) return null;

    const lat = data.lat == null || data.lat === "" ? NaN : Number(data.lat);
    const lng = data.lng == null || data.lng === "" ? NaN : Number(data.lng);
    const located = Number.isFinite(lat) && Number.isFinite(lng);
    const rating = Number(data.rating);
    const order = data.order == null || data.order === "" ? NaN : Number(data.order);
    const category = text(data.category)?.toLowerCase();
    const also = Array.isArray(data.also) ? data.also.map((c) => text(c)?.toLowerCase()).filter((c): c is string => !!c) : [];
    const links = Array.isArray(data.links)
        ? data.links
              .map((l) => ({ label: text(record(l).label) ?? "", url: text(record(l).url) ?? "" }))
              .filter((l) => l.label && /^https?:\/\//.test(l.url))
        : [];

    return {
        slug,
        name,
        nameLocal: text(data.nameLocal),
        category,
        also: category ? Array.from(new Set(also)).filter((c) => c !== category) : [],
        order: Number.isFinite(order) ? order : undefined,
        lat: located ? lat : undefined,
        lng: located ? lng : undefined,
        area: text(data.area),
        tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
        visited: text(data.visited),
        rating: Number.isFinite(rating) && rating > 0 ? Math.min(5, Math.round(rating)) : undefined,
        summary: text(data.summary),
        photos: photoRefs(data.photos),
        links,
        review: typeof data.review === "string" ? data.review.trim() : "",
    };
}

/**
 * The stored file, checked and put in display order.
 * Places: best rated first within a category (unrated after the rated ones), then by `order`, then (without
 * one) newest visit first, then by name. Grouping into categories is the caller's job.
 * Categories: the listed ones, then any an entry uses without being listed, so a new category appears as
 * soon as one entry names it.
 */
function toPlacesData(raw: unknown): PlacesData {
    const data = record(raw);

    const seen = new Set<string>();
    const places = (Array.isArray(data.places) ? data.places : [])
        .map(toPlace)
        .filter((p): p is Place => p !== null && !seen.has(p.slug) && !!seen.add(p.slug))
        .sort((a, b) => {
            if ((a.rating ?? 0) !== (b.rating ?? 0)) return (b.rating ?? 0) - (a.rating ?? 0);
            if (a.order != null && b.order != null && a.order !== b.order) return a.order - b.order;
            if ((a.order == null) !== (b.order == null)) return a.order != null ? -1 : 1;
            if (a.visited && b.visited && a.visited !== b.visited) return a.visited < b.visited ? 1 : -1;
            if (!a.visited !== !b.visited) return a.visited ? -1 : 1;
            return a.name.localeCompare(b.name);
        });

    const categories: PlaceCategory[] = [];
    for (const item of Array.isArray(data.categories) ? data.categories : []) {
        const id = text(record(item).id)?.toLowerCase();
        if (!id || categories.some((c) => c.id === id)) continue;
        categories.push({ id, label: text(record(item).label) ?? categoryLabel(id), color: text(record(item).color) });
    }
    for (const p of places) {
        for (const id of [p.category, ...p.also]) {
            if (id && !categories.some((c) => c.id === id)) categories.push({ id, label: categoryLabel(id) });
        }
    }

    return { categories, places };
}

const NOTHING: PlacesData = { categories: [], places: [] };

/**
 * Everything the tab shows. No file on the CDN yet (or no CDN configured) is an empty tab. Any other failure
 * throws: a page that is being refreshed then keeps its last good version instead of going blank.
 */
export async function getPlacesData(): Promise<PlacesData> {
    if (!storageZone || !apiKey) return NOTHING;

    const res = await fetch(dataUrl(), {
        headers: { AccessKey: apiKey, Accept: "application/json" },
        next: { tags: ["places"] },
    });
    if (res.status === 404) return NOTHING;
    if (!res.ok) throw new Error(`places: could not read ${DATA_FILE} (HTTP ${res.status})`);
    return toPlacesData(await res.json());
}

export async function getPlaceBySlug(slug: string): Promise<Place | null> {
    return (await getPlacesData()).places.find((p) => p.slug === slug) ?? null;
}

// ── Writing (the local admin only; nothing deployed calls these) ──

/**
 * The file as it is on the CDN this instant, past every cache: what a change must be made to.
 * Throws unless it was read, or is known not to exist yet, so a failed read is never mistaken for
 * "empty" and written back over the real data.
 */
export async function readPlacesDataFresh(): Promise<PlacesData> {
    if (!storageZone || !apiKey) throw new Error("places: the CDN is not configured");

    const res = await fetch(dataUrl(), { headers: { AccessKey: apiKey, Accept: "application/json" }, cache: "no-store" });
    if (res.status === 404) return { categories: [], places: [] };
    if (!res.ok) throw new Error(`places: could not read ${DATA_FILE} (HTTP ${res.status})`);
    return toPlacesData(await res.json());
}

/** Replaces the file on the CDN. Empty optional fields are left out of what is stored. */
export async function putPlacesData(data: PlacesData): Promise<void> {
    const writeKey = process.env.CDN_WRITE_KEY || apiKey;
    if (!storageZone || !writeKey) throw new Error("places: the CDN is not configured");

    const kept = (o: Record<string, unknown>) =>
        Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0)));
    const stored = {
        categories: data.categories.map((c) => kept({ id: c.id, label: c.label, color: c.color })),
        places: data.places.map((p) => ({
            ...kept({
                slug: p.slug, name: p.name, nameLocal: p.nameLocal, category: p.category, also: p.also, order: p.order,
                lat: p.lat, lng: p.lng, area: p.area, tags: p.tags, visited: p.visited, rating: p.rating,
                summary: p.summary, photos: p.photos, links: p.links,
            }),
            review: p.review.trim(),
        })),
    };

    const res = await fetch(dataUrl(), {
        method: "PUT",
        headers: { AccessKey: writeKey, "Content-Type": "application/octet-stream" },
        body: JSON.stringify(stored, null, 2) + "\n",
    });
    if (!res.ok) throw new Error(`places: could not write ${DATA_FILE} (HTTP ${res.status})`);
}
