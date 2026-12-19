import styles from "./Places.module.css";

/** Five stars, `value` of them lit. */
export default function Rating({ value }: { value: number }) {
    return (
        <span className={styles.rating} role="img" aria-label={`${value} out of 5`}>
            {"★".repeat(value)}
            <span className={styles.ratingRest}>{"★".repeat(5 - value)}</span>
        </span>
    );
}
