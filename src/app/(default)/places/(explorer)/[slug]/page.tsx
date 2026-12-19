import { notFound } from "next/navigation";
import { MDXRemote } from "next-mdx-remote/rsc";
import { getPlaceBySlug, getPlacesData, type PlacePhotoRef } from "@/lib/places";
import { getAlbumMetadata } from "@/lib/gallery-metadata";
import { getImageInfo } from "@/lib/gallery-manifest";
import BlogArticle from "@/components/Blog/BlogArticle";
import { mdxComponents, mdxOptions } from "@/components/Blog/mdx";
import { PlaceInlineImage, PlaceMediaProvider, PlacePhotoGrid, type PlacePhoto } from "@/components/Places/PlaceMedia";
import styles from "@/components/Places/Places.module.css";

// ISR: serve static, pick up changes to the data on the CDN in the background every hour (as the gallery does)
export const revalidate = 3600;

// The places known at build time are prebuilt. One added on the CDN afterwards is built the first time it is
// asked for, so a new place needs no redeploy.
export async function generateStaticParams() {
    return (await getPlacesData()).places.map((p) => ({ slug: p.slug }));
}

// a review is Markdown with the blog's components, except that an image is one of the place's photos
const reviewComponents = { ...mdxComponents, img: PlaceInlineImage };

/** The CDN paths of the images a review places: `![caption](places/<slug>/file.jpg)`. Full addresses are not ours. */
function placedPaths(review: string): string[] {
    const paths = Array.from(review.matchAll(/!\[[^\]]*\]\(\s*([^)\s]+)[^)]*\)/g), (m) => m[1]);
    return Array.from(new Set(paths.filter((p) => !/^(https?:)?\/\//.test(p))));
}

/** "gallery/Japan/DSC01234.jpg" → "Japan" */
function albumOf(path: string): string | null {
    return /^gallery\/([^/]+)\/[^/]+$/.exec(path)?.[1] ?? null;
}

/**
 * Sizes and blur placeholders from the deploy-time manifest. A caption is the one the place gives the photo;
 * a gallery image without one falls back to its caption in its album.
 */
async function placePhotos(refs: PlacePhotoRef[]): Promise<PlacePhoto[]> {
    const paths = refs.map((r) => r.path);
    const albums = Array.from(new Set(paths.map(albumOf).filter((a): a is string => a !== null)));
    const metas = new Map(
        await Promise.all(albums.map(async (album) => [album, await getAlbumMetadata(album)] as const))
    );
    const names = paths.map((path) => path.slice(path.lastIndexOf("/") + 1));

    return paths.map((path, i) => {
        const album = albumOf(path);
        return {
            // the file name, unless two folders both have one called that
            id: names.indexOf(names[i]) === names.lastIndexOf(names[i]) ? names[i] : path,
            path,
            ...getImageInfo(path),
            caption: refs[i].caption || (album && metas.get(album)?.images?.[names[i]]?.caption) || undefined,
        };
    });
}

/**
 * The open place's panel body: the review with the photos it places, links, then any photos it does not
 * place. PlacesShell draws the panel and its header (name, details, tags).
 */
export default async function PlacePage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const place = await getPlaceBySlug(slug);
    if (!place) notFound();

    // every photo of the place: the ones it lists (they carry the captions), then any the review places without listing
    const placed = placedPaths(place.review);
    const refs = [...place.photos, ...placed.filter((path) => !place.photos.some((r) => r.path === path)).map((path) => ({ path }))];
    const photos = await placePhotos(refs);
    const unplaced = place.photos.map((r) => r.path).filter((path) => !placed.includes(path));

    const hasMapsLink = place.links.some((l) => /google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps/.test(l.url));
    // something that is not on the map has nowhere for a maps link to point
    const mapsLink = !hasMapsLink && place.lat != null && place.lng != null;

    return (
        <BlogArticle>
            <PlaceMediaProvider photos={photos} title={place.name}>
                <div className={styles.place}>
                    {place.review && (
                        <article className={styles.review}>
                            <MDXRemote source={place.review} options={mdxOptions} components={reviewComponents} />
                        </article>
                    )}

                    {(mapsLink || place.links.length > 0) && (
                        <div className={styles.placeLinks}>
                            {mapsLink && (
                                <a
                                    href={`https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    Open in Google Maps ↗
                                </a>
                            )}
                            {place.links.map((link) => (
                                <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer">
                                    {link.label} ↗
                                </a>
                            ))}
                        </div>
                    )}

                    <PlacePhotoGrid paths={unplaced} />
                </div>
            </PlaceMediaProvider>
        </BlogArticle>
    );
}
