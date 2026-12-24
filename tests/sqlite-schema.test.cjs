const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const initSqlJs = require("sql.js");

test("QUEST SQLite schema initializes with supported version and tables", async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  try {
    const schema = fs.readFileSync(path.join(__dirname, "../core/storage/sqlite-schema.sql"), "utf8");
    db.exec(schema);
    const version = db.exec("PRAGMA user_version")[0].values[0][0];
    assert.equal(version, 1);
    const tables = db.exec("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")[0].values.flat();
    for (const name of ["app_metadata","projects","tool_workspaces","named_designs","test_cases","test_results","attachments"]) {
      assert.ok(tables.includes(name), "missing table " + name);
    }
  } finally { db.close(); }
});

test("project workspaces are isolated by project and namespace", async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  try {
    db.exec(fs.readFileSync(path.join(__dirname, "../core/storage/sqlite-schema.sql"), "utf8"));
    const insertProject = db.prepare("INSERT INTO projects(id,name,created_at,updated_at) VALUES(?,?,?,?)");
    insertProject.run(["p1","Project One","2026-12-24","2026-12-24"]);
    insertProject.run(["p2","Project Two","2026-12-24","2026-12-24"]);
    insertProject.free();
    const insertWorkspace = db.prepare("INSERT INTO tool_workspaces(project_id,namespace,data_json,updated_at) VALUES(?,?,?,?)");
    insertWorkspace.run(["p1","risk",JSON.stringify({risks:[{id:1}]}),"2026-12-24"]);
    insertWorkspace.run(["p2","risk",JSON.stringify({risks:[{id:2}]}),"2026-12-24"]);
    insertWorkspace.free();
    const rows = db.exec("SELECT project_id, data_json FROM tool_workspaces WHERE namespace='risk' ORDER BY project_id")[0].values;
    assert.deepEqual(rows.map(row => JSON.parse(row[1]).risks[0].id), [1,2]);
  } finally { db.close(); }
});

test("foreign-key cascade removes project workspaces", async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  try {
    db.exec("PRAGMA foreign_keys=ON;");
    db.exec(fs.readFileSync(path.join(__dirname, "../core/storage/sqlite-schema.sql"), "utf8"));
    db.run("INSERT INTO projects(id,name,created_at,updated_at) VALUES('p1','Project One','2026-12-24','2026-12-24')");
    db.run("INSERT INTO tool_workspaces(project_id,namespace,data_json,updated_at) VALUES('p1','risk','{}','2026-12-24')");
    db.run("DELETE FROM projects WHERE id='p1'");
    assert.equal(db.exec("SELECT COUNT(*) FROM tool_workspaces")[0].values[0][0], 0);
  } finally { db.close(); }
});
