// Register only a small loader on every dashboard. Load Three.js on demand.
const type = 'home-3d-card';
class HomeCard extends HTMLElement {
  static getStubConfig() {
    return {};
  }
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML =
      '<style>:host{display:block;min-width:0}ha-card{overflow:hidden;display:block}p{padding:16px}</style><ha-card><p>Loading 3D Home…</p></ha-card>';
  }
  setConfig(config) {
    const next = {};
    if (config.floor !== undefined) {
      if (typeof config.floor !== 'string') throw Error('Use a floor name or ID.');
      next.floor = config.floor;
    }
    if (config.view !== undefined) {
      if (!['3d', 'plan'].includes(config.view)) throw Error('View must be 3d or plan.');
      next.view = config.view;
    }
    if (config.height !== undefined) {
      if (!Number.isInteger(config.height) || config.height < 200 || config.height > 1400)
        throw Error('Choose a height from 200 to 1400 pixels.');
      next.height = config.height;
    }
    const keys = {
      show_controls: 'controls',
      allow_rotation: 'rotation',
      show_lights: 'lights',
      show_cameras: 'cameras',
      show_temperatures: 'temperatures',
    };
    for (const [key, field] of Object.entries(keys)) {
      if (config[key] === undefined) continue;
      if (typeof config[key] !== 'boolean') throw Error(key + ' must be true or false.');
      next[field] = config[key];
    }
    this.options = next;
    if (this.viewer) this.viewer.cardConfig = next;
  }
  set hass(h) {
    this.h = h;
    if (this.viewer) this.viewer.hass = h;
    if (this.isConnected) this.watch();
  }
  watch() {
    if (!this.h || this.subscription) return;
    this.subscription = this.h.connection
      .subscribeEvents(() => {
        if (!this.isConnected || !this.viewer) return;
        this.viewer.remove();
        this.viewer = null;
        this.connectedCallback();
      }, 'woning3d_studio_saved')
      .catch(() => null);
  }
  disconnectedCallback() {
    this.subscription?.then((stop) => stop?.());
    this.subscription = null;
  }
  getCardSize() {
    return Math.ceil((this.options?.height || 500) / 50);
  }
  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: 'auto' };
  }
  async connectedCallback() {
    this.watch();
    if (this.viewer || this.pending) return;
    this.pending = true;
    try {
      await import('./studio.js?v=0.2.0');
      if (!this.isConnected) return;
      const viewer = (this.viewer = document.createElement('woning3d-studio'));
      viewer.cardConfig = this.options || {};
      if (this.h) viewer.hass = this.h;
      this.shadowRoot.querySelector('ha-card').replaceChildren(viewer);
    } catch {
      this.shadowRoot.querySelector('ha-card').textContent =
        'Could not load 3D Home. Refresh this dashboard.';
    } finally {
      this.pending = false;
    }
  }
}
if (!customElements.get(type)) {
  customElements.define(type, HomeCard);
  (window.customCards ??= []).push({
    type,
    name: '3D Home Card',
    description: 'Display the interactive home configured in 3D Home Studio.',
    preview: false,
  });
}
