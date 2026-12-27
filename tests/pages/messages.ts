import type { Message } from "../../src/pages/submissions.ts";

export const MESSAGE: Message = {
  name: "Jordan Lee",
  email: "jordan@example.com",
  company: "Example Labs",
  subject: "Platform engineering role",
  reason: "A role you’re hiring for",
  message: "Hello,\n\nIs there a good time to talk this week?",
};

/** Texts that a browser or a mail app would act on, if they got there as they are. */
export const PAYLOADS = [
  "<script>window.hit = true</script>",
  "</textarea></title></style><script>window.hit = true</script>",
  '"><img src="x" onerror="window.hit = true">',
  "' onfocus='window.hit = true' autofocus='",
  '" autofocus onfocus="window.hit = true',
  "<svg onload=window.hit=true>",
  '<svg><a xlink:href="javascript:window.hit=true"><text y="20">x</text></a></svg>',
  '<math><mi xlink:href="javascript:window.hit=true">x</mi></math>',
  '<a href="javascript:window.hit=true">x</a>',
  "javascript:window.hit=true",
  '<iframe srcdoc="<script>parent.hit = true</script>"></iframe>',
  '<form action="https://example.com"><button>x</button></form>',
  '<style>@import "https://example.com/a.css";</style>',
  '<meta http-equiv="refresh" content="0;url=https://example.com">',
  "<b onmouseover=window.hit=true",
  '<!--<img src="--><img src=x onerror=window.hit=true>',
  "<scr<script>ipt>window.hit = true</scr</script>ipt>",
  "]]><script>window.hit = true</script>",
  "&lt;script&gt;window.hit = true&lt;/script&gt; &#60;b&#62;",
  "https://example.com www.example.com jane@example.com (555) 555-0100",
  "x\r\nBcc: jane@example.com\r\n\r\nx",
  "\u202egnp.exe\u0000\u0007\u2028x",
  "\ud800",
];
