import { useEffect } from "react";
import "@fontsource/im-fell-english/latin-400.css";
import "@fontsource/im-fell-english/latin-400-italic.css";
import "./grimoire/style.css";
// @ts-expect-error plain JavaScript module
import { openGrimoire } from "./grimoire/main.js";

// The grimoire's DOM furniture (title, seals, tools, spell list, loader).
const MARKUP = `
<canvas id="stage" aria-label="A floating spellbook with a living miniature world on its pages"></canvas>
<div id="frostlens" class="frostlens"></div>
<header class="masthead">
  <h1>Living Grimoire</h1>
  <div id="chapter" class="chapter" aria-live="polite">
    <h2 id="chapter-title"></h2>
    <p id="chapter-line"></p>
  </div>
</header>
<div class="tools" role="toolbar" aria-label="View">
  <button type="button" id="tour" aria-pressed="false" aria-label="Tour the worlds" title="Tour the worlds (T)">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12c0 2.500-3.6 4.500-8 4.500S4 14.500 4 12s3.600-4.500 8-4.500c3.200 0 6 1 7.300 2.600"/><path d="M20 6.500v4h-4"/></svg>
  </button>
  <button type="button" id="home" aria-label="Restore the view" title="Restore the view (R)">
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/></svg>
  </button>
  <button type="button" id="hide" aria-label="Hide the lettering" title="Hide the lettering (H)">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12s3.5-6 9-6 9 6 9 6-3.500 6-9 6-9-6-9-6Z"/><circle cx="12" cy="12" r="2.500"/></svg>
  </button>
  <button type="button" id="full" aria-label="Full screen" title="Full screen">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>
  </button>
</div>
<div id="spells" class="spells" role="toolbar" aria-label="Ice spells"></div>
<nav class="pages" aria-label="Pages">
  <button type="button" id="prev" class="turn" aria-label="Turn back a page" title="Previous page (left arrow)">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5c-3 3-6 5.500-8 7 2 1.500 5 4 8 7"/></svg>
  </button>
  <div id="seals" class="seals"></div>
  <button type="button" id="next" class="turn" aria-label="Turn to the next page" title="Next page (right arrow)">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5c3 3 6 5.500 8 7-2 1.500-5 4-8 7"/></svg>
  </button>
</nav>
<p id="hint" class="hint">Drag to orbit, scroll to zoom,<br>click the world to wake it.</p>
<div id="tip" class="tip" role="tooltip"></div>
<div id="loader" class="loader" role="status">
  <svg viewBox="0 0 120 120" aria-hidden="true">
    <circle cx="60" cy="60" r="52"/><circle cx="60" cy="60" r="44" stroke-dasharray="2 7 9 5"/>
    <path d="M60 16 98 82H22ZM60 104 22 38h76Z"/><circle cx="60" cy="60" r="10"/>
  </svg>
  <p id="loader-text">Unsealing the grimoire</p>
  <button type="button" id="retry-safe" hidden>Retry in compatibility mode</button>
</div>`;

let started = false;

export default function App() {
  useEffect(() => {
    if (started) return;
    started = true;
    openGrimoire();
  }, []);
  return <div dangerouslySetInnerHTML={{ __html: MARKUP }} />;
}
