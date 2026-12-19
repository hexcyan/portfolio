import { IIcon } from "./consts";
interface BunnyStorageObject {
    ObjectName: string;
    Path: string;
    IsDirectory: boolean;
    StorageZone: string;
    Length: number;
    LastChanged: string;
}

// interface BunnyStorageResponse {
//     files: BunnyStorageObject[];
// }

const { storageZone, apiKey } = getCDNConfig();

export async function getImagesFromFolder(folderPath: string) {
    if (!storageZone || !apiKey) {
        throw new Error("CDN credentials not configured");
    }

    const url = `https://la.storage.bunnycdn.com/${storageZone}/${folderPath}/`;

    try {
        const response = await fetch(url, {
            headers: {
                AccessKey: apiKey,
                Accept: "application/json",
            },
            next: { tags: ["gallery", `gallery-${folderPath}`] },
        });
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = (await response.json()) as BunnyStorageObject[];

        // filter non-image files
        return data
            .filter((item) => !item.IsDirectory)
            .filter((item) =>
                /\.(jpg|jpeg|png|gif|webp)$/i.test(item.ObjectName)
            )
            .map((item) => ({
                id: item.ObjectName,
                path: `${folderPath}/${item.ObjectName}`,
                lastModified: item.LastChanged,
            }));
    } catch (error) {
        console.error("Error fetching images from BunnyCDN:", error);
        throw error;
    }
}

export async function getFolders(folderPath: string): Promise<IIcon[]> {
    if (!storageZone || !apiKey) {
        throw new Error("CDN credentials not configured");
    }

    const url = `https://la.storage.bunnycdn.com/${storageZone}/${folderPath}/`;

    try {
        const response = await fetch(url, {
            headers: {
                AccessKey: apiKey,
                Accept: "application/json",
            },
            next: { tags: ["gallery"] },
        });
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = (await response.json()) as BunnyStorageObject[];

        const newdata = data
            .filter((item) => item.IsDirectory && !item.ObjectName.startsWith("_"))
            .map((item) => ({
                title: item.ObjectName,
                type: "mypics",
                route: `${folderPath}/${item.ObjectName}`,
            }));

        // return folders
        return newdata;
    } catch (error) {
        console.error("Error fetching images from BunnyCDN:", error);
        throw error;
    }
}

export async function listFolder(folderPath: string) {
    if (!storageZone || !apiKey) {
        throw new Error("CDN credentials not configured");
    }

    const url = `https://la.storage.bunnycdn.com/${storageZone}/${folderPath}/`;

    const response = await fetch(url, {
        headers: { AccessKey: apiKey, Accept: "application/json" },
        next: { tags: ["works", `works-${folderPath}`] },
    });
    if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
    }
    const data = (await response.json()) as BunnyStorageObject[];

    const directories = data
        .filter((item) => item.IsDirectory && item.ObjectName !== "_thumbs")
        .map((item) => item.ObjectName);

    const images = data
        .filter(
            (item) =>
                !item.IsDirectory &&
                /\.(jpg|jpeg|png|gif|webp)$/i.test(item.ObjectName)
        )
        .map((item) => ({
            id: item.ObjectName,
            path: `${folderPath}/${item.ObjectName}`,
            lastModified: item.LastChanged,
        }));

    return { directories, images };
}

export function getCDNConfig() {
    return {
        pullZone: process.env.NEXT_PUBLIC_CDN_URL || "",
        storageZone: process.env.CDN_STORAGE_ZONE || "",
        apiKey: process.env.CDN_API_KEY || "",
    };
}

export const THUMB_SIZES = [
    { suffix: "blog_thumb", width: 600, quality: 75 },
    { suffix: "places_thumb", width: 800, quality: 78 },
    { suffix: "thumb", width: 400, quality: 75 },
    { suffix: "micro", width: 30, quality: 50 },
] as const;

export function thumbUrl(imagePath: string, size: "thumb" | "micro" = "thumb") {
    const { pullZone } = getCDNConfig();
    const dir = imagePath.substring(0, imagePath.lastIndexOf("/"));
    const filename = imagePath.substring(imagePath.lastIndexOf("/") + 1);
    const baseName = filename.replace(/\.[^.]+$/, "");
    return `${pullZone}/${dir}/_thumbs/${baseName}.${size}.webp`;
}
