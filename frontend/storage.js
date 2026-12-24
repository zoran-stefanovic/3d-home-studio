const api = '/api/woning3d_studio';
async function local(action, record) {
  return new Promise((resolve, reject) => {
    const conn = indexedDB.open('woning3d_studio_demo_en', 1);
    conn.onupgradeneeded = () => conn.result.createObjectStore('studio');
    conn.onerror = () => reject(conn.error);
    conn.onsuccess = () => {
      const db = conn.result,
        txn = db.transaction('studio', action === 'get' ? 'readonly' : 'readwrite');
      const table = txn.objectStore('studio');
      const item = action === 'get' ? table.get('project') : table.put(record, 'project');
      txn.oncomplete = () => {
        db.close();
        resolve(item.result);
      };
      txn.onabort = () => reject(txn.error);
    };
  });
}
export async function readProject(app) {
  if (app.demo) {
    const prior = await local('get').catch(() => null);
    if (prior) return { ...prior, admin: true };
    return { admin: true, project: app.demo.project, blob: await app.demo.model() };
  }
  const res = await app.h.fetchWithAuth(api + '/project');
  if (!res.ok) throw Error('Could not access the project.');
  const { admin, project } = await res.json();
  if (!project.model) return { admin, project };
  const model = await app.h.fetchWithAuth(api + '/model/' + project.model);
  if (!model.ok) throw Error('Model unavailable. Reload the page.');
  return { admin, project, blob: await model.blob() };
}
export async function saveProject(app) {
  const { model, ...layout } = app.data;
  if (app.demo) {
    const project = { ...layout, revision: layout.revision + 1 };
    await local('put', { project, blob: app.blob });
    return project;
  }
  const body = new FormData();
  body.append('layout', JSON.stringify(layout));
  if (app.replace) body.append('model', app.blob, 'model.glb');
  const res = await app.h.fetchWithAuth(api + '/project', { method: 'POST', body });
  if (!res.ok)
    throw Error(
      res.status === 409
        ? 'Someone else saved this project. Reload to see their version.'
        : res.status === 413
          ? 'The file exceeds the server upload limit.'
          : 'Could not save. Check the layout and your connection.',
    );
  return res.json();
}
