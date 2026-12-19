import createMDX from "@next/mdx";

/** @type {import('next').NextConfig} */
const nextConfig = {
    // Configure `pageExtensions` to include markdown and MDX files
    pageExtensions: ["js", "jsx", "md", "mdx", "ts", "tsx"],
    // Optionally, add any other Next.js config below
    images: {
        remotePatterns: [
            {
                protocol: "https",
                hostname: "*.b-cdn.net", // This will allow all BunnyCDN subdomains
                pathname: "/**",
            },
            {
                protocol: "https",
                hostname: "pbs.twimg.com", // This will allow all BunnyCDN subdomains
                pathname: "/**",
            },
        ],
    },
    experimental: {
        agentUpgrade: "security",
    },
};

const withMDX = createMDX({
    options: {
        remarkPlugins: ["remark-gfm"],
        rehypePlugins: [],
    },
});

export default withMDX(nextConfig);
