/** One item of an RSS feed, read by the names of its elements. */
interface RssItem {
  /** The text of an element that every item holds once. */
  one: (element: string) => string;
  all: (element: string) => string[];
}

export const rssItems: (body: string) => RssItem[] = () => [];
