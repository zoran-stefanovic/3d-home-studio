import { appearance, cardDefaults, cardDialog, inspector, glyph, paint, inCard } from './appearance.js';
import { gestures, run } from './gestures.js';
import { exportPlan } from './plan.js';
import styles from './style.css';
import { Stage, loadModel, disposeGroup } from './scene.js';
import { valid, inside, center } from './geometry.js';
import { icon, esc, symbol } from './icons.js';
import { readProject, saveProject } from './storage.js';

const palette = ['#38c8b0', '#78a9ff', '#fdad70', '#b19cf8', '#ef809d', '#77c99f', '#f4c866'];
const uid = () => Math.random().toString(36).slice(2, 12);
const number = (n, lo, hi) => Math.min(hi, Math.max(lo, Number(n) || 0));
const button = (a, i, label = '', title = label, cls = '') =>
  `<button type="button" class="${cls}" data-a="${esc(a)}" title="${esc(title)}" aria-label="${esc(title)}">${i ? icon(i) : ''}${label ? '<span>' + esc(label) + '</span>' : ''}</button>`;
const option = (id, name, sel) =>
  `<option value="${esc(id)}" ${id === sel ? 'selected' : ''}>${esc(name)}</option>`;
const event = (el, name, detail) =>
  el.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
const blank = () => ({ revision: 0, filename: '', levels: [], rooms: [], pins: [] });
class Studio extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.data = blank();
    this.edit = false;
    this.admin = false;
    this.$ = (s) => this.shadowRoot.querySelector(s);
    this.guard = (e) => {
      if (this.dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
  }
  get cardSettings() {
    return { ...cardDefaults, ...this.data.card, ...this.overrides };
  }
  set cardConfig(config) {
    this.embedded = true;
    this.overrides = config;
    if (this.ready) this.openCard();
  }
  openCard() {
    const cfg = this.cardSettings;
    this.$('main').style.setProperty('--card-height', cfg.height + 'px');
    this.$('main').classList.toggle('no-controls', !cfg.controls);
    this.stage.flat = cfg.view === 'plan';
    this.stage.lockRotation = !cfg.rotation;
    const level =
      cfg.floor === 'default'
        ? this.data.levels[0]
        : this.data.levels.find(
            (l) =>
              l.id === cfg.floor ||
              l.name.toLowerCase() === cfg.floor.toLowerCase() ||
              l.name.toLowerCase().replaceAll(' ', '_') === cfg.floor.toLowerCase(),
          );
    this.chooseFloor(cfg.floor === 'all' ? '' : level?.id || this.data.levels[0]?.id);
  }
  set hass(h) {
    this.h = h;
    this.start();
    if (this.ready) this.refresh();
  }
  connectedCallback() {
    clearTimeout(this.stop);
    this.start();
    window.addEventListener('beforeunload', this.guard);
  }
  disconnectedCallback() {
    window.removeEventListener('beforeunload', this.guard);
    this.cancelGesture?.();
    this.stop = setTimeout(() => {
      if (!this.isConnected) {
        this.generation = null;
        this.stage?.dispose();
        this.ready = false;
        this.started = false;
        this.blob = null;
        this.data = blank();
        this.dirty = this.replace = false;
      }
    }, 500);
  }
  get level() {
    return this.data.levels.find((l) => l.id === this.floor);
  }
  get room() {
    return this.data.rooms.find((r) => r.id === this.selected);
  }
  get rooms() {
    return this.data.rooms.filter((r) => !this.level || r.level === this.floor);
  }
  get pin() {
    return this.data.pins.find((p) => p.entity === this.entity);
  }
  get states() {
    return this.demo?.states || this.h?.states || {};
  }
  get areas() {
    return this.demo?.areas || this.h?.areas || {};
  }
  area(id) {
    const e = this.h?.entities?.[id];
    return this.demo?.states[id]?.area || e?.area_id || this.h?.devices?.[e?.device_id]?.area_id;
  }
  name(id) {
    return this.states[id]?.attributes?.friendly_name || id;
  }
  color(r) {
    return palette[this.data.rooms.indexOf(r) % palette.length] || palette[0];
  }
  async start() {
    if (!this.isConnected || this.started || (!this.h && !this.demo)) return;
    this.started = true;
    const generation = (this.generation = {});
    this.shadowRoot.innerHTML = `<style>${styles}</style><main lang="en">
  <header>${this.demo ? '' : button('nav', 'menu', '', 'Home Assistant')}<div class="brand">${icon('logo')}<div>3D Home <strong>Studio</strong><small id="file"></small></div></div><div class="spacer"></div><small id="status"></small><div class="actions"></div></header>
  <section><canvas aria-label="3D home model"></canvas><svg id="shapes" xmlns="http://www.w3.org/2000/svg"></svg><div id="pins"></div>
  <div class="toolbar"></div><div class="zoom"></div><div class="hint"></div><div class="levels"></div>
  <div id="empty" hidden></div></section>
  <aside></aside>
  <input id="upload" type="file" accept=".glb,model/gltf-binary" hidden>
  <dialog><form></form></dialog><div class="toast" role="status" hidden></div><div class="busy" hidden>Working…</div>
  </main>`;
    this.$('main').classList.toggle('embedded', !!this.embedded);
    this.cancelGesture = gestures(this, this.$('#pins'));
    this.$('main').onclick = (e) => {
      const b = e.target.closest('button[data-a]');
      if (b) this.click(b.dataset.a);
      else if (e.detail === 0) {
        const pin = e.target.closest('[data-pin]');
        if (pin) this.selectPin(pin.dataset.pin);
      }
    };
    this.$('#upload').onchange = (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (file) this.importFile(file);
    };
    this.$('form').onsubmit = (e) => {
      e.preventDefault();
      this.submit(new FormData(e.target));
    };
    this.$('aside').oninput = (e) => {
      if (e.target.id === 'query') this.results();
      else if (e.target.dataset.pref) this.adjust(e.target);
    };
    this.$('aside').onchange = (e) => this.change(e.target);
    this.$('.levels').onchange = (e) => this.chooseFloor(e.target.value);
    const scene = this.$('section');
    scene.addEventListener('pointerdown', (e) => this.down(e), true);
    scene.addEventListener('pointermove', (e) => this.move(e));
    scene.addEventListener('pointerup', (e) => this.up(e));
    scene.addEventListener('pointercancel', () => this.abortDrag());
    scene.ondragover = (e) => {
      if (this.edit && this.room && this.transfer) e.preventDefault();
    };
    scene.ondrop = (e) => {
      e.preventDefault();
      if (this.edit && this.room && this.transfer) {
        const pt = this.stage.point(e, this.level.y);
        if (pt) this.assign(this.transfer, pt);
        this.transfer = null;
      }
    };
    const sidebar = this.$('aside');
    sidebar.ondragstart = (e) => {
      const b = e.target.closest('[draggable=true]');
      if (!b) return;
      this.transfer = b.dataset.a.slice(4);
      e.dataTransfer.setData('text/plain', this.transfer);
    };
    sidebar.ondragend = () => {
      this.transfer = null;
    };
    scene.ondragend = () => {
      this.transfer = null;
    };
    this.loading('Loading Studio…');
    try {
      this.stage = new Stage(this.$('canvas'), () => this.project());
      const { admin, project, blob } = await readProject(this);
      if (this.generation !== generation) return;
      this.admin = admin && !this.embedded;
      if (blob) {
        const model = await loadModel(await blob.arrayBuffer());
        if (this.generation !== generation) {
          disposeGroup(model.scene);
          return;
        }
        this.blob = blob;
        this.data = project;
        this.stage.set(model);
      }
      this.ready = true;
      this.edit = this.admin && (!blob || !!this.demo);
      if (!this.edit && blob) return this.openCard();
      this.chooseFloor(this.data.levels[0]?.id);
    } catch (e) {
      if (this.generation === generation) this.error(e);
    } finally {
      if (this.generation === generation) this.loading('');
    }
  }
  error(e) {
    this.$('main').classList.add('empty');
    this.$('#empty').hidden = false;
    this.$('#empty').innerHTML =
      `<h2>Could not load Studio</h2><p>${esc(e.message)}<br>Check that WebGL is enabled and reload the page.</p>`;
  }
  loading(msg) {
    this.$('.busy').textContent = msg;
    this.$('.busy').hidden = !msg;
  }
  toast(text) {
    const t = this.$('.toast');
    t.hidden = false;
    t.textContent = text;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => (t.hidden = true), 3400);
  }
  mark() {
    this.dirty = true;
    this.render();
  }
  async importFile(file) {
    if (!this.admin || !this.edit) return;
    if (
      this.blob &&
      !confirm(
        'Opening a model replaces your rooms and placements. The previous version stays available until you save. Continue?',
      )
    )
      return;
    this.loading('Checking model…');
    try {
      if (file.size > 64 * 1024 * 1024) throw Error('Choose a GLB file up to 64 MiB.');
      const model = await loadModel(await file.arrayBuffer());
      const y = model.bounds.min.y;
      const level = {
        id: uid(),
        name: 'Ground floor',
        y: y < 0.2 && y > -0.8 ? 0 : +y.toFixed(3),
        cut: 1.55,
      };
      this.data = {
        ...blank(),
        revision: this.data.revision,
        filename: file.name.slice(0, 250),
        levels: [level],
        ...model.plan,
      };
      for (const room of this.data.rooms) {
        const same = Object.values(this.areas).filter(
          (a) => a.name.toLowerCase() === room.name.toLowerCase(),
        );
        if (same.length === 1) room.area = same[0].area_id;
      }
      this.blob = file;
      this.replace = true;
      this.stage.set(model);
      this.dirty = true;
      this.chooseFloor(this.data.levels[0].id);
      this.toast(
        model.plan
          ? 'Model and rooms loaded. You can now assign entities.'
          : 'Model loaded. Check the floor elevation and draw your first room.',
      );
    } catch (e) {
      this.toast(e.message || 'Could not read this model.');
    } finally {
      this.loading('');
    }
  }
  async save() {
    if (!this.admin || !this.dirty || this.saving || this.draft) return;
    this.saving = true;
    this.loading('Saving project…');
    try {
      this.data = await saveProject(this);
      this.dirty = false;
      this.replace = false;
      this.render();
      this.toast(this.demo ? 'Saved in this browser.' : 'Saved in Home Assistant.');
    } catch (e) {
      this.toast(e.message);
    } finally {
      this.saving = false;
      this.loading('');
    }
  }
  chooseFloor(id) {
    this.cancelGesture?.();
    this.redraw = null;
    this.floor = id || '';
    this.selected = null;
    this.entity = null;
    this.draft = null;
    if (this.blob) {
      this.stage.slice(this.level);
      this.stage.fit();
    }
    this.render();
  }
  levelOptions() {
    return this.data.levels.map((l) => option(l.id, l.name, this.floor)).join('');
  }
  render() {
    const s = this.stage,
      has = !!this.blob,
      room = this.room,
      edit = this.edit,
      drawing = !!this.draft;
    this.$('main').classList.toggle('empty', !has);
    this.$('main').classList.toggle('overview', !room);
    this.$('main').classList.toggle('preview', !edit && has);
    this.$('main').classList.toggle('no-controls', !edit && !this.cardSettings.controls);
    this.$('main').classList.toggle('changed', !!this.dirty);
    this.$('#file').textContent = (this.demo ? 'Demo · ' : '') + (this.data.filename || 'New project');
    this.$('#status').textContent = this.dirty
      ? 'Unsaved changes'
      : has
        ? this.demo
          ? 'Local'
          : 'Connected'
        : '';
    this.$('.actions').innerHTML = !this.admin
      ? ''
      : (edit && !drawing ? button('model', 'folder', 'Model', 'Open or download a model') : '') +
        (has && edit && !drawing ? button('card', 'plan', 'Card', 'Card settings') : '') +
        (has && !drawing
          ? button(
              'mode',
              edit ? 'eye' : 'edit',
              edit ? 'View' : 'Edit',
              edit ? 'View card' : 'Edit project',
            )
          : '') +
        (has && edit ? button('save', 'save', 'Save', 'Save project', 'primary') : '');
    if (this.$('[data-a=save]')) this.$('[data-a=save]').disabled = !this.dirty || drawing;
    const empty = this.$('#empty');
    empty.hidden = has;
    if (!has) {
      empty.innerHTML = `<div class="welcome">${icon('cube')}<h2>${edit ? 'Start with your home' : 'No model yet'}</h2><p>${edit ? 'Open a GLB file that includes your home and its textures. Then draw rooms and place your devices.' : 'Ask an administrator to add a model.'}</p>${edit ? button('upload', 'upload', 'Open model', 'Open model', 'primary') + '<small>glTF 2.0 · GLB · up to 64 MiB</small>' : ''}</div>`;
      this.$('aside').innerHTML = '';
      return;
    }
    this.$('section').classList.toggle('drawing', drawing);
    this.$('.toolbar').innerHTML =
      button('orbit', 'cube', '3D', 'Rotate model', !s.flat ? 'active' : '') +
      button('plan', 'plan', 'Plan', 'Top view', s.flat ? 'active' : '');
    this.$('.zoom').innerHTML =
      button('plus', 'plus', '', 'Zoom in') +
      button('minus', 'minus', '', 'Zoom out') +
      button('fit', 'target', '', 'Fit model to view');
    this.$('.levels').innerHTML = drawing
      ? ''
      : icon('layer') +
        '<select aria-label="Floor">' +
        option('', 'Whole house', this.floor) +
        this.levelOptions() +
        '</select>' +
        (edit
          ? (this.level ? button('level', 'edit', '', 'Edit floor') : '') +
            button('newlevel', 'plus', '', 'Add floor')
          : '');
    this.$('.hint').textContent = drawing
      ? 'Tap each corner · tap the first point to finish'
      : edit && room
        ? 'Drag a device within the room'
        : s.flat
          ? 'Drag to pan · pinch to zoom'
          : 'Drag to rotate · scroll to zoom';
    if (!edit) this.$('aside').innerHTML = '';
    else if (drawing) this.drawSidebar();
    else if (room) this.roomSidebar();
    else this.overview();
    this.markers();
    this.refresh();
    this.project();
  }
  overview() {
    const edit = this.edit;
    const shown = this.rooms.filter((r) => edit || this.data.pins.some((p) => p.room === r.id));
    const rows = shown
      .map((r) => {
        const n = this.data.pins.filter((p) => p.room === r.id).length;
        return `<button class="roomRow" data-a="room:${r.id}"><i style="--c:${this.color(r)}">${icon('plan')}</i><span>${esc(r.name)}<small>${n === 1 ? '1 entity' : n + ' entities'}</small></span>${icon('right')}</button>`;
      })
      .join('');
    this.$('aside').innerHTML =
      `<div class="heading"><h2>Rooms</h2><b>${shown.length}</b><div class="spacer"></div>${edit && this.level ? button('draw', 'plus', 'Draw', 'Draw room', 'secondary') : ''}</div>
  <div class="scroll">${rows || (!edit && '<p>No entities on this floor yet.</p>') || '<div class="help">' + icon('plan') + '<h3>No rooms yet</h3><p>Select a floor and draw the room outline in plan view.</p></div>'}
  ${edit && !this.level ? '<p>Select a floor to draw rooms.</p>' : ''}</div>
  ${edit && this.level ? '<div class="base">' + button('level', 'layer', 'Floor ' + this.level.y + ' m · cut ' + this.level.cut + ' m', 'Floor settings') + '</div>' : ''}`;
  }
  drawSidebar() {
    this.$('aside').innerHTML =
      `<div class="heading"><h2>${this.redraw ? 'Redraw room' : 'Draw room'}</h2><div class="spacer"></div>${button('cancel', 'close', '', 'Cancel')}</div>
  <div class="scroll guide"><i>${icon('plan')}</i><h3>${this.draft.length} ${this.draft.length === 1 ? 'corner' : 'corners'}</h3>
  <p>Tap each corner along the inside walls in order. You can draw L-shaped rooms too. Zoom in for precision.</p>
  <p>Add at least three corners, then tap the first point or choose Finish.</p>
  </div><div class="base">${button('undo', 'undo', 'Undo')}${button('finish', 'check', 'Finish', 'Finish outline', 'primary')}</div>`;
    this.$('[data-a=finish]').disabled = this.draft.length < 3;
    this.$('[data-a=undo]').disabled = !this.draft.length;
  }
  roomSidebar() {
    const r = this.room,
      edit = this.edit,
      active = this.pin;
    if (active && edit) {
      this.$('aside').innerHTML = inspector(this, active);
      return;
    }
    const rows = this.data.pins
      .filter((p) => p.room === r.id)
      .map(
        (p) =>
          `<button class="entityRow ${p === active ? 'chosen' : ''}" data-a="pin:${esc(p.entity)}">${glyph(appearance(p).icon, p.entity, this.states[p.entity])}<span>${esc(this.name(p.entity))}<small>${esc(p.entity)}</small></span><b data-val="${esc(p.entity)}"></b></button>`,
      )
      .join('');
    this.$('aside').innerHTML =
      `<div class="heading">${button('back', 'back', '', 'All rooms')}<h2>${esc(r.name)}</h2><div class="spacer"></div>${edit ? button('roomedit', 'edit', '', 'Edit room') : ''}</div>
  <div class="scroll roomBody">
  <h4>In this room</h4>${rows || '<p>No entities placed yet.</p>'}
  ${
    edit
      ? `<h4>Add entity</h4><input type="search" placeholder="Search by name or entity ID" aria-label="Search for an entity" id="query">
   ${r.area ? '<label class="inline"><input type="checkbox" id="areaOnly" checked>Only show entities in ' + esc(this.areas[r.area]?.name || r.area) + '</label>' : ''}
   <p class="caption">Tap + or drag an entity from this list. Then drag its icon within the room.</p>
   <div id="results"></div>`
      : ''
  }</div>
  <div class="base">${button('focus', 'target', 'Zoom in')}${edit ? button('redraw', 'plan', 'Redraw') : ''}</div>`;
    if (edit) this.results();
  }
  results() {
    if (!this.room || !this.$('#query')) return;
    const q = this.$('#query').value.toLowerCase(),
      only = this.$('#areaOnly')?.checked;
    const used = new Set(this.data.pins.map((p) => p.entity));
    const ids = Object.keys(this.states).filter(
      (id) =>
        !used.has(id) &&
        !this.h?.entities?.[id]?.hidden &&
        (!only || this.area(id) === this.room.area) &&
        (this.name(id) + ' ' + id).toLowerCase().includes(q),
    );
    ids.sort(
      (a, b) =>
        Number(this.area(b) === this.room.area) - Number(this.area(a) === this.room.area) ||
        this.name(a).localeCompare(this.name(b), 'en'),
    );
    this.$('#results').innerHTML =
      ids
        .slice(0, 40)
        .map(
          (id) =>
            `<button draggable="true" class="entityRow add" data-a="add:${esc(id)}">${icon(symbol(id, this.states[id]))}<span>${esc(this.name(id))}<small>${esc(id)}</small></span>${icon('plus')}</button>`,
        )
        .join('') +
      (ids.length > 40
        ? '<p>Narrow your search to see more results.</p>'
        : !ids.length
          ? '<p>No other entities found.</p>'
          : '');
  }

  markers() {
    const allowed = new Set(this.rooms.map((r) => r.id)),
      card = this.cardSettings;
    this.pinMap = new Map(this.data.pins.map((p) => [p.entity, p]));
    this.$('#pins').innerHTML = this.draft
      ? ''
      : this.data.pins
          .filter(
            (p) =>
              allowed.has(p.room) &&
              (this.edit || inCard(p, card, this.states[p.entity])) &&
              (!this.edit || !this.room || p.room === this.selected),
          )
          .map((p) => {
            const id = p.entity;
            return `<button class="pin ${p === this.pin ? 'picked' : ''}" data-pin="${esc(id)}" aria-label="${esc(this.name(id))}">${glyph(appearance(p).icon, id, this.states[id])}<b data-val="${esc(id)}"></b></button>`;
          })
          .join('');
  }
  refresh() {
    for (const node of this.shadowRoot.querySelectorAll('[data-val]')) {
      const id = node.dataset.val,
        s = this.states[id],
        value = s?.state,
        unit = s?.attributes?.unit_of_measurement || '',
        pin = node.closest('.pin');
      const unknown = !s || ['unknown', 'unavailable'].includes(value) || this.h?.connected === false;
      const door = ['door', 'window', 'opening'].includes(s?.attributes?.device_class);
      const text = unknown
        ? '–'
        : door && ['on', 'off'].includes(value)
          ? value === 'on'
            ? 'Open'
            : 'Closed'
          : { on: 'On', off: 'Off', open: 'Open', closed: 'Closed', idle: 'Idle' }[value] ||
            String(value).slice(0, 22) + unit;
      const active =
        !unknown &&
        [
          'on',
          'open',
          'opening',
          'home',
          'playing',
          'recording',
          'streaming',
          'unlocked',
          'heat',
          'cool',
          'heat_cool',
          'dry',
          'fan_only',
          'heating',
          'cooling',
          'active',
          'cleaning',
          'detected',
        ].includes(value);
      if (pin) {
        const a = appearance(this.pinMap.get(id));
        const match = a.when && a.when.trim() === value;
        const key = unknown ? 'unavailable' : match ? 'highlight' : active ? 'active' : 'inactive';
        if (pin.dataset.state !== key) {
          paint(pin, a, key);
          pin.dataset.state = key;
        }
        pin.classList.toggle('on', active);
        pin.classList.toggle('unknown', unknown);
        pin.title = this.name(id) + ' · ' + text;
        node.hidden =
          a.value === 'never' ||
          (a.value === 'auto' &&
            !unknown &&
            !['sensor', 'climate', 'number', 'input_number'].includes(id.split('.')[0]));
      }
      if (node.textContent !== text) node.textContent = text;
    }
  }
  project() {
    if (!this.blob || !this.stage.w) return;
    const s = this.stage,
      levels = this.data.levels;
    const paths = [];
    for (const r of this.rooms) {
      if (!this.edit || !this.level || this.redraw === r.id) continue;
      const active = this.selected === r.id,
        c = this.color(r);
      const coords = r.poly.map((p) => s.project(p, this.level.y).join(',')).join(' ');
      paths.push(
        `<polygon points="${coords}" fill="${c}" fill-opacity="${active ? 0.21 : 0.045}" stroke="${c}" stroke-opacity="${active ? 1 : 0.6}" stroke-width="${active ? 2.3 : 1.35}" />`,
      );
    }
    if (this.draft?.length) {
      const ps = this.draft.map((p) => s.project(p, this.level.y));
      paths.push(
        `<polyline points="${ps.map((p) => p.join(',')).join(' ')}" fill="#52e8c4" fill-opacity=".19" stroke="#44ebc6" stroke-width="2.4"/>`,
      );
      ps.forEach(([x, y], i) =>
        paths.push(
          `<circle cx="${x}" cy="${y}" r="${i ? 4 : 7}" fill="${i ? 'white' : '#5bf5ce'}" stroke="#123e3a" stroke-width="2"/>`,
        ),
      );
    }
    this.$('#shapes').innerHTML = paths.join('');
    for (const b of this.shadowRoot.querySelectorAll('[data-pin]')) {
      const p = this.pinMap.get(b.dataset.pin);
      if (!p) continue;
      const room = this.data.rooms.find((r) => r.id === p.room),
        l = levels.find((l) => l.id === room.level);
      const [x, y] = s.project(p.pos, l.y + p.height);
      b.hidden = x < 0 || y < 0 || x > s.w || y > s.h;
      b.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
    }
  }
  adjust(el) {
    if (!this.edit || !this.pin) return;
    const key = el.dataset.pref;
    const value = el.type === 'checkbox' ? el.checked : key === 'size' ? +el.value : el.value;
    this.pin.style = { ...this.pin.style, [key]: value };
    if (key === 'size') this.$('output').textContent = value + ' px';
    this.updatePin();
  }
  updatePin() {
    this.dirty = true;
    this.$('[data-a=save]').disabled = false;
    this.$('#status').textContent = 'Unsaved changes';
    this.$('main').classList.add('changed');
    this.markers();
    this.refresh();
    this.project();
  }
  change(el) {
    if (el.id === 'areaOnly') return this.results();
    if (!this.pin || !this.edit) return;
    if (el.id === 'when') {
      this.pin.style = { ...this.pin.style, when: el.value.trim() };
    } else if (el.id === 'mdi') {
      const code = el.value.trim().toLowerCase();
      if (code && !/^mdi:[a-z0-9-]{1,80}$/.test(code)) {
        this.toast('Use an icon name such as mdi:desk-lamp.');
        el.value = '';
        return;
      }
      this.pin.style = { ...this.pin.style, icon: code || 'auto' };
      this.$('.swatches .active')?.classList.remove('active');
    } else if (el.id === 'height') {
      this.pin.height = number(el.value, 0, 10000);
      el.value = this.pin.height;
    } else return;
    this.updatePin();
  }
  assign(id, pos) {
    if (
      !this.edit ||
      this.draft ||
      !this.room ||
      !this.states[id] ||
      this.data.pins.some((p) => p.entity === id)
    )
      return;
    const poly = this.room.poly;
    if (pos && !inside(pos, poly)) return this.toast('Drop the icon inside the selected room.');
    if (!pos) {
      pos = center(poly);
      const rest = this.data.pins.filter((p) => p.room === this.selected);
      let best = 0;
      // Spread new icons across the room when the center is occupied.
      if (rest.length) {
        const axes = [0, 1].map((i) => [
          Math.min(...poly.map((a) => a[i])),
          Math.max(...poly.map((a) => a[i])),
        ]);
        for (let i = 1; i < 12; i++)
          for (let j = 1; j < 12; j++) {
            const pt = axes.map(([a, b], k) => a + ((b - a) * [i, j][k]) / 12);
            if (!inside(pt, poly)) continue;
            const dist = Math.min(...rest.map((p) => Math.hypot(p.pos[0] - pt[0], p.pos[1] - pt[1])));
            if (dist > best) {
              best = dist;
              pos = pt;
            }
          }
      }
    }
    this.entity = id;
    this.data.pins.push({ entity: id, room: this.selected, pos, height: 0 });
    this.mark();
    this.toast('Entity added. Drag its icon into position.');
  }
  selectPin(id) {
    const p = this.data.pins.find((p) => p.entity === id);
    if (!p) return;
    if (!this.edit) return run(this, id, appearance(p).tap);
    this.selectRoom(p.room, id);
  }
  selectRoom(room, id = null) {
    this.selected = room;
    this.entity = id;
    if (!this.room) return;
    if (this.floor !== this.room.level) {
      this.floor = this.room.level;
      this.stage.slice(this.level);
      this.stage.fit();
    }
    this.render();
  }
  down(e) {
    if (e.button !== 0 || !this.blob) return;
    const marker = e.target.closest('[data-pin]');
    if (marker) {
      if (!this.edit) return;
      e.stopPropagation();
      const pin = this.data.pins.find((p) => p.entity === marker.dataset.pin);
      const room = this.data.rooms.find((r) => r.id === pin.room),
        level = this.data.levels.find((l) => l.id === room.level);
      const y = level.y + pin.height;
      this.drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        pin,
        room,
        yPlane: y,
        origin: pin.pos,
        from: this.stage.point(e, y),
        marker,
      };
      marker.setPointerCapture(e.pointerId);
    } else if (e.target === this.stage.canvas) {
      this.startPoint = { x: e.clientX, y: e.clientY, id: e.pointerId };
    }
  }
  move(e) {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
    d.moved = true;
    const raw = this.stage.point(e, d.yPlane);
    if (!raw || !d.from) return;
    const pos = raw.map((v, i) => +(v + d.origin[i] - d.from[i]).toFixed(4));
    d.outside = !inside(pos, d.room.poly);
    d.marker.classList.toggle('bad', d.outside);
    if (!d.outside) d.pin.pos = pos;
    this.project();
  }
  abortDrag() {
    if (this.drag) {
      this.drag.pin.pos = this.drag.origin;
      this.drag.marker.classList.remove('bad');
      this.drag = null;
      this.project();
    }
    this.startPoint = null;
  }
  up(e) {
    const d = this.drag;
    if (d && d.id === e.pointerId) {
      this.drag = null;
      if (d.outside) {
        d.pin.pos = d.origin;
        this.toast('Outside the room. The icon returned to its previous position.');
      } else if (d.moved) this.dirty = true;
      this.selectPin(d.pin.entity);
      return;
    }
    const start = this.startPoint;
    this.startPoint = null;
    if (
      !start ||
      start.id !== e.pointerId ||
      e.target !== this.stage.canvas ||
      Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5 ||
      !this.level
    )
      return;
    const p = this.stage.point(e, this.level.y);
    if (!p) return;
    if (this.draft) {
      if (this.draft.length >= 3) {
        const [x, y] = this.stage.project(this.draft[0], this.level.y),
          b = e.target.getBoundingClientRect();
        if (Math.hypot(e.clientX - b.left - x, e.clientY - b.top - y) < 13) return this.finish();
      }
      if (this.draft.length >= 100) return this.toast('A room can have up to 100 corners.');
      this.draft.push(p);
      this.drawSidebar();
      this.project();
    } else if (this.edit) {
      const r = this.rooms.find((r) => inside(p, r.poly));
      if (r) this.selectRoom(r.id);
    }
  }
  finish() {
    if (!valid(this.draft)) return this.toast('Draw a closed outline without crossing any lines.');
    if (this.redraw) {
      const room = this.room;
      if (this.data.pins.some((p) => p.room === room.id && !inside(p.pos, this.draft)))
        return this.toast('Keep all placed entities inside the new outline.');
      room.poly = this.draft;
      this.draft = this.redraw = null;
      this.mark();
    } else this.form('newroom');
  }
  form(type) {
    this.formType = type;
    const isRoom = type.endsWith('room'),
      isNew = type.startsWith('new');
    const current = isNew ? null : isRoom ? this.room : this.level;
    const title = (isNew ? 'Add ' : 'Edit ') + (isRoom ? 'room' : 'floor');
    const areas = Object.values(this.areas).sort((a, b) => a.name.localeCompare(b.name, 'en'));
    const opts = areas.map((a) => option(a.area_id, a.name, current?.area)).join('');
    const input = (key, label, value) =>
      `<label>${label}<input required type="number" step="any" name="${key}" value="${value}" min="${key === 'cut' ? 0.1 : -10000}" max="10000"></label>`;
    this.$('form').innerHTML =
      `<h2>${title}</h2><label>Name<input required maxlength="100" name="title" value="${esc(current?.name || '')}" placeholder="${isRoom ? 'e.g. Living room' : 'e.g. First floor'}" autofocus></label>` +
      (isRoom
        ? `<label>Home Assistant area<select name="area"><option value="">All entities</option>${opts}</select></label><p>This filters the entity list. It leaves your Home Assistant areas unchanged.</p>`
        : input(
            'y',
            'Floor elevation from model origin (m)',
            current?.y ?? +((this.level?.y || 0) + 2.8).toFixed(2),
          ) +
          input('cut', 'Cut height above floor (m)', current?.cut ?? 1.55) +
          '<p>Lower the cut height to see under the roof. Select Whole house to see the full model.</p>') +
      `<div class="inline">${current ? button('delete', 'trash', '', 'Delete', 'danger') : ''}<div class="spacer"></div>${button('dismiss', null, 'Cancel')}<button class="primary">${isNew ? 'Add' : 'Update'}</button></div>`;
    this.$('dialog').showModal();
  }
  submit(fd) {
    if (this.formType === 'card') {
      this.data.card = Object.fromEntries(
        Array.from(this.$('form').querySelectorAll('[data-pref]'), (el) => [
          el.dataset.pref,
          el.type === 'checkbox' ? el.checked : el.type === 'number' ? +el.value : el.value,
        ]),
      );
      this.$('dialog').close();
      this.mark();
      return;
    }
    if (this.formType === 'model') return;
    const title = String(fd.get('title')).trim();
    if (!title) return;
    const type = this.formType;
    if (type.endsWith('room')) {
      let r = this.room;
      if (type === 'newroom') {
        r = { id: uid(), poly: this.draft, level: this.floor };
        this.data.rooms.push(r);
        this.draft = null;
        this.selected = r.id;
      }
      Object.assign(r, { name: title, area: String(fd.get('area')) });
    } else {
      let l = this.level;
      if (type === 'newlevel') {
        l = { id: uid() };
        this.data.levels.push(l);
      }
      Object.assign(l, { name: title, y: Number(fd.get('y')), cut: Number(fd.get('cut')) });
      this.chooseFloor(l.id);
    }
    this.$('dialog').close();
    this.mark();
  }
  remove() {
    const l = this.formType === 'level',
      obj = l ? this.level : this.room;
    if (l && this.data.levels.length === 1) return this.toast('Keep at least one floor.');
    if (!confirm('Remove ' + obj.name + ' and all its placements from the model?')) return;
    if (l) this.data.levels = this.data.levels.filter((v) => v !== obj);
    this.data.rooms = this.data.rooms.filter((r) => (l ? r.level !== obj.id : r !== obj));
    this.data.pins = this.data.pins.filter((p) => this.data.rooms.some((r) => r.id === p.room));
    this.$('dialog').close();
    this.dirty = true;
    this.chooseFloor(l ? this.data.levels[0].id : this.floor);
  }
  click(action) {
    const [a, id] = action.split(':');
    if (a === 'nav') return event(this, 'hass-toggle-menu', {});
    if (a === 'model' && this.edit) {
      if (!this.blob) return this.$('#upload').click();
      this.formType = 'model';
      this.$('form').innerHTML =
        '<div class="inline"><h2>Home model</h2><div class="spacer"></div>' +
        button('dismiss', 'close', '', 'Close') +
        '</div><p>Download the model with floors and room outlines. The GLB excludes entity placements and Home Assistant links.</p>' +
        button('export', 'folder', 'Download model with rooms', 'Download GLB', 'primary') +
        '<p>Open another model to start over. Saving will replace your current layout.</p>' +
        button('upload', 'upload', 'Open another model');
      return this.$('dialog').showModal();
    }
    if (a === 'export' && this.edit) {
      this.$('dialog').close();
      exportPlan(this.blob, this.data)
        .then((blob) => {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'Home-with-rooms.glb';
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        })
        .catch((e) => this.toast(e.message));
      return;
    }
    if (a === 'upload' && this.admin && this.edit) {
      this.$('dialog').close();
      return this.$('#upload').click();
    }
    if (!this.blob) return;
    if (a === 'save') return this.save();
    if (a === 'mode' && this.admin) {
      this.cancelGesture();
      this.edit = !this.edit;
      this.entity = null;
      this.selected = null;
      if (!this.edit) return this.openCard();
      this.stage.lockRotation = false;
      this.stage.fit();
      this.render();
      return;
    }
    if (a === 'card' && this.edit) {
      this.formType = 'card';
      this.$('form').innerHTML = cardDialog(this.data);
      return this.$('dialog').showModal();
    }
    if (a === 'glyph' && this.edit && this.pin) {
      this.pin.style = { ...this.pin.style, icon: id };
      this.mark();
      return;
    }
    if (a === 'resetStyle' && this.edit && this.pin) {
      delete this.pin.style;
      this.mark();
      return;
    }
    if (a === 'plan' || a === 'orbit') {
      this.stage.flat = a === 'plan';
      this.stage.fit();
      this.render();
      return;
    }
    if (a === 'fit' || a === 'focus') return this.stage.fit(a === 'focus' ? this.room.poly : null);
    if (a === 'plus' || a === 'minus') return this.stage.zoom(a === 'plus' ? 1.3 : 1 / 1.3);
    if (a === 'room') return this.selectRoom(id);
    if (a === 'pin') return this.selectPin(id);
    if (a === 'back') {
      this.selected = this.entity = null;
      this.render();
      return;
    }
    if (!this.edit) return;
    if (a === 'draw' || a === 'redraw') {
      this.draft = [];
      this.redraw = a === 'redraw' ? this.selected : null;
      this.entity = null;
      const wasFlat = this.stage.flat;
      this.stage.flat = true;
      if (this.redraw || !wasFlat) this.stage.fit(this.redraw ? this.room.poly : null);
      this.render();
      return;
    }
    if (a === 'undo') {
      this.draft.pop();
      this.drawSidebar();
      this.project();
      return;
    }
    if (a === 'cancel') {
      this.redraw = this.draft = null;
      this.render();
      return;
    }
    if (a === 'finish') return this.finish();
    if (a === 'dismiss') return this.$('dialog').close();
    if (a === 'delete') return this.remove();
    if (a === 'roomedit' || a === 'level' || a === 'newlevel')
      return this.form(a === 'roomedit' ? 'room' : a);
    if (a === 'add') return this.assign(id);
    if (a === 'unpin') {
      this.data.pins = this.data.pins.filter((p) => p.entity !== this.entity);
      this.dirty = true;
    }
    if (a === 'done' || a === 'unpin') {
      this.entity = null;
      this.render();
    }
  }
}
if (!customElements.get('woning3d-studio')) customElements.define('woning3d-studio', Studio);
