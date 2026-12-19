import { getPlacesData } from "@/lib/places";
import { getImageInfo } from "@/lib/gallery-manifest";
import { getWorksGlobalMeta } from "@/lib/works-metadata";
import PlacesShell, { type PlaceCard } from "@/components/Places/PlacesShell";

// The Places tab is this layout: toolbar, list, map, and a panel on the right for the open place.
// /places leaves the panel closed and /places/<slug> fills it, so opening a place never reloads the list or the map.
// (/places/admin sits outside this route group and gets none of it.)
export default async function PlacesLayout({ children }: { children: React.ReactNode }) {
    const [{ places, categories }, worksGlobalMeta] = await Promise.all([getPlacesData(), getWorksGlobalMeta()]);

    // the blur placeholder sits under the thumbnail for good, so a cut-out (transparent image) goes without one
    const blurOf = (path: string) => {
        const info = getImageInfo(path);
        return info && !info.alpha ? info.blur : undefined;
    };

    // the shell needs neither the reviews nor the full photo lists: only the first photo, as the card's thumbnail
    const cards: PlaceCard[] = places.map((p) => ({
        slug: p.slug,
        name: p.name,
        nameLocal: p.nameLocal,
        category: p.category,
        also: p.also,
        order: p.order,
        lat: p.lat,
        lng: p.lng,
        area: p.area,
        tags: p.tags,
        visited: p.visited,
        rating: p.rating,
        summary: p.summary,
        cover: p.photos[0]?.path,
        blur: p.photos[0] ? blurOf(p.photos[0].path) : undefined,
    }));

    return (
        <PlacesShell
            places={cards}
            categories={categories}
            globalTags={worksGlobalMeta?.tags ?? []}
            canEdit={process.env.NODE_ENV === "development"}
        >
            {children}
        </PlacesShell>
    );
}
