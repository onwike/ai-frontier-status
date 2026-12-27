import { expect, test } from "vitest";
import { frameOf } from "../../src/pages/frame.ts";
import { at, READER, sample } from "./sample.ts";

const PAGE = { path: "/", name: "Live board", description: "What it shows" };
const DATA = sample({ trouble: { "cohere/command": ["Down", at(13, 5)] } });

test("the frame names the page, the last poll and what a search can find", () => {
  const frame = frameOf(DATA, READER, { owner: {}, version: undefined }, PAGE);
  expect(frame).toMatchObject({
    title: "AI Frontier Status: Live board",
    description: "What it shows",
    zone: "America/New_York",
    poll: { text: "Live · last poll 41 s ago", at: at(13, 30, 39).toISOString() },
    navigation: [
      { href: "/", name: "Live board", current: "page" },
      { href: "/providers", name: "Providers", current: null },
      { href: "/engineering", name: "Engineering", current: null },
      { href: "/about", name: "About", current: null },
      { href: "/contact", name: "Contact", current: null },
    ],
    documents: [{ href: "/data", name: "Data handling" }],
  });
  expect(frame.search).toHaveLength(13);
  expect(frame.search).toContainEqual({
    href: "/cohere",
    code: "CO",
    name: "Cohere",
    hint: "Down",
    state: "Down",
  });
  expect(frame.search.slice(-5)).toEqual([
    { href: "/providers", code: "PR", name: "Providers", hint: "Page", state: null },
    { href: "/engineering", code: "EN", name: "Engineering", hint: "Page", state: null },
    { href: "/data", code: "DH", name: "Data handling", hint: "Page", state: null },
    { href: "/about", code: "AB", name: "About", hint: "Page", state: null },
    { href: "/contact", code: "CT", name: "Contact", hint: "Page", state: null },
  ]);
});

test("a page below another one marks that one in the navigation", () => {
  const page = { ...PAGE, path: "/openai", section: "/providers" };
  const { navigation } = frameOf(DATA, READER, { owner: {}, version: undefined }, page);
  expect(navigation.map(({ current }) => current)).toEqual([null, "true", null, null, null]);
});

test("the poll line stops saying Live once the last poll is too old", () => {
  const poll = (minutes: number) => {
    const now = new Date(READER.now.getTime() + minutes * 60_000);
    return frameOf(DATA, { ...READER, now }, { owner: {}, version: undefined }, PAGE).poll?.text;
  };
  expect([poll(0), poll(14), poll(18)]).toEqual([
    "Live · last poll 41 s ago",
    "Live · last poll 14 min ago",
    "Last poll 18 min ago",
  ]);
  const before = { ...DATA, polledAt: null };
  expect(frameOf(before, READER, { owner: {}, version: undefined }, PAGE).poll).toBeNull();
});

test("what nobody has filled in stays off the page", () => {
  const frame = frameOf(DATA, READER, { owner: {}, version: { tag: "", timestamp: "" } }, PAGE);
  expect(frame).toMatchObject({ builder: "", build: [] });
  expect(frame.links.map(({ name }) => name)).toEqual([
    "Engineering",
    "About",
    "Contact",
    "GitHub",
    "Source",
  ]);
});

test("the owner's name and links and the version show once they are there", () => {
  const owner = {
    name: "Jane Doe",
    linkedin: "https://example.com/in",
    resume: "https://example.com/cv",
  };
  const version = { tag: "1a2b3c4", timestamp: at(9, 14).toISOString() };
  const frame = frameOf(DATA, READER, { owner, version }, PAGE);
  expect(frame.builder).toBe("Jane Doe builds and runs this board.");
  expect(frame.links.map(({ name }) => name)).toEqual([
    "Engineering",
    "About",
    "Contact",
    "LinkedIn",
    "GitHub",
    "Resume",
    "Source",
  ]);
  expect(frame.build).toEqual(["Build 1a2b3c4", "Last deploy Dec 17, 9:14 AM"]);
});
