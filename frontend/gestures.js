import { services, appearance } from './appearance.js';
export function gestures(app, root) {
  let press, pending;
  const cancelPress = () => {
    clearTimeout(press?.timer);
    press = null;
  };
  function reset() {
    cancelPress();
    clearTimeout(pending?.timer);
    pending = null;
  }
  const target = (e) => e.target.closest('[data-pin]');
  root.addEventListener('contextmenu', (e) => {
    if (target(e)) e.preventDefault();
  });
  root.addEventListener('pointerdown', (e) => {
    if (app.edit || e.button !== 0 || !target(e) || !e.isPrimary) return;
    cancelPress();
    const el = target(e),
      id = el.dataset.pin,
      p = app.pinMap.get(id);
    if (!p) return;
    const a = appearance(p),
      twice = pending?.id === id;
    if (twice) {
      clearTimeout(pending.timer);
      pending = null;
    }
    el.setPointerCapture(e.pointerId);
    press = { pointer: e.pointerId, x: e.clientX, y: e.clientY, id, a, twice };
    if (a.hold !== 'none')
      press.timer = setTimeout(() => {
        press = null;
        run(app, id, a.hold);
      }, 550);
  });
  root.addEventListener('pointermove', (e) => {
    if (press?.pointer === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10)
      cancelPress();
  });
  root.addEventListener('pointercancel', cancelPress);
  root.addEventListener('pointerup', (e) => {
    if (press?.pointer !== e.pointerId) return;
    const { id, a, twice } = press;
    cancelPress();
    if (twice) return run(app, id, a.double);
    if (a.double === 'none') return run(app, id, a.tap);
    if (pending) {
      clearTimeout(pending.timer);
      run(app, pending.id, pending.action);
    }
    pending = {
      id,
      action: a.tap,
      timer: setTimeout(() => {
        pending = null;
        run(app, id, a.tap);
      }, 320),
    };
  });
  return reset;
}
export async function run(app, id, action) {
  if (!app.isConnected || app.edit || action === 'none') return;
  const p = app.pinMap.get(id),
    s = app.states[id];
  if (!p) return;
  if (action === 'focus') {
    const r = app.data.rooms.find((r) => r.id === p.room);
    if (app.floor !== r.level) app.chooseFloor(r.level);
    app.stage.fit(r.poly);
    return;
  }
  if (!s) return app.toast('This entity is unavailable.');
  if (action === 'info') {
    if (app.demo) return app.toast(app.name(id) + ' · demo state ' + s.state);
    app.dispatchEvent(
      new CustomEvent('hass-more-info', { detail: { entityId: id }, bubbles: true, composed: true }),
    );
    return;
  }
  if (!Object.hasOwn(services(id), action)) return;
  if (['unknown', 'unavailable'].includes(s.state) || app.h?.connected === false)
    return app.toast('This entity is unavailable.');
  if (app.demo) {
    s.state =
      {
        toggle: s.state === 'on' ? 'off' : 'on',
        turn_on: 'on',
        turn_off: 'off',
        open_cover: 'open',
        close_cover: 'closed',
      }[action] || s.state;
    app.refresh();
    app.toast(app.name(id) + ' · ' + services(id)[action]);
    return;
  }
  try {
    await app.h.callService(id.split('.')[0], action, { entity_id: id });
  } catch (err) {
    app.toast(err.message || 'Home Assistant could not perform this action.');
  }
}
