import { expect, test } from "vitest";
import { aboutPage } from "../../src/pages/about.ts";

test("the page introduces the owner, with the places where they can be found", () => {
  const owner = {
    name: "Jane Doe",
    about: "I’ve kept services running for ten years.",
    linkedin: "https://example.com/in",
    resume: "https://example.com/cv",
  };
  const page = aboutPage(owner);
  expect(page).toMatchObject({
    lead: "I’m Jane Doe, and I build and run this board.",
    me: "I’ve kept services running for ten years.",
  });
  expect(page.links.map(({ name }) => name)).toEqual([
    "LinkedIn",
    "GitHub",
    "Resume",
    "Source",
    "Contact",
  ]);
});

test("what the owner hasn't filled in stays off the page", () => {
  const page = aboutPage({});
  expect(page).toMatchObject({ lead: "", me: "" });
  expect(page.links.map(({ name }) => name)).toEqual(["GitHub", "Source", "Contact"]);
});
