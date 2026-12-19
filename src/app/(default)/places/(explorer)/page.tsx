// /places: no place is open, so the panel on the right has nothing in it.
// The list and the map are the layout (PlacesShell).

// ISR: serve static, pick up changes to the data on the CDN in the background every hour (as the gallery does)
export const revalidate = 3600;

export default function PlacesPage() {
    return null;
}
