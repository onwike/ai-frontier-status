import type { LookName } from "../../pages/copy.ts";
import { html, type Html } from "../html.ts";

const picture = (shapes: Html): Html =>
  html`<svg class="look-picture" viewBox="0 0 160 92" fill="none" aria-hidden="true">
    ${shapes}
  </svg>`;

/** Each look as a small picture of its Live board, in the colours of its icon. */
export const LOOK_PICTURES: Readonly<Record<string, Html>> = {
  chart: picture(
    html`<path fill="#2b3fb5" d="M0 0h160v92H0z" />
      <path stroke="#fff" stroke-opacity="0.3" d="M0 10.5h160" />
      <path fill="#fff" d="M10 18h58v5H10zM104 18h46v18h-46zM10 46h140v46H10z" />
      <path fill="#ffd992" d="M10 25h46v5H10zM10 32h36v5H10z" />
      <path stroke="#0a7552" stroke-width="3" d="M108 24h23" />
      <path stroke="#985600" stroke-width="3" d="M132 24h14" />
      <path stroke="#d3d9f2" d="M14 57.5h76M14 68.5h76M14 79.5h76" />
      <path
        stroke="#2b3fb5"
        stroke-width="1.5"
        d="M34 53l12-1 12 1 12-2 18 1M34 64l14-1 16 1 12-1M34 75l10-1 18 1 26-1M34 86l16-1 14 1 24-1"
      />
      <path stroke="#985600" stroke-width="1.5" d="M76 63l4 2 8-1" />
      <path
        fill="#2b3fb5"
        d="M90 46h2v46h-2zM15 50h12v4H15zM15 61h12v4H15zM15 72h12v4H15zM15 83h12v4H15z"
      />
      <path
        stroke="#a3addd"
        d="M96 52c20 0 16 4 38 4M96 74c20 0 16-18 38-18M96 85c20 0 16-13 38-13M96 52c20 0 16 20 38 20"
      />
      <path stroke="#985600" stroke-width="1.5" d="M96 63c20 0 16 23 38 23" />
      <g fill="#fff" stroke="#0a7552" stroke-width="1.5">
        <circle cx="138" cy="56" r="3.5" />
        <circle cx="138" cy="71" r="3.5" />
        <circle cx="138" cy="86" r="3.5" stroke="#985600" />
      </g>`,
  ),
  orbit: picture(
    html`<path fill="#07090e" d="M0 0h160v92H0z" />
      <path stroke="#1b2332" d="M0 10.5h160" />
      <path fill="#eef1f6" d="M10 19h48v5H10zM10 27h38v5H10z" />
      <path fill="#f5b74e" d="M10 35h52v5H10z" />
      <path stroke="#8f9aae" stroke-width="1.5" d="M10 46h44M10 50h34" />
      <rect x="10.5" y="59.5" width="56" height="23" rx="4" fill="#0d121b" stroke="#2b3548" />
      <path stroke="#f5b74e" stroke-width="1.5" d="M16 71h44" />
      <circle cx="16" cy="71" r="2.5" fill="#f5b74e" />
      <circle cx="33" cy="71" r="2.5" fill="#0d121b" stroke="#f5b74e" />
      <circle cx="46" cy="71" r="2.5" fill="#0d121b" stroke="#f5b74e" />
      <g stroke="#2b3548">
        <circle cx="114" cy="51" r="34" />
        <circle cx="114" cy="51" r="19" stroke-dasharray="2 2.4" />
      </g>
      <path
        stroke="#5a6780"
        d="M80 51c8-8 14-8 20-13M90 27c2 4 6 6 10 11M90 75c1-6 5-6 10-11M114 85c2-10 8-12 14-21M148 51c-8 8-12 8-20 13"
      />
      <path
        stroke="#f5b74e"
        d="M114 17c-2 8 6 10 14 21M138 27c-2 4-6 6-10 11M138 75c2-14-2-26-10-37"
      />
      <g fill="#07090e" stroke="#5be0b3" stroke-width="1.5">
        <circle cx="80" cy="51" r="3.5" />
        <circle cx="90" cy="27" r="3.5" />
        <circle cx="90" cy="75" r="3.5" />
        <circle cx="114" cy="85" r="3.5" />
        <circle cx="148" cy="51" r="3.5" />
        <circle cx="100" cy="38" r="2.5" />
        <circle cx="100" cy="64" r="2.5" />
        <circle cx="128" cy="64" r="2.5" />
        <g stroke="#f5b74e">
          <circle cx="114" cy="17" r="3.5" />
          <circle cx="138" cy="75" r="3.5" />
          <circle cx="138" cy="27" r="3.5" />
          <circle cx="128" cy="38" r="2.5" />
        </g>
      </g>
      <circle cx="114" cy="51" r="3" fill="#a3b5ff" />`,
  ),
} satisfies Record<LookName, Html>;
