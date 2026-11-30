export const NEW_PER_SENTENCE = 1;
export const NEW_PER_ITEM = 5;
export const OFFERED_POOL_LIMIT = 20;
export const FLIP_THRESHOLD = 0.8;
export const LADDER_DAYS = [1, 3, 7, 16, 35, 75];
export const KNOWN_GAP_DAYS = 60;
export const FEED_INTERVAL_MINUTES = 15;
// Cost bound: at most ITEMS_PER_SOURCE_PER_DAY model calls per (source, target language) in any
// CAP_WINDOW_HOURS window. Every call is logged in translation_attempts (first tries, retries,
// bad output and thrown errors alike) and the cap counts those rows; a pass holds an advisory lock
// so two passes never run at once (src/feeds/run.ts). A pair stops for the pass at the cap or
// after a thrown error.
export const ITEMS_PER_SOURCE_PER_DAY = 30;
export const CAP_WINDOW_HOURS = 24;
export const ACTIVE_READER_DAYS = 14;
export const MAX_SUMMARY_CHARS = 1500;
export const MAX_FULLTEXT_CHARS = 6000;
export const FAILED_RETRY_HOURS = 24;
export const MODEL_MAX_OUTPUT_TOKENS = 16000;
export const FEED_PAGE_SIZE = 20;
export const FEED_FETCH_TIMEOUT_MS = 30_000;
