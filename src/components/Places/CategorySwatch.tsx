import type { CSSProperties } from "react";
import styles from "./Places.module.css";

/** A pin diamond in a category's colour: the key to the map, on the category's filter button and list heading. */
export default function CategorySwatch({ color }: { color?: string }) {
    return <span className={styles.swatch} style={color ? ({ "--pin-color": color } as CSSProperties) : undefined} />;
}
