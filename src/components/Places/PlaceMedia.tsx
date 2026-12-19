"use client";

// A place's photos. A photo sits wherever the review places it (`![](places/<slug>/file.jpg)` on a line of
// its own, or two on one line to set them side by side); photos the review does not place are shown under
// it. Every photo is drawn in its own shape with its caption below, and they all open in one viewer.

import { createContext, useContext, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import styles from "./Places.module.css";
import GalleryViewer from "@/components/Gallery/GalleryViewer";
import ImageBlock from "@/components/Works/blocks/ImageBlock";
import { thumbUrl } from "@/lib/cdn";
import type { AlbumMetadata } from "@/lib/gallery-metadata";

export interface PlacePhoto {
    /** Unique within the place: the file name, or the full path when two folders share one */
    id: string;
    /** CDN path, e.g. places/ichiran-shibuya/bowl.jpg */
    path: string;
    /** from the deploy-time manifest; missing for photos added since */
    w?: number;
    h?: number;
    blur?: string;
    /** the image has transparency (a cut-out) */
    alpha?: boolean;
    caption?: string;
}

interface PlaceMediaValue {
    photos: PlacePhoto[];
    open: (path: string) => void;
}

const PlaceMediaContext = createContext<PlaceMediaValue | null>(null);

/** Holds a place's photos for the review and the grid under it, and the one viewer they open in. */
export function PlaceMediaProvider({ photos, title, children }: { photos: PlacePhoto[]; title: string; children: ReactNode }) {
    const [index, setIndex] = useState<number | null>(null);

    const value = useMemo<PlaceMediaValue>(
        () => ({
            photos,
            open: (path) => {
                const i = photos.findIndex((p) => p.path === path);
                if (i >= 0) setIndex(i);
            },
        }),
        [photos]
    );

    // the viewer reads captions from album-shaped metadata
    const metadata = useMemo<AlbumMetadata>(
        () => ({
            description: "",
            tags: [],
            images: Object.fromEntries(photos.map((p) => [p.id, { caption: p.caption ?? "", tags: [] }])),
        }),
        [photos]
    );

    return (
        <PlaceMediaContext.Provider value={value}>
            {children}
            {index !== null && (
                <GalleryViewer images={photos} initialIndex={index} folderName={title} metadata={metadata} onClose={() => setIndex(null)} />
            )}
        </PlaceMediaContext.Provider>
    );
}

// stand-in shape (4:5 portrait) for a photo whose size isn't known yet
const FALLBACK_RATIO = 0.8;

/** One photo, as wide as the space it is given and in its own shape, with its caption under it. */
function Figure({ photo, caption }: { photo: PlacePhoto; caption?: string }) {
    const media = useContext(PlaceMediaContext);

    // a photo added since the last build has no size in the manifest: measure its micro thumb
    const [measured, setMeasured] = useState<number | null>(null);
    useEffect(() => {
        if (photo.w && photo.h) return;
        const probe = new window.Image();
        probe.onload = () => setMeasured(probe.naturalWidth / probe.naturalHeight);
        probe.src = thumbUrl(photo.path, "micro");
    }, [photo]);
    const ratio = photo.w && photo.h ? photo.w / photo.h : measured ?? FALLBACK_RATIO;

    return (
        // On a line shared with other photos, each takes width in proportion to its shape, so they come out the
        // same height. (Times 100: grow factors that add up to less than 1 would leave part of the line empty,
        // so a lone portrait would not fill it.) In the grid under the review this changes nothing.
        <figure className={styles.figure} style={{ flexGrow: ratio * 100 }}>
            <div className={styles.figureImage} style={{ aspectRatio: String(ratio) }}>
                <ImageBlock
                    block={{ type: "image", path: photo.path, filename: photo.id, tags: [] }}
                    onClick={() => media?.open(photo.path)}
                    contained
                    // The blur known up front stays under the photo for good; under a cut-out it would
                    // show through the transparent parts as a glow, so a cut-out loads without one.
                    blurSrc={photo.alpha ? undefined : photo.blur}
                />
            </div>
            {caption && <figcaption className={styles.figureCaption}>{caption}</figcaption>}
        </figure>
    );
}

/**
 * What a Markdown image becomes in a review. `![](places/<slug>/file.jpg)` places one of the place's
 * photos there; its caption is the one the photo has, unless the brackets give another.
 */
export function PlaceInlineImage(props: ComponentProps<"img">) {
    const media = useContext(PlaceMediaContext);
    const src = typeof props.src === "string" ? props.src : "";
    const alt = typeof props.alt === "string" ? props.alt.trim() : "";
    if (!src) return null;

    const photo = media?.photos.find((p) => p.path === src);
    // not one of this place's photos (a full address to an image somewhere else): show it as it is
    if (!photo) return <img src={src} alt={alt} className={styles.figurePlain} />;
    return <Figure photo={photo} caption={alt || photo.caption} />;
}

/** The photos the review does not place: two columns under it, or one photo at full width. */
export function PlacePhotoGrid({ paths }: { paths: string[] }) {
    const media = useContext(PlaceMediaContext);
    const photos = paths.flatMap((path) => media?.photos.find((p) => p.path === path) ?? []);
    if (photos.length === 0) return null;

    return (
        <div className={`${styles.photoGrid} ${photos.length === 1 ? styles.photoGridOne : ""}`}>
            {photos.map((photo) => (
                <Figure key={photo.path} photo={photo} caption={photo.caption} />
            ))}
        </div>
    );
}
