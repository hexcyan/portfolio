import { getPostBySlug, getAllPosts } from "@/lib/blog";

export function generateStaticParams() {
    const posts = getAllPosts();
    return posts.map((post) => ({ slug: post.slug }));
}
import Link from "next/link";
import { MDXRemote } from "next-mdx-remote/rsc";
import styles from "../../../blog.module.css";
import { notFound } from "next/navigation";
import BlogArticle from "@/components/Blog/BlogArticle";
import { mdxComponents, mdxOptions } from "@/components/Blog/mdx";
import OpenMaximized from "@/components/Blog/OpenMaximized";
import TagPill from "@/components/TagPill/TagPill";

export default async function Blog({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;

    try {
        const post = getPostBySlug(slug);

        return (
            <BlogArticle>
                <nav className={styles.breadcrumbs}>
                    <div className={styles.breadcrumbPath}>
                        <Link href="/blog">← Blog</Link>
                        <span className={styles.separator}>&gt;</span>
                        <span className={styles.current}>{post.fm.title}</span>
                    </div>
                    {post.fm.tags?.length > 0 && (
                        <div className={styles.breadcrumbTags}>
                            {post.fm.tags.map((tag: string) => (
                                <TagPill key={tag} size="sm">{tag}</TagPill>
                            ))}
                        </div>
                    )}
                </nav>

                {post.fm.wide && <OpenMaximized />}

                {post.fm.splash && (
                    <div className={styles.splash}>
                        <img src={post.fm.splash} alt={post.fm.title} />
                    </div>
                )}

                <article className={styles.prose}>
                    <h1>{post.fm.title}</h1>
                    <MDXRemote
                        source={post.content}
                        options={mdxOptions}
                        components={mdxComponents}
                    />
                </article>
            </BlogArticle>
        );
    } catch {
        notFound();
    }
}
