const paths = {
  logo: 'M2 8l10-6 10 6-10 6z M2 12l10 6 10-6 M2 16l10 6 10-6',
  menu: 'M3 5h18M3 12h18M3 19h18',
  plus: 'M4 12h16M12 4v16',
  minus: 'M4 12h16',
  close: 'M5 5l14 14M19 5L5 19',
  back: 'M20 12H4m7-7-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  check: 'M4 12l5 5L20 6',
  edit: 'M4 15L16 3l5 5-12 12-6 1z M14 5l5 5',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  folder: 'M2 5h7l3 3h10v12H2z',
  save: 'M3 3h14l4 4v14H3ZM7 3v6h9V3M7 21v-8h10v8',
  upload: 'M4 15v5h16v-5M12 16V3M7 8l5-5 5 5',
  plan: 'M3 3h18v18H3zM10 3v7m0 4v7m0-7h5m4 0h2',
  cube: 'M12 2l9 5v10l-9 5-9-5V7z M12 22V12L3 7m9 5 9-5',
  target: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v6m0 10v6M1 12h6m10 0h6',
  layer: 'M2 9l10-6 10 6-10 6ZM2 14l10 6 10-6',
  pin: 'M4 10a8 8 0 1 1 16 0q0 5-8 12Q4 15 4 10M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  light: 'M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9ZM9 20h6m-4 3h2',
  temperature: 'M14 13V5a3 3 0 0 0-6 0v8a5 5 0 1 0 6 0M11 9v9m6-11h3m-3 4h2',
  camera: 'M2 6h13v13H2ZM15 10l7-4v12l-7-4z',
  door: 'M2 21h20M5 21V3h14v18M5 3l10 2v16M11 13h1',
  cover: 'M3 3h18v4H3ZM5 7v14M19 7v14M5 11h14M5 15h14',
  power: 'M12 2v10M6 5a9 9 0 1 0 12 0',
  move: 'M2 12h20M12 2v20M9 5l3-3 3 3m0 14-3 3-3-3m-4-4-3-3 3-3m14 0 3 3-3 3',
  person: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 1 1 16 0',
  undo: 'M3 11h12a5 5 0 0 1 0 10H9M9 5l-6 6 6 6',
};
export const icon = (k) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + (paths[k] || paths.pin) + '"/></svg>';
export const esc = (s) => String(s ?? '').replace(/[<>"'&]/g, (c) => '&#' + c.charCodeAt(0) + ';');
export function symbol(id, s) {
  const dc = s?.attributes?.device_class;
  if (dc === 'temperature') return 'temperature';
  if (['motion', 'presence', 'occupancy'].includes(dc)) return 'person';
  if (['window', 'door', 'opening'].includes(dc)) return 'door';
  return (
    {
      switch: 'power',
      input_boolean: 'power',
      camera: 'camera',
      cover: 'cover',
      light: 'light',
      climate: 'temperature',
    }[id.split('.')[0]] || 'pin'
  );
}
