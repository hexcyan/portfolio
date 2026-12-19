"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import styles from "./Places.module.css";
import CategorySwatch from "./CategorySwatch";
import PlaceList, { type PlaceGroup } from "./PlaceList";
import PlaceMap, { type MapPin } from "./PlaceMap";
import Rating from "./Rating";
import type { PlaceCategory, PlaceMeta } from "@/lib/places";
import type { WorksTagDef } from "@/lib/works-metadata";
import TagPill, { TagClear } from "@/components/TagPill/TagPill";
import Toolbar, { ToolbarButton } from "@/components/Toolbar/Toolbar";
import win from "@/styles/window.module.css";

export interface PlaceCard extends Omit<PlaceMeta, "photos" | "links"> {
    /** CDN path of the first attached photo */
    cover?: string;
    /** its blur placeholder (data URI) from the deploy-time manifest */
    blur?: string;
}

interface PlacesShellProps {
    /** in display order within each category */
    places: PlaceCard[];
    /** in display order; every category an entry uses is here */
    categories: PlaceCategory[];
    globalTags: WorksTagDef[];
    /** Local dev only: the empty state links to the admin page */
    canEdit?: boolean;
    /** the open place's review, links and photos (/places/<slug>); nothing at /places */
    children: ReactNode;
}

/** Entries that name no category are grouped last, under this. */
const OTHER: PlaceCategory = { id: "", label: "Other" };

function visitedLabel(day: string): string {
    const date = new Date(`${day}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return day;
    return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/**
 * The Places tab: list on the left, map in the middle, and the open place in a panel on the right.
 * It is the layout of /places and /places/<slug>, so it stays mounted while places open and close:
 * the list and the map never reload, and the map flies to the open place's pin. An entry without a
 * location opens the same way; the map then shows every pin instead.
 *
 * The list is grouped by category, in the order categories.json gives; a category also colours its pins
 * and is the first filter in the toolbar. Tags and search narrow things further.
 */
export default function PlacesShell({ places, categories, globalTags, canEdit, children }: PlacesShellProps) {
    const pathname = usePathname();
    const router = useRouter();

    const slug = pathname.startsWith("/places/")
        ? decodeURIComponent(pathname.slice("/places/".length).replace(/\/$/, ""))
        : null;
    const open = slug ? places.find((p) => p.slug === slug) ?? null : null;

    // Filters start empty so the server can render every place; a shared ?cat=&tags=&q= link applies after mount
    const [search, setSearchLocal] = useState("");
    const [activeCat, setActiveCat] = useState<string | null>(null);
    const [activeTags, setActiveTags] = useState<Set<string>>(() => new Set());
    const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);
    const [hovered, setHovered] = useState<string | null>(null);

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const cat = params.get("cat");
        if (cat !== null) setActiveCat(cat);
        const tags = params.get("tags");
        if (tags) setActiveTags(new Set(tags.split(",").filter(Boolean)));
        const q = params.get("q");
        if (q) setSearchLocal(q);
    }, []);

    /** The current filters as a query string: every address in the tab carries them. */
    function query(cat: string | null, tags: Set<string>, q: string) {
        const params = new URLSearchParams();
        if (cat !== null) params.set("cat", cat);
        if (tags.size > 0) params.set("tags", Array.from(tags).join(","));
        if (q.trim()) params.set("q", q);
        const qs = params.toString();
        return qs ? `?${qs}` : "";
    }

    function syncUrl(overrides: { cat?: string | null; tags?: Set<string>; q?: string }) {
        const cat = overrides.cat !== undefined ? overrides.cat : activeCat;
        window.history.replaceState(null, "", pathname + query(cat, overrides.tags ?? activeTags, overrides.q ?? search));
    }

    function setSearch(value: string) {
        setSearchLocal(value);
        clearTimeout(debounceRef.current);
        if (!value.trim()) {
            syncUrl({ q: "" });
        } else {
            debounceRef.current = setTimeout(() => {
                syncUrl({ q: value });
            }, 300);
        }
    }

    // a category has its own set of tags, so choosing one starts its tag filter afresh
    function chooseCategory(cat: string | null) {
        setActiveCat(cat);
        setActiveTags(new Set());
        syncUrl({ cat, tags: new Set() });
    }

    function toggleTag(tagId: string) {
        setActiveTags((prev) => {
            const next = new Set(prev);
            if (next.has(tagId)) next.delete(tagId);
            else next.add(tagId);
            syncUrl({ tags: next });
            return next;
        });
    }

    function clearTags() {
        setActiveTags(new Set());
        syncUrl({ tags: new Set() });
    }

    const tagDefs = useMemo(() => new Map(globalTags.map((t) => [t.id, t])), [globalTags]);
    const tagLabel = (id: string) => tagDefs.get(id)?.label ?? id;
    const tagColor = (id: string) => tagDefs.get(id)?.color;

    // the categories that have entries, in order, with "Other" last for entries that name none
    const shownCategories = useMemo(() => {
        const used = categories.filter((c) => places.some((p) => p.category === c.id || p.also.includes(c.id)));
        return places.some((p) => !p.category) ? [...used, OTHER] : used;
    }, [categories, places]);
    const categoryOf = (p: PlaceCard) => shownCategories.find((c) => c.id === (p.category ?? "")) ?? OTHER;

    // An entry has one home category (its group in the list, its pin colour). It can belong to others as well:
    // a food market that is also a sight. Filtering by any of them brings it up, still under its home heading.
    const inCategory = useMemo(
        () => (activeCat === null ? places : places.filter((p) => (p.category ?? "") === activeCat || p.also.includes(activeCat))),
        [places, activeCat]
    );

    const allTags = useMemo(() => {
        const set = new Set<string>();
        inCategory.forEach((p) => p.tags.forEach((t) => set.add(t)));
        return Array.from(set).sort();
    }, [inCategory]);

    const filtered = useMemo(() => {
        let result = inCategory;

        if (activeTags.size > 0) {
            result = result.filter((p) => p.tags.some((t) => activeTags.has(t)));
        }

        if (search.trim()) {
            const q = search.toLowerCase();
            result = result.filter(
                (p) =>
                    p.name.toLowerCase().includes(q) ||
                    p.nameLocal?.toLowerCase().includes(q) ||
                    p.area?.toLowerCase().includes(q) ||
                    p.summary?.toLowerCase().includes(q) ||
                    p.tags.some((t) => t.toLowerCase().includes(q) || (tagDefs.get(t)?.label ?? t).toLowerCase().includes(q))
            );
        }

        return result;
    }, [inCategory, activeTags, search, tagDefs]);

    // the list: one group per category, in category order; `places` is already in order within each
    const groups = useMemo<PlaceGroup[]>(
        () =>
            shownCategories
                .map((category) => ({ category, places: filtered.filter((p) => (p.category ?? "") === category.id) }))
                .filter((g) => g.places.length > 0),
        [shownCategories, filtered]
    );

    // A pin takes its category's colour. The open place keeps its pin whatever the filters say.
    // An entry without a location (something that is not a place) has no pin.
    const pins = useMemo<MapPin[]>(() => {
        const colorOf = (p: PlaceCard) => shownCategories.find((c) => c.id === (p.category ?? ""))?.color;
        const shown = open && !filtered.includes(open) ? [...filtered, open] : filtered;
        return shown.flatMap((p) =>
            p.lat != null && p.lng != null ? [{ id: p.slug, lat: p.lat, lng: p.lng, label: p.name, color: colorOf(p) }] : []
        );
    }, [filtered, open, shownCategories]);

    // with no pin to show (a filter that leaves only things that are not places), the map still frames every place
    const extent = useMemo(
        () => places.flatMap((p) => (p.lat != null && p.lng != null ? [{ lat: p.lat, lng: p.lng }] : [])),
        [places]
    );

    // "places" while everything listed is one; "reviews" once something that is not on the map joins them
    const noun = places.every((p) => p.lat != null && p.lng != null) ? "place" : "review";

    const qs = query(activeCat, activeTags, search);
    const placeHref = (id: string) => `/places/${id}${qs}`;

    // An address for a place that does not exist (a typo, or one removed since): show the list at its own address.
    useEffect(() => {
        if (slug && !open) router.replace(`/places${qs}`);
    }, [slug, open, qs, router]);

    // a place opens at the top of its panel, and its card comes into view in the list (it may have been opened from a pin)
    const detailRef = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        if (detailRef.current) detailRef.current.scrollTop = 0;
        if (slug) document.getElementById(`place-${slug}`)?.scrollIntoView({ block: "nearest" });
    }, [slug]);

    return (
        <div className={`${win.fill} ${styles.explorer}`}>
            <Toolbar
                title={<><span>📍</span><span>Places</span></>}
                search={{ value: search, onChange: setSearch, placeholder: "filter places..." }}
                view={
                    shownCategories.length > 1 && (
                        <>
                            <ToolbarButton active={activeCat === null} onClick={() => chooseCategory(null)}>
                                All
                            </ToolbarButton>
                            {shownCategories.map((c) => (
                                <ToolbarButton key={c.id} active={activeCat === c.id} onClick={() => chooseCategory(c.id)}>
                                    <CategorySwatch color={c.color} />
                                    {c.label}
                                </ToolbarButton>
                            ))}
                        </>
                    )
                }
                count={
                    filtered.length !== places.length
                        ? `${filtered.length}/${places.length} ${noun}s`
                        : `${places.length} ${noun}${places.length !== 1 ? "s" : ""}`
                }
                filters={
                    allTags.length > 0 && (
                        <>
                            {allTags.map((tag) => (
                                <TagPill
                                    key={tag}
                                    color={tagColor(tag)}
                                    active={activeTags.has(tag)}
                                    onClick={() => toggleTag(tag)}
                                >
                                    {tagLabel(tag)}
                                </TagPill>
                            ))}
                            {activeTags.size > 0 && <TagClear onClick={clearTags} />}
                        </>
                    )
                }
            />

            {places.length === 0 ? (
                <div className={`${win.body} ${styles.empty}`}>
                    <span>No places yet.</span>
                    {canEdit && (
                        <span>
                            <Link href="/places/admin">Add the first place</Link>
                        </span>
                    )}
                </div>
            ) : (
                <div className={`${styles.split} ${open ? styles.splitOpen : ""}`}>
                    <PlaceList
                        groups={groups}
                        openSlug={slug}
                        hrefFor={placeHref}
                        tagLabel={tagLabel}
                        tagColor={tagColor}
                        onHover={setHovered}
                    />

                    <PlaceMap
                        pins={pins}
                        extent={extent}
                        activeId={hovered}
                        focusId={slug}
                        zoom={15}
                        onSelect={(id) => {
                            if (id !== slug) router.push(placeHref(id));
                        }}
                        className={styles.splitMap}
                    />

                    <aside className={styles.detail} aria-hidden={!open}>
                        {open && (
                            <div className={styles.detailInner}>
                                <header className={styles.detailHead}>
                                    <div className={styles.detailTitle}>
                                        <h2 className={styles.detailName}>{open.name}</h2>
                                        <Link href={`/places${qs}`} className={styles.detailClose} aria-label="Close this place" title="Close">
                                            ✕
                                        </Link>
                                    </div>
                                    <div className={styles.detailFacts}>
                                        <span className={styles.detailCategory}>
                                            <CategorySwatch color={categoryOf(open).color} />
                                            {categoryOf(open).label}
                                        </span>
                                        {open.also.length > 0 && (
                                            <span>also {open.also.map((id) => categories.find((c) => c.id === id)?.label ?? id).join(", ")}</span>
                                        )}
                                        {open.nameLocal && <span>{open.nameLocal}</span>}
                                        {open.area && <span>{open.area}</span>}
                                        {open.visited && <span>visited {visitedLabel(open.visited)}</span>}
                                        {open.rating && <Rating value={open.rating} />}
                                    </div>
                                    {open.tags.length > 0 && (
                                        <div className={styles.detailTags}>
                                            {open.tags.map((tag) => (
                                                <TagPill key={tag} color={tagColor(tag)}>
                                                    {tagLabel(tag)}
                                                </TagPill>
                                            ))}
                                        </div>
                                    )}
                                </header>
                                <div ref={detailRef} className={styles.detailBody}>
                                    {children}
                                </div>
                            </div>
                        )}
                    </aside>
                </div>
            )}
        </div>
    );
}
