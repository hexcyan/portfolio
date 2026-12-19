"use client";

import Link from "next/link";
import styles from "./Places.module.css";
import CategorySwatch from "./CategorySwatch";
import type { PlaceCard } from "./PlacesShell";
import Rating from "./Rating";
import { thumbUrl } from "@/lib/cdn";
import type { PlaceCategory } from "@/lib/places";
import TagPill from "@/components/TagPill/TagPill";

export interface PlaceGroup {
    category: PlaceCategory;
    /** already filtered, in display order */
    places: PlaceCard[];
}

interface PlaceListProps {
    /** one per category that has something to show, in category order */
    groups: PlaceGroup[];
    /** the place open in the panel on the right: its card is marked */
    openSlug: string | null;
    hrefFor: (slug: string) => string;
    tagLabel: (id: string) => string;
    tagColor: (id: string) => string | undefined;
    /** the card under the pointer or focus: the map lights its pin */
    onHover: (slug: string | null) => void;
}

/** The list on the left of the Places tab, grouped by category. It stays in place while a place is open. */
export default function PlaceList({ groups, openSlug, hrefFor, tagLabel, tagColor, onHover }: PlaceListProps) {
    return (
        <div className={styles.list}>
            {groups.length === 0 && <span className={styles.listNote}>No places match these filters.</span>}
            {groups.map(({ category, places }) => (
                <section key={category.id} className={styles.group}>
                    <h3 className={styles.groupHead}>
                        <CategorySwatch color={category.color} />
                        <span>{category.label}</span>
                        <span className={styles.groupCount}>{places.length}</span>
                    </h3>
                    {places.map((p) => {
                        const onMap = p.lat != null && p.lng != null;
                        return (
                            <Link
                                key={p.slug}
                                id={`place-${p.slug}`}
                                href={hrefFor(p.slug)}
                                className={`${styles.card} ${p.slug === openSlug ? styles.cardOpen : ""}`}
                                aria-current={p.slug === openSlug ? "page" : undefined}
                                onMouseEnter={() => onHover(p.slug)}
                                onMouseLeave={() => onHover(null)}
                                onFocus={() => onHover(p.slug)}
                                onBlur={() => onHover(null)}
                            >
                                <span className={styles.cardThumb}>
                                    {p.cover ? (
                                        <>
                                            {p.blur && <img src={p.blur} alt="" aria-hidden="true" className={styles.cardThumbBlur} />}
                                            <img src={thumbUrl(p.cover, "thumb")} alt="" loading="lazy" />
                                        </>
                                    ) : (
                                        <span className={styles.cardThumbEmpty}>{onMap ? "📍" : "◇"}</span>
                                    )}
                                </span>
                                <span className={styles.cardText}>
                                    <span className={styles.cardHead}>
                                        <span className={styles.cardName}>{p.name}</span>
                                        {p.rating && <Rating value={p.rating} />}
                                    </span>
                                    {(p.nameLocal || p.area) && (
                                        <span className={styles.cardWhere}>
                                            {p.nameLocal && <span>{p.nameLocal}</span>}
                                            {p.area && <span>{p.area}</span>}
                                        </span>
                                    )}
                                    {p.tags.length > 0 && (
                                        <span className={styles.cardTags}>
                                            {p.tags.map((tag) => (
                                                <TagPill key={tag} size="sm" color={tagColor(tag)}>
                                                    {tagLabel(tag)}
                                                </TagPill>
                                            ))}
                                        </span>
                                    )}
                                    {p.summary && <span className={styles.cardSummary}>{p.summary}</span>}
                                </span>
                            </Link>
                        );
                    })}
                </section>
            ))}
        </div>
    );
}
