const paths = {
  copy: '<rect x="8.5" y="8.5" width="12" height="12.5" rx="2.4"/><path d="M15 5.2A2.2 2.2 0 0 0 12.8 3H5.5A2.5 2.5 0 0 0 3 5.5v7.3A2.2 2.2 0 0 0 5.2 15"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
  external: '<path d="M5.5 18.5 18 6M6 6h12v12"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  back: '<path d="M20 12H4m6 6-6-6 6-6"/>',
  rss: '<circle cx="5.5" cy="18.5" r="2.3" stroke="none" fill="currentColor"/><path d="M4.8 11a8.2 8.2 0 0 1 8.2 8.2M4.8 4.5a14.7 14.7 0 0 1 14.7 14.7" stroke-width="2.8"/>',
  check: '<path d="m4 12 5 5L20 6" stroke-width="2"/>',
  select: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="m8 12 3 3 5-6"/>',
  filter: '<path d="M3 7h8m5 0h5M3 17h4m5 0h9"/><circle cx="13.5" cy="7" r="2.5"/><circle cx="9.5" cy="17" r="2.5"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  "ai-research": '<ellipse cx="12" cy="12" rx="10.8" ry="4.2" transform="rotate(45 12 12)"/><ellipse cx="12" cy="12" rx="10.8" ry="4.2" transform="rotate(-45 12 12)"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  "coding-tools": '<path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"/>',
  "open-source": '<circle cx="6" cy="5" r="2.5"/><circle cx="18" cy="5" r="2.5"/><circle cx="12" cy="19" r="2.5"/><path d="M6 7.5v1q0 4 6 4t6-4v-1M12 12.5v4"/>',
  engineering: '<path d="m12 3 10 5-10 5L2 8l10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',
  finance: '<path d="M3 20V4m0 16h18M7 15l4-5 3 2 6-7m-5 0h5v5"/>',
};

export function icon(name: keyof typeof paths) {
  return `<svg class="icon icon-${name}" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}

export function topicIcon(id: string) {
  return Object.hasOwn(paths, id) ? icon(id as keyof typeof paths) : icon("rss");
}
