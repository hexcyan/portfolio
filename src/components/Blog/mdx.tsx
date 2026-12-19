import Link from "next/link";
import type { MDXRemoteProps } from "next-mdx-remote/rsc";
import remarkGfm from "remark-gfm";
import { Children, isValidElement, type ReactNode } from "react";
import styles from "@/app/blog.module.css";
import BlogImage from "./BlogImage";
import BlogYouTube from "./BlogYouTube";
import BlogTweet from "./BlogTweet";
import { Carousel, CarouselImage } from "./BlogCarousel";
import { Compare } from "./BlogCompare";

/** MDX wraps images in <p>, but our blocks render <div>. Swap to <div> when needed. */
function MdxParagraph({ children, ...props }: { children?: ReactNode }) {
    const hasBlock = Children.toArray(children).some(
        (child) => isValidElement(child) && typeof child.type !== "string"
    );
    return hasBlock
        ? <div className={styles.mdxBlock} {...props}>{children}</div>
        : <p {...props}>{children}</p>;
}

/** External links open in a new tab; internal route links use client-side
 *  navigation; in-page anchors (#…) stay as plain anchors. */
function BlogLink({ href = "", children, ...props }: { href?: string; children?: ReactNode }) {
    if (/^https?:\/\//.test(href)) {
        return <a href={href} target="_blank" rel="noopener noreferrer" {...props}>{children}</a>;
    }
    if (href.startsWith("/")) {
        return <Link href={href} {...props}>{children}</Link>;
    }
    return <a href={href} {...props}>{children}</a>;
}

/** What Markdown renders to in blog posts and place reviews. Render inside <BlogArticle> so images open in the viewer. */
export const mdxComponents = {
    img: BlogImage,
    a: BlogLink,
    YouTube: BlogYouTube,
    Tweet: BlogTweet,
    Carousel,
    CarouselImage,
    Compare,
    p: MdxParagraph,
};

export const mdxOptions: MDXRemoteProps["options"] = {
    mdxOptions: {
        remarkPlugins: [remarkGfm],
        rehypePlugins: [],
    },
};
