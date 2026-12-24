import {
  mdiLightbulb,
  mdiLamp,
  mdiFloorLamp,
  mdiCeilingLight,
  mdiLedStripVariant,
  mdiOutdoorLamp,
  mdiCctv,
  mdiVideo,
  mdiDoor,
  mdiWindowOpen,
  mdiBlinds,
  mdiGarage,
  mdiThermometer,
  mdiWaterPercent,
  mdiAirConditioner,
  mdiFan,
  mdiMotionSensor,
  mdiAccount,
  mdiPower,
  mdiPowerSocketEu,
  mdiTelevision,
  mdiSpeaker,
  mdiLock,
  mdiHome,
} from '@mdi/js';
import { esc, icon, symbol } from './icons.js';
const choices = {
  bulb: mdiLightbulb,
  lamp: mdiLamp,
  'floor-lamp': mdiFloorLamp,
  ceiling: mdiCeilingLight,
  strip: mdiLedStripVariant,
  outdoor: mdiOutdoorLamp,
  cctv: mdiCctv,
  video: mdiVideo,
  door: mdiDoor,
  window: mdiWindowOpen,
  blinds: mdiBlinds,
  garage: mdiGarage,
  temperature: mdiThermometer,
  humidity: mdiWaterPercent,
  ac: mdiAirConditioner,
  fan: mdiFan,
  motion: mdiMotionSensor,
  person: mdiAccount,
  power: mdiPower,
  outlet: mdiPowerSocketEu,
  tv: mdiTelevision,
  speaker: mdiSpeaker,
  lock: mdiLock,
  home: mdiHome,
};
export const defaults = {
  icon: 'auto',
  size: 40,
  active: '#ffda87',
  inactive: '#162939',
  unavailable: '#5a6573',
  highlight: '#66e4c2',
  tap: 'info',
  double: 'none',
  hold: 'none',
  value: 'auto',
  visible: true,
};
export const cardDefaults = {
  floor: 'default',
  view: '3d',
  height: 500,
  controls: true,
  rotation: true,
  lights: true,
  temperatures: true,
  cameras: true,
};
export const appearance = (p) => ({ ...defaults, ...p.style });
export function glyph(k, id, s) {
  if (k.startsWith('mdi:')) return `<ha-icon icon="${esc(k)}"></ha-icon>`;
  return Object.hasOwn(choices, k)
    ? `<svg class="material" viewBox="0 0 24 24" aria-hidden="true"><path d="${choices[k]}"/></svg>`
    : icon(symbol(id, s));
}
export function inCard(p, c, s) {
  const id = p.entity;
  return (
    p.style?.visible !== false &&
    (c.lights || !id.startsWith('light.')) &&
    (c.cameras || !id.startsWith('camera.')) &&
    (c.temperatures || !(s?.attributes?.device_class === 'temperature' || id.startsWith('climate.')))
  );
}
export function services(id) {
  const domain = id.split('.')[0];
  if (
    ['light', 'switch', 'input_boolean', 'fan', 'automation', 'siren', 'humidifier', 'remote'].includes(
      domain,
    )
  )
    return { toggle: 'Toggle', turn_on: 'Turn on', turn_off: 'Turn off' };
  if (domain === 'cover') return { open_cover: 'Open', close_cover: 'Close', stop_cover: 'Stop' };
  if (domain === 'scene') return { turn_on: 'Activate scene' };
  if (domain === 'script') return { turn_on: 'Run script' };
  if (['button', 'input_button'].includes(domain)) return { press: 'Press' };
  return {};
}
const opts = (items, selected) =>
  Object.entries(items)
    .map(([v, n]) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(n)}</option>`)
    .join('');
const check = (key, name, on) =>
  `<label class="inline"><input type="checkbox" data-pref="${key}" ${on ? 'checked' : ''}>${name}</label>`;
const select = (key, label, values, selected) =>
  `<label>${label}<select data-pref="${key}">${opts(values, selected)}</select></label>`;
export function inspector(app, p) {
  const id = p.entity,
    s = app.states[id],
    a = appearance(p);
  const actions = { info: 'More info', ...services(id), focus: 'Zoom to room', none: 'No action' };
  return `<div class="heading"><button data-a="done" aria-label="Back to room">${icon('back')}</button><h2>${esc(app.name(id))}</h2><div class="spacer"></div><b data-val="${esc(id)}"></b></div>
 <div class="scroll settings"><small>${esc(id)}</small>
 <h4>Icon</h4>
 <div class="swatches">${['auto', ...Object.keys(choices)].map((k) => `<button data-a="glyph:${k}" title="${k}" aria-label="${k}" aria-pressed="${k === a.icon}" class="${k === a.icon ? 'active' : ''}">${k === 'auto' ? 'Auto' : glyph(k, id, s)}</button>`).join('')}</div>
 ${app.demo ? '' : `<label>Custom Material Design icon<input id="mdi" placeholder="mdi:lightbulb-outline" value="${a.icon.startsWith('mdi:') ? esc(a.icon) : ''}"></label>`}
 <label class="scale">Icon size <output>${a.size} px</output><input data-pref="size" type="range" min="20" max="96" step="1" value="${a.size}"></label>
 <h4>Status colors</h4><div class="colors">${['active', 'inactive', 'unavailable'].map((k, i) => `<label><input type="color" data-pref="${k}" value="${esc(a[k])}">${['Active', 'Inactive', 'Unavailable'][i]}</label>`).join('')}</div>
 <details ${a.when ? 'open' : ''}><summary>Custom state color</summary>
 <div class="inline"><label>State<input id="when" maxlength="64" value="${esc(a.when || '')}" placeholder="${esc(s?.state || 'playing')}"></label><label>Color<input type="color" data-pref="highlight" value="${esc(a.highlight)}"></label></div></details>
 <h4>Actions</h4>
 ${select('tap', 'Single tap', actions, a.tap)}${select('double', 'Double tap', actions, a.double)}${select('hold', 'Press and hold', actions, a.hold)}
 <p class="caption">Actions work in View mode and on the dashboard. Dragging in Edit mode only moves the icon.</p>
 <h4>Display</h4>${select('value', 'State label', { auto: 'Automatic', always: 'Always show', never: 'Hide' }, a.value)}
 ${check('visible', 'Show on card', a.visible)}
 <label>Height above floor (m)<input id="height" type="number" step="0.05" min="0" max="10000" value="${p.height}"></label>
 <button data-a="resetStyle">Reset appearance and actions</button></div>
 <div class="base"><button class="danger" data-a="unpin">${icon('trash')} Unassign</button><button class="secondary" data-a="done">${icon('check')} Done</button></div>`;
}
export function cardDialog(data) {
  const c = { ...cardDefaults, ...data.card };
  return `<h2>3D Home Card</h2><p>Choose the default view for your dashboards.</p>
 ${select('floor', 'Starting floor', { default: 'First available floor', all: 'Whole house', ...Object.fromEntries(data.levels.map((l) => [l.id, l.name])) }, c.floor)}
 ${select('view', 'Initial view', { '3d': '3D', plan: 'Plan' }, c.view)}
 <label>Card height (px)<input type="number" min="200" max="1400" required data-pref="height" value="${c.height}"></label>
 ${check('controls', 'Show floor, view and zoom controls', c.controls)}
 ${check('rotation', 'Allow rotation in 3D', c.rotation)}
 <h4>Visible entities</h4>${check('lights', 'Lights', c.lights)}${check('temperatures', 'Temperatures and climate', c.temperatures)}${check('cameras', 'Cameras', c.cameras)}
 <div class="inline"><div class="spacer"></div><button type="button" data-a="dismiss">Cancel</button><button class="primary">Apply</button></div>`;
}
export function paint(node, a, key) {
  const bg = a[key],
    c = bg
      .slice(1)
      .match(/../g)
      .map((h) => parseInt(h, 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const lum = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  node.style.setProperty('--pin-bg', bg);
  node.style.setProperty('--pin-fg', lum > 0.18 ? '#101923' : '#ffffff');
  node.style.setProperty('--size', a.size + 'px');
}
