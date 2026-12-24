/**
 * QUEST Test Management — SQLite-backed project repository.
 *
 * Data model: SQLite. IndexedDB is used only as a durable binary-file cache for
 * the active .db image because sql.js runs in memory in the browser.
 * The legacy IndexedDB project store is read-only during migration and is never
 * deleted automatically.
 *
 * Runtime dependency: locally bundled sql.js WebAssembly build exposed as
 * window.initSqlJs. Keep the JS/WASM files inside the offline package.
 */
(function (root) {
  "use strict";

  const FILE_DB = "quest-sqlite-file-cache";
  const FILE_STORE = "database_files";
  const FILE_KEY = "primary";
  const LEGACY_DB = "quest-test-management";
  const LEGACY_PROJECTS = "projects";
  const ACTIVE_KEY = "activeProjectId";
  const SCHEMA_VERSION = 1;
  const APP_VERSION = "QUEST - TestPRO v7.3.04";
  const SCHEMA_URL = "../core/storage/sqlite-schema.sql";
  let SQL = null;
  let db = null;
  let initPromise = null;
  let lastPersistedBytes = null;
  let ready = false;

  const now = () => new Date().toISOString();
  const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const makeId = () => root.crypto?.randomUUID ? root.crypto.randomUUID() :
    "project-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  const parseJSON = (value, fallback) => {
    try { return JSON.parse(value); } catch (_) { return fallback; }
  };
  function assertReady() {
    if (!ready || !db) throw new Error("SQLite is not ready. Wait for the database to initialize and retry.");
  }
  function requestResult(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Browser database request failed."));
    });
  }
  function openFileStore() {
    if (!root.indexedDB) return Promise.reject(new Error("This browser does not support local database persistence."));
    return new Promise((resolve, reject) => {
      const request = root.indexedDB.open(FILE_DB, 1);
      request.onupgradeneeded = () => {
        const storeDb = request.result;
        if (!storeDb.objectStoreNames.contains(FILE_STORE)) storeDb.createObjectStore(FILE_STORE, { keyPath: "id" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Unable to open SQLite file cache."));
      request.onblocked = () => reject(new Error("SQLite file cache is blocked by another QUEST tab. Close other tabs and retry."));
    });
  }
  async function readCachedBytes() {
    const storeDb = await openFileStore();
    try {
      const tx = storeDb.transaction(FILE_STORE, "readonly");
      const row = await requestResult(tx.objectStore(FILE_STORE).get(FILE_KEY));
      return row?.bytes ? new Uint8Array(row.bytes) : null;
    } finally { storeDb.close(); }
  }
  async function writeCachedBytes(bytes) {
    const storeDb = await openFileStore();
    try {
      const tx = storeDb.transaction(FILE_STORE, "readwrite");
      const copy = new Uint8Array(bytes);
      tx.objectStore(FILE_STORE).put({ id: FILE_KEY, bytes: copy, savedAt: now(), schemaVersion: SCHEMA_VERSION });
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = tx.onerror = () => reject(tx.error || new Error("Unable to persist SQLite database bytes."));
      });
    } finally { storeDb.close(); }
  }
  async function persist() {
    assertReady();
    const bytes = db.export();
    await writeCachedBytes(bytes);
    lastPersistedBytes = new Uint8Array(bytes);
    return { byteLength: bytes.byteLength, savedAt: now() };
  }
  function run(sql, params) { db.run(sql, params || []); }
  function one(sql, params) {
    const result = db.exec(sql, params || []);
    if (!result.length || !result[0].values.length) return null;
    return Object.fromEntries(result[0].columns.map((key, index) => [key, result[0].values[0][index]]));
  }
  function all(sql, params) {
    const result = db.exec(sql, params || []);
    if (!result.length) return [];
    return result[0].values.map(row => Object.fromEntries(result[0].columns.map((key, index) => [key, row[index]])));
  }
  async function transaction(work) {
    assertReady();
    const before = lastPersistedBytes ? new Uint8Array(lastPersistedBytes) : new Uint8Array(db.export());
    db.run("BEGIN IMMEDIATE");
    try {
      const result = await work();
      db.run("COMMIT");
      await persist();
      return result;
    } catch (error) {
      try { db.run("ROLLBACK"); } catch (_) {}
      // If COMMIT succeeded but durable persistence failed, restore the last
      // persisted database image so the UI cannot continue on unsaved state.
      if (lastPersistedBytes && before) {
        try { db.close(); db = new SQL.Database(before); } catch (_) {}
      }
      throw error;
    }
  }
  function projectFromRow(row) {
    const workspaces = all("SELECT namespace, data_json FROM tool_workspaces WHERE project_id = ? ORDER BY namespace", [row.id]);
    const data = {};
    workspaces.forEach(item => { data[item.namespace] = parseJSON(item.data_json, null); });
    return {
      id: row.id, name: row.name, code: row.code || "", status: row.status || "Active",
      description: row.description || "", createdAt: row.created_at, updatedAt: row.updated_at,
      schemaVersion: Number(row.schema_version || 1), data
    };
  }
  function insertProject(project) {
    const p = project;
    run("INSERT INTO projects (id,name,code,status,description,created_at,updated_at,schema_version) VALUES (?,?,?,?,?,?,?,?)",
      [p.id,p.name,p.code || "",p.status || "Active",p.description || "",p.createdAt,p.updatedAt,p.schemaVersion || 1]);
    Object.entries(p.data || {}).forEach(([namespace, value]) => {
      if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(namespace)) throw new TypeError("Invalid project data namespace: " + namespace);
      run("INSERT INTO tool_workspaces (project_id,namespace,data_json,updated_at) VALUES (?,?,?,?)",
        [p.id,namespace,JSON.stringify(value),p.updatedAt]);
    });
  }
  function validateProject(project) {
    if (!project || typeof project !== "object" || typeof project.id !== "string" ||
        !project.id.trim() || typeof project.name !== "string" || !project.name.trim() ||
        (project.data != null && (typeof project.data !== "object" || Array.isArray(project.data)))) {
      throw new TypeError("Invalid QUEST project record.");
    }
    return project;
  }
  async function loadLegacyProjects() {
    if (!root.indexedDB) return [];
    return new Promise((resolve, reject) => {
      const request = root.indexedDB.open(LEGACY_DB);
      request.onerror = () => { if (request.error?.name === "AbortError") resolve([]); else reject(request.error || new Error("Unable to read the legacy project database.")); };
      request.onsuccess = async () => {
        const legacy = request.result;
        try {
          if (!legacy.objectStoreNames.contains(LEGACY_PROJECTS)) { legacy.close(); resolve([]); return; }
          const tx = legacy.transaction(LEGACY_PROJECTS, "readonly");
          const projects = await requestResult(tx.objectStore(LEGACY_PROJECTS).getAll());
          legacy.close();
          resolve(projects || []);
        } catch (error) { legacy.close(); reject(error); }
      };
      request.onupgradeneeded = () => { request.transaction.abort(); };
      request.onblocked = () => reject(new Error("Legacy project database is blocked by another QUEST tab."));
    });
  }
  async function migrateLegacyProjects() {
    assertReady();
    const count = Number(one("SELECT COUNT(*) AS n FROM projects")?.n || 0);
    if (count) return { migrated: 0, skipped: true, reason: "SQLite already contains projects." };
    const legacy = await loadLegacyProjects();
    if (!legacy.length) return { migrated: 0, skipped: false, reason: "No legacy projects were found." };
    let migrated = 0;
    await transaction(async () => {
      for (const source of legacy) {
        const p = validateProject(clone(source));
        const timestamp = now();
        const normalized = {
          id: p.id, name: p.name, code: p.code || "", status: p.status || "Active",
          description: p.description || "", createdAt: p.createdAt || timestamp,
          updatedAt: p.updatedAt || timestamp, schemaVersion: p.schemaVersion || 1,
          data: p.data && typeof p.data === "object" && !Array.isArray(p.data) ? p.data : {}
        };
        if (one("SELECT id FROM projects WHERE id = ?", [normalized.id])) continue;
        insertProject(normalized); migrated++;
      }
      const active = await readLegacyActiveProjectId();
      if (active && one("SELECT id FROM projects WHERE id = ?", [active])) {
        run("INSERT OR REPLACE INTO app_metadata(key,value_json,updated_at) VALUES(?,?,?)",
          [ACTIVE_KEY, JSON.stringify(active), now()]);
      }
    });
    return { migrated, skipped: false, legacyRetained: true };
  }
  async function readLegacyActiveProjectId() {
    if (!root.indexedDB) return null;
    return new Promise(resolve => {
      const request = root.indexedDB.open(LEGACY_DB);
      request.onerror = () => resolve(null);
      request.onsuccess = async () => {
        const legacy = request.result;
        try {
          if (!legacy.objectStoreNames.contains("metadata")) { legacy.close(); resolve(null); return; }
          const tx = legacy.transaction("metadata", "readonly");
          const row = await requestResult(tx.objectStore("metadata").get(ACTIVE_KEY));
          legacy.close(); resolve(row?.value || null);
        } catch (_) { legacy.close(); resolve(null); }
      };
      request.onupgradeneeded = () => { request.transaction.abort(); };
    });
  }
  async function initialize() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      if (typeof root.initSqlJs !== "function") {
        throw new Error("The local SQLite engine is missing. Restore the bundled sql.js runtime files and reload QUEST.");
      }
      const script = document.currentScript;
      const scriptUrl = script?.src || new URL("../core/storage/sqlite-repository.js", root.location.href).href;
      const wasmUrl = new URL("vendor/sql-wasm.wasm", scriptUrl).href;
      SQL = await root.initSqlJs({ locateFile: file => file.endsWith(".wasm") ? wasmUrl : file });
      const cached = await readCachedBytes();
      db = cached ? new SQL.Database(cached) : new SQL.Database();
      if (!cached) {
        const schemaResponse = await fetch(new URL("sqlite-schema.sql", scriptUrl));
        if (!schemaResponse.ok) throw new Error("Unable to load the SQLite schema (" + schemaResponse.status + ").");
        db.exec(await schemaResponse.text());
      } else {
        const version = Number(one("PRAGMA user_version")?.user_version || 0);
        if (version > SCHEMA_VERSION) throw new Error("This SQLite database was created by a newer QUEST version.");
        if (!one("SELECT name FROM sqlite_master WHERE type='table' AND name='projects'")) {
          throw new Error("The selected SQLite file is not a valid QUEST database.");
        }
      }
      ready = true;
      if (!cached) await persist();
      // Import existing IndexedDB projects once, but never erase the source store.
      const migration = await migrateLegacyProjects();
      if (migration.migrated) await persist();
      root.QUESTProjectRepository = root.QUESTSQLiteRepository = api;
      return api;
    })().catch(error => { initPromise = null; ready = false; throw error; });
    return initPromise;
  }

  const api = {
    initialize,
    isReady: () => ready,
    async getMetadata(key) {
      assertReady();
      const row = one("SELECT value_json FROM app_metadata WHERE key = ?", [key]);
      return row ? parseJSON(row.value_json, null) : undefined;
    },
    async setMetadata(key, value) {
      assertReady();
      await transaction(async () => run("INSERT OR REPLACE INTO app_metadata(key,value_json,updated_at) VALUES(?,?,?)",
        [key, JSON.stringify(value), now()]));
      return value;
    },
    async listProjects() {
      assertReady();
      return all("SELECT * FROM projects ORDER BY updated_at DESC, name COLLATE NOCASE").map(projectFromRow);
    },
    async getProject(id) {
      assertReady();
      if (!id) throw new TypeError("Project id is required.");
      const row = one("SELECT * FROM projects WHERE id = ?", [id]);
      return row ? projectFromRow(row) : undefined;
    },
    async createProject(input) {
      assertReady();
      const src = clone(input || {}), timestamp = now();
      const project = validateProject({
        ...src, id: src.id || makeId(), schemaVersion: src.schemaVersion || 1,
        code: src.code || "", status: src.status || "Active",
        createdAt: src.createdAt || timestamp, updatedAt: timestamp,
        data: src.data && typeof src.data === "object" && !Array.isArray(src.data) ? src.data : {}
      });
      await transaction(async () => insertProject(project));
      return clone(project);
    },
    async saveProject(project) {
      assertReady();
      const p = validateProject(clone(project)), timestamp = now();
      await transaction(async () => {
        const old = one("SELECT created_at FROM projects WHERE id = ?", [p.id]);
        if (!old) throw new Error("Project not found.");
        run("UPDATE projects SET name=?,code=?,status=?,description=?,updated_at=?,schema_version=? WHERE id=?",
          [p.name,p.code || "",p.status || "Active",p.description || "",timestamp,p.schemaVersion || 1,p.id]);
        const existing = all("SELECT namespace FROM tool_workspaces WHERE project_id=?", [p.id]).map(x => x.namespace);
        const incoming = new Set(Object.keys(p.data || {}));
        existing.filter(namespace => !incoming.has(namespace)).forEach(namespace =>
          run("DELETE FROM tool_workspaces WHERE project_id=? AND namespace=?", [p.id,namespace]));
        Object.entries(p.data || {}).forEach(([namespace,value]) => {
          run("INSERT OR REPLACE INTO tool_workspaces(project_id,namespace,data_json,updated_at) VALUES(?,?,?,?)",
            [p.id,namespace,JSON.stringify(value),timestamp]);
        });
      });
      return api.getProject(p.id);
    },
    async updateProjectData(id, namespace, value) {
      assertReady();
      if (!id || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(namespace)) throw new TypeError("A project ID and valid data namespace are required.");
      await transaction(async () => {
        if (!one("SELECT id FROM projects WHERE id=?", [id])) throw new Error("The active project no longer exists. Return to Project Portfolio and select a project.");
        run("INSERT OR REPLACE INTO tool_workspaces(project_id,namespace,data_json,updated_at) VALUES(?,?,?,?)",
          [id,namespace,JSON.stringify(value),now()]);
        run("UPDATE projects SET updated_at=? WHERE id=?", [now(),id]);
      });
      return api.getProject(id);
    },
    async deleteProject(id) {
      assertReady();
      if (!id) throw new TypeError("Project id is required.");
      await transaction(async () => {
        run("DELETE FROM projects WHERE id=?", [id]);
        const active = await api.getActiveProjectId();
        if (active === id) run("DELETE FROM app_metadata WHERE key=?", [ACTIVE_KEY]);
      });
      return true;
    },
    async getActiveProjectId() {
      assertReady();
      const row = one("SELECT value_json FROM app_metadata WHERE key=?", [ACTIVE_KEY]);
      return row ? parseJSON(row.value_json, null) : null;
    },
    async setActiveProjectId(id) {
      assertReady();
      if (id && !one("SELECT id FROM projects WHERE id=?", [id])) throw new Error("Cannot select an unknown project.");
      await transaction(async () => run("INSERT OR REPLACE INTO app_metadata(key,value_json,updated_at) VALUES(?,?,?)",
        [ACTIVE_KEY,JSON.stringify(id || null),now()]));
      return id || null;
    },
    async exportProject(id) {
      const project = await api.getProject(id);
      if (!project) throw new Error("Project not found.");
      return { format: "QUEST-PROJECT", formatVersion: 1, exportedAt: now(), appVersion: APP_VERSION, project: clone(project) };
    },
    async importProject(pkg) {
      assertReady();
      if (!pkg || pkg.format !== "QUEST-PROJECT" || pkg.formatVersion !== 1) throw new Error("Unsupported QUEST backup format.");
      const source = validateProject(clone(pkg.project)), timestamp = now();
      const project = { ...source, id: makeId(), createdAt: timestamp, updatedAt: timestamp };
      await transaction(async () => insertProject(project));
      return clone(project);
    },
    async migrateLegacyProjects,
    async exportDatabase() { assertReady(); return new Uint8Array(db.export()); },
    async importDatabaseFile(file) {
      assertReady();
      if (!file || typeof file.arrayBuffer !== "function") throw new TypeError("Choose a valid SQLite database file.");
      const bytes = new Uint8Array(await file.arrayBuffer());
      const candidate = new SQL.Database(bytes);
      try {
        const check = candidate.exec("PRAGMA quick_check");
        if (!check.length || check[0].values[0][0] !== "ok") throw new Error("SQLite integrity check failed.");
        const version = Number(candidate.exec("PRAGMA user_version")[0]?.values?.[0]?.[0] || 0);
        if (version > SCHEMA_VERSION) throw new Error("This database belongs to a newer QUEST schema.");
        const hasProjects = candidate.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='projects'");
        if (!hasProjects.length) throw new Error("This is not a supported QUEST SQLite database.");
      } catch (error) { candidate.close(); throw error; }
      await writeCachedBytes(bytes);
      db.close(); db = candidate; lastPersistedBytes = new Uint8Array(bytes);
      return { imported: true, byteLength: bytes.byteLength, projects: (await api.listProjects()).length };
    },
    async downloadDatabase(filename) {
      const bytes = await api.exportDatabase();
      const blob = new Blob([bytes], { type: "application/vnd.sqlite3" });
      const url = URL.createObjectURL(blob), anchor = document.createElement("a");
      anchor.href = url; anchor.download = filename || "QUEST-TestPRO-Projects.db";
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      return { name: anchor.download, byteLength: bytes.byteLength };
    },
    async getDatabaseInfo() {
      assertReady();
      return {
        engine: "SQLite via sql.js/WebAssembly", schemaVersion: SCHEMA_VERSION,
        byteLength: db.export().byteLength, projectCount: Number(one("SELECT COUNT(*) AS n FROM projects")?.n || 0),
        savedAt: lastPersistedBytes ? "persisted" : "not persisted"
      };
    }
  };

  const frozenApi = Object.freeze(api);
  // Preserve the existing repository contract for every current page/tool.
  // Calls are lazy-initialized, so legacy pages can keep their async boot flow.
  const compatibility = Object.freeze(new Proxy({}, {
    get(_target, property) {
      if (property === "then") return undefined;
      if (property === "initialize") return initialize;
      if (typeof property !== "string" || typeof frozenApi[property] !== "function") return undefined;
      return async (...args) => {
        await initialize();
        return frozenApi[property](...args);
      };
    }
  }));
  root.QUESTSQLiteRepository = frozenApi;
  root.QUESTProjectRepository = compatibility;
})(typeof window !== "undefined" ? window : globalThis);
