import type { Catalog } from "../domain/catalog.ts";
import { linksOf, type Link } from "./links.ts";
import { listed, plural, runsOn } from "./sentences.ts";

type Product = Catalog["providers"][number]["products"][number];

/** "Runs on Azure and Cloudflare.", or the catalog's line for products that their provider hosts. */
export function whereItRuns(products: readonly Product[], links: readonly Link[]): string {
  const platforms = links.filter(({ kind }) => kind === "platform");
  if (platforms.length > 0) return runsOn(platforms);
  return products.find(({ hosting }) => hosting !== undefined)?.hosting?.text ?? "";
}

/** The providers that depend on a platform, and the links that lead there. */
export const usersOf = (catalog: Catalog, platform: string) =>
  catalog.providers
    .map((provider) => ({
      ...provider,
      links: linksOf(catalog, provider.products).filter((link) => isOf(link, platform)),
    }))
    .filter(({ links }) => links.length > 0);

/** Whether a link leads to the platform or to one of its parts. */
export const isOf = ({ reference }: Link, platform: string): boolean =>
  reference?.split("/")[0] === platform;

/** One sentence for the providers that run on a platform, and one for each other use. */
export function useLines(users: readonly { name: string; links: readonly Link[] }[]): {
  purposes: (string | null)[];
  text: string;
} {
  const purposes = [
    ...new Set(users.flatMap(({ links }) => links.map(({ purpose }) => purpose))),
  ].toSorted((a, b) => (a === null ? -1 : b === null ? 1 : 0));
  const text = purposes.map((purpose) => {
    const names = users
      .filter(({ links }) => links.some((link) => link.purpose === purpose))
      .map(({ name }) => name);
    return purpose === null
      ? `${listed(names)} ${plural(names.length, ["runs", "run"])} on it.`
      : `${listed(names)} ${plural(names.length, ["uses", "use"])} it for ${purpose}.`;
  });
  return {
    purposes,
    text: text.length === 0 ? "No provider on this board runs on it." : text.join(" "),
  };
}
