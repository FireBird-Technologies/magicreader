import type { User } from "./api";

type Limits = User["limits"];

/** What the free plan includes. */
export const freeFeatures = (l: Limits) => [
  `1 illustrated book of up to ${l.free_pages} pages`,
  "Every page painted and narrated",
  "A music theme for the book",
  "EPUB and PDF downloads",
];

/** Everything Magicreader Unlimited adds: one list for the plan cards and the offer popup. */
export const unlimitedFeatures = (l: Limits) => [
  "As many books as you like",
  `Up to ${l.max_pages} pages in each one`,
  "Living pages: scenes that move",
  "Summarize long documents into a story",
  "Design or clone your own narrator",
  "Export the whole book as an MP4 film",
];
