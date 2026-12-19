/** QUEST Test Management — central local project repository. */
(function (root) {
  "use strict";
  const DB_NAME = "quest-test-management", DB_VERSION = 1;
  const PROJECTS = "projects", META = "metadata", ACTIVE_PROJECT_KEY = "activeProjectId";
  function requestResult(r) { return new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error || new Error("IndexedDB request failed")); }); }
  function transactionDone(tx) { return new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed")); }); }
  function openDatabase() {
    if (!root.indexedDB) return Promise.reject(new Error("IndexedDB is not available in this browser."));
    return new Promise((resolve, reject) => {
      const r = root.indexedDB.open(DB_NAME, DB_VERSION);
      r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains(PROJECTS)) { const s = db.createObjectStore(PROJECTS, { keyPath: "id" }); s.createIndex("updatedAt", "updatedAt"); s.createIndex("code", "code"); } if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: "key" }); };
      r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error || new Error("Unable to open QUEST local database."));
      r.onblocked = () => reject(new Error("Database upgrade is blocked by another QUEST tab. Close other tabs and retry."));
    });
  }
  function clone(v) { if (typeof structuredClone === "function") return structuredClone(v); return JSON.parse(JSON.stringify(v)); }
  function validate(p) { if (!p || typeof p !== "object" || typeof p.id !== "string" || !p.id.trim() || typeof p.name !== "string" || !p.name.trim() || !p.data || typeof p.data !== "object" || Array.isArray(p.data)) throw new TypeError("Invalid QUEST project record."); return p; }
  function makeId() { return root.crypto?.randomUUID ? root.crypto.randomUUID() : "project-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10); }
  async function withStore(name, mode, fn) { const db = await openDatabase(); try { const tx = db.transaction(name, mode), result = await fn(tx.objectStore(name), tx); await transactionDone(tx); return result; } finally { db.close(); } }
  const api = {
    async getMetadata(key) { if (!key) throw new TypeError("Metadata key is required."); return withStore(META, "readonly", s => requestResult(s.get(key))); },
    async setMetadata(key, value) { if (!key) throw new TypeError("Metadata key is required."); await withStore(META, "readwrite", s => requestResult(s.put({ key, value: clone(value) }))); return value; },
    async listProjects() { return withStore(PROJECTS, "readonly", async s => (await requestResult(s.getAll())).sort((a,b) => String(b.updatedAt||"").localeCompare(String(a.updatedAt||"")))); },
    async getProject(id) { if (!id) throw new TypeError("Project id is required."); return withStore(PROJECTS, "readonly", s => requestResult(s.get(id))); },
    async createProject(input) { const now = new Date().toISOString(), src = clone(input || {}); const p = validate({ ...src, id: src.id || makeId(), schemaVersion: src.schemaVersion || 1, code: src.code || "", status: src.status || "Active", createdAt: src.createdAt || now, updatedAt: now, data: src.data && typeof src.data === "object" ? src.data : { stakeholder: {}, measurement: {}, risk: {} } }); await withStore(PROJECTS, "readwrite", async s => { if (await requestResult(s.get(p.id))) throw new Error("A project with this ID already exists."); await requestResult(s.add(p)); }); return clone(p); },
    async saveProject(project) { const p = validate(clone(project)), now = new Date().toISOString(); let saved; await withStore(PROJECTS, "readwrite", async s => { const old = await requestResult(s.get(p.id)); if (!old) throw new Error("Project not found."); saved = { ...p, schemaVersion: p.schemaVersion || 1, createdAt: old.createdAt || p.createdAt || now, updatedAt: now }; await requestResult(s.put(saved)); }); return clone(saved); },
    /** Atomic namespace update prevents separate tools from overwriting one another's project data. */
    async updateProjectData(id, namespace, value) {
      if (!id || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(namespace)) throw new TypeError("A project ID and valid data namespace are required.");
      const now = new Date().toISOString(); let saved;
      await withStore(PROJECTS, "readwrite", async s => { const p = await requestResult(s.get(id)); if (!p) throw new Error("The active project no longer exists. Return to Project Portfolio and select a project."); p.data = p.data && typeof p.data === "object" ? p.data : {}; p.data[namespace] = clone(value); p.updatedAt = now; saved = p; await requestResult(s.put(p)); });
      return clone(saved);
    },
    async deleteProject(id) { if (!id) throw new TypeError("Project id is required."); await withStore(PROJECTS, "readwrite", s => requestResult(s.delete(id))); if (await this.getActiveProjectId() === id) await this.setActiveProjectId(null); return true; },
    async getActiveProjectId() { return withStore(META, "readonly", async s => { const r = await requestResult(s.get(ACTIVE_PROJECT_KEY)); return r ? r.value : null; }); },
    async setActiveProjectId(id) { if (id && !(await this.getProject(id))) throw new Error("Cannot select an unknown project."); await withStore(META, "readwrite", s => requestResult(s.put({ key: ACTIVE_PROJECT_KEY, value: id || null }))); return id || null; },
    async exportProject(id) { const p = await this.getProject(id); if (!p) throw new Error("Project not found."); return { format: "QUEST-PROJECT", formatVersion: 1, exportedAt: new Date().toISOString(), appVersion: "QUEST - TestPRO v7.3.04", project: clone(p) }; },
    async importProject(pkg) { if (!pkg || pkg.format !== "QUEST-PROJECT" || pkg.formatVersion !== 1) throw new Error("Unsupported QUEST backup format."); const src = validate(clone(pkg.project)), now = new Date().toISOString(), p = { ...src, id: makeId(), createdAt: now, updatedAt: now }; await withStore(PROJECTS, "readwrite", async s => { if (await requestResult(s.get(p.id))) throw new Error("Generated project ID already exists; import was not completed."); await requestResult(s.add(p)); }); return clone(p); }
  };
  root.QUESTProjectRepository = Object.freeze(api);
})(typeof window !== "undefined" ? window : globalThis);
