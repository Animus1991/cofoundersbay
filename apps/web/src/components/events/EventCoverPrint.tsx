/**
 * Three small harbour prints for the space already reserved for an event
 * photo. The same event gets the same cover on Home and Events, even offline.
 * No text or icon competes with the date and format placed over the print.
 */
const prints = [
  // Sails, with a distant headland and its reflection.
  <g key="sails">
    <rect width="320" height="160" fill="var(--sky)" />
    <circle cx="225" cy="52" r="25" fill="var(--sun)" />
    <path d="M0 105q45-34 98-19t104 17q56-18 118-13v70H0Z" fill="var(--land)" />
    <path d="M0 114q90-7 164 0t156-5v51H0Z" fill="var(--sea)" />
    <path d="m135 107 38-73v73Z" fill="var(--paper)" />
    <path d="m178 107 0-52 24 52Z" fill="var(--sun)" />
    <path d="M131 112h78l-13 8h-53Z" fill="var(--ink)" />
    <path d="M83 132h45m19 6h47m19-11h23" stroke="var(--paper)" strokeWidth="2" opacity=".75" />
  </g>,
  // The repeating cut-outs of a port arcade.
  <g key="arcade">
    <rect width="320" height="160" fill="var(--sky)" />
    <circle cx="108" cy="68" r="29" fill="var(--sun)" />
    <path d="M0 108q68-28 134-14t186-9v75H0Z" fill="var(--sea)" />
    <path fill="var(--land)" fillRule="evenodd" d="M145 36h175v104H145ZM157 140h30V94a15 15 0 0 0-30 0Zm47 0h30V84a15 15 0 0 0-30 0Zm48 0h30V74a15 15 0 0 0-30 0Z" />
    <path d="m130 40 190-35v21L130 61Z" fill="var(--ink)" />
    <path d="M0 147h320v13H0Z" fill="var(--paper)" />
    <path d="M33 118h36m12 8h28m-60 10h16" stroke="var(--paper)" strokeWidth="2" />
  </g>,
  // Terraced island and a lighthouse, in silhouette rather than a fake photo.
  <g key="beacon">
    <rect width="320" height="160" fill="var(--sky)" />
    <circle cx="125" cy="63" r="31" fill="var(--sun)" />
    <path d="M0 107q58-25 123-13t197-17v83H0Z" fill="var(--sea)" />
    <path d="M126 160v-18h34v-14h23v-14h25V97h112v63Z" fill="var(--land)" />
    <path d="m224 99 6-49h13l6 49Z" fill="var(--paper)" />
    <path d="M227 49V35h19v14Zm-4-15 14-10 14 10Zm3 42h20l1 8h-22Z" fill="var(--ink)" />
    <path d="M43 123h45m12 10h26m-68 9h18" stroke="var(--paper)" strokeWidth="2" />
  </g>,
] as const;

export function EventCoverPrint({ eventId }: { eventId: string }) {
  let hash = 0;
  for (const letter of eventId) hash = (Math.imul(hash, 31) + letter.charCodeAt(0)) >>> 0;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 320 160"
      preserveAspectRatio="xMidYMid slice"
      className="event-cover-print pointer-events-none absolute inset-0 h-full w-full"
    >
      {prints[hash % prints.length]}
    </svg>
  );
}
