import type { Html } from "../looks/html.ts";
import type { Look } from "../looks/look.ts";
import { aboutPage } from "../pages/about.ts";
import { COPY } from "../pages/copy.ts";
import { dataHandling } from "../pages/data-handling.ts";
import type { PageData } from "../pages/data.ts";
import { platformPage, productPage, providerPage, type Detail } from "../pages/detail.ts";
import type { Records } from "../pages/engineering-data.ts";
import { engineeringPage } from "../pages/engineering.ts";
import type { Address, Owner } from "../pages/frame.ts";
import { RANGES } from "../pages/history-chart.ts";
import { liveBoard } from "../pages/live-board.ts";
import { privacyPolicy } from "../pages/privacy.ts";
import { providersPage } from "../pages/providers.ts";
import type { Reader } from "../pages/time.ts";

/** A page before a look draws it. */
export interface Page {
  address: Address;
  status: 200 | 404;
  draw: (look: Look) => Html;
}

/** What stands at an address. */
export function pageAt(
  { pathname, searchParams }: URL,
  data: PageData,
  reader: Reader,
  owner: Owner,
  records: Partial<Records>,
  contact: Html | null = null,
  hasPipeline = false,
): Page {
  const parts = pathname.split("/").slice(1);
  const [first = "", second, ...more] = parts;
  if (pathname === "/") {
    const range = RANGES.find((one) => one === searchParams.get("range")) ?? "24h";
    const { name, lead } = COPY.liveBoard;
    return shown({ path: "/", name, description: lead }, (look) =>
      look.liveBoard(liveBoard(data, reader, range)),
    );
  }
  if (pathname === "/providers") {
    const page = providersPage(data, reader);
    const address = { path: pathname, name: COPY.providers.name, description: page.intro };
    return shown(address, (look) => look.providers(page));
  }
  if (pathname === "/engineering") {
    const { name, heading } = COPY.engineering;
    return shown({ path: pathname, name, description: heading.join(" ") }, (look) =>
      look.engineering(engineeringPage(records, data.catalog, reader, hasPipeline)),
    );
  }
  if (pathname === "/data" || pathname === "/privacy") {
    const page = pathname === "/data" ? dataHandling(data, reader) : privacyPolicy(owner);
    return shown({ path: pathname, name: page.name, description: page.lead }, (look) =>
      look.textPage(page),
    );
  }
  if (pathname === "/about") {
    const { name, heading } = COPY.about;
    return shown({ path: pathname, name, description: heading.join(" ") }, (look) =>
      look.about(aboutPage(owner)),
    );
  }
  if (pathname === "/contact") {
    const { name, heading } = COPY.contact;
    return shown({ path: pathname, name, description: heading.join(" ") }, (look) =>
      look.contact(contact),
    );
  }
  const page =
    more.length > 0
      ? null
      : first === "platforms" && second !== undefined
        ? platformPage(data, reader, second)
        : second === undefined
          ? providerPage(data, reader, first)
          : productPage(data, reader, first, second);
  if (page !== null) return shown(addressOf(pathname, page), (look) => look.detail(page));
  const { name, lead } = COPY.missing;
  return {
    address: { path: "", name, description: lead },
    status: 404,
    draw: (look) => look.missing,
  };
}

const shown = (address: Address, draw: Page["draw"]): Page => ({ address, status: 200, draw });

/** A product's title starts with its provider, because names such as "API" say little alone. */
function addressOf(path: string, { trail, name }: Detail): Address {
  const [section, ...above] = trail;
  const title = [...above.map((page) => page.name), name].join(" / ");
  return {
    path,
    name: title,
    description: COPY.detail.description(title),
    ...(section && { section: section.href }),
  };
}
