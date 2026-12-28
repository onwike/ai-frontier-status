import { describe, expect, test } from "vitest";
import { letterOf, submissionOf, type Submission } from "../../src/pages/submissions.ts";
import { MESSAGE } from "./messages.ts";
import { READER } from "./sample.ts";

const SUBMISSION: Submission = {
  id: "a",
  receivedAt: "2026-12-17T17:58:00.000Z",
  standIn: "Dave",
  stage: "Delivered",
  message: MESSAGE,
};

test("a submission shows what the visitor wrote, and where it stands", () => {
  expect(submissionOf(SUBMISSION, READER)).toEqual({
    id: "a",
    when: "Dec 17, 12:58 PM",
    subject: "Platform engineering role",
    details: [
      ["From", "Jordan Lee, jordan[@]example[.]com"],
      ["Company", "Example Labs"],
      ["Reason", "A role you’re hiring for"],
      ["Stand-in", "Dave"],
      ["Stage", "Delivered"],
    ],
    text: "Hello,\n\nIs there a good time to talk this week?",
    reply: {
      address: "mailto:jordan@example.com?subject=Re%3A%20Platform%20engineering%20role",
      label: "Reply to Jordan Lee",
    },
    remove: "Delete the message from Jordan Lee",
  });
});

test("one that can't be opened goes by its stand-in", () => {
  expect(submissionOf({ ...SUBMISSION, message: null }, READER)).toEqual({
    id: "a",
    when: "Dec 17, 12:58 PM",
    subject: "No data",
    details: [
      ["Stand-in", "Dave"],
      ["Stage", "Delivered"],
    ],
    text: "",
    reply: null,
    remove: "Delete the message from Dave",
  });
});

test("a field without a word stays out, and only the message has more than one line", () => {
  const { subject, details, text } = letterOf({
    ...MESSAGE,
    subject: "One\r\nBcc: two",
    company: "",
    reason: "A\u2028project",
    message: "One\r\ntwo",
  });
  expect(subject).toBe("One Bcc: two");
  expect(details).toEqual([
    ["From", "Jordan Lee, jordan[@]example[.]com"],
    ["Reason", "A project"],
  ]);
  expect(text).toBe("One\ntwo");
});

test("no link stays whole in the names of the keys either", () => {
  const message = { ...MESSAGE, name: "Jane\nwww.example.com" };
  const { reply, remove } = submissionOf({ ...SUBMISSION, message }, READER);
  expect(reply?.label).toBe("Reply to Jane www[.]example[.]com");
  expect(remove).toBe("Delete the message from Jane www[.]example[.]com");
});

describe("the reply", () => {
  const replyTo = (email: string, subject = "Hello") =>
    submissionOf({ ...SUBMISSION, message: { ...MESSAGE, email, subject } }, READER).reply?.address;

  test("goes to a plain address, and nothing in it or in the subject adds to the link", () => {
    expect(replyTo("o'brien+a&b=c?d#e%f@example.com", "a&bcc=x@example.com\r\nb")).toBe(
      "mailto:o'brien%2Ba%26b%3Dc%3Fd%23e%25f@example.com?subject=Re%3A%20a%26bcc%3Dx%40example.com%20b",
    );
    expect(replyTo("jane@example.com", "a\0\ud800\u202eb")).toBe(
      "mailto:jane@example.com?subject=Re%3A%20a%20b",
    );
  });

  test("goes to an address of 254 characters, which is the longest there is", () => {
    const longest = `${"a".repeat(64)}@${"b.".repeat(89)}example.com`;
    expect(longest).toHaveLength(254);
    expect(replyTo(longest)).toBe(`mailto:${longest}?subject=Re%3A%20Hello`);
  });

  test.each([
    "",
    "jane",
    "@example.com",
    "jane@",
    "jane@example.com, john@example.com",
    "jane@example.com;john@example.com",
    "jane@example.com?bcc=john",
    "Jane <jane@example.com>",
    '"jane"@example.com',
    "jane@example.com\r\nBcc: john@example.com",
    "jane@localhost",
    "jane\u200b@example.com",
    "j\u0430ne@example.com",
  ])("isn't there for %j", (email) => {
    expect(replyTo(email)).toBeUndefined();
  });
});
