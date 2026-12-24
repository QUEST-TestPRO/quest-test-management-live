# QUEST SQLite storage migration — Stage 1

## Objective

Replace IndexedDB object-store project records with a portable SQLite database per tester. Preserve the v7.3.04 production baseline until the migration is complete and approved.

## Architecture

- SQLite is the application data model and query engine (sql.js compiled to WebAssembly).
- One `.db` file belongs to one tester and contains that tester's projects.
- SQLite runs locally in the browser; no server database or synchronization service is introduced.
- IndexedDB is retained only as a durable binary-file cache for the active SQLite database image. It is not used for project or tool records.
- The old `quest-test-management` IndexedDB project store is read-only migration input. It is not deleted automatically.
- A tester can import an existing SQLite database and export/download a portable `.db` file.

## Schema v1

- `app_metadata`: active project and application metadata.
- `projects`: project identity, lifecycle and timestamps.
- `tool_workspaces`: project-scoped tool namespace payloads, isolated by (project_id, namespace).
- `named_designs`: reusable named tool designs.
- `test_cases`: project test cases with traceable design references.
- `test_results`: execution outcomes and result payloads.
- `attachments`: project-owned binary attachments and metadata.

Existing tool pages currently exchange complete namespace objects through `QUESTToolData`. Schema v1 preserves that interface in `tool_workspaces.data_json` to reduce migration risk. The relational tables for named designs, test cases, results and attachments establish the next normalization path; they are not yet wired to tool screens.

## Compatibility and migration safety

1. The existing `QUESTProjectRepository` API is preserved through an asynchronous compatibility facade.
2. On first SQLite initialization, legacy IndexedDB projects are copied into SQLite only when SQLite contains no projects.
3. The legacy IndexedDB database is retained unchanged. There is no automatic deletion.
4. Project IDs, metadata, active-project selection and all current tool namespace payloads are preserved.
5. The SQLite file is integrity-checked before import.
6. Database schema version is recorded with `PRAGMA user_version`; newer schemas are rejected rather than downgraded.

## Runtime packaging requirement

The application must ship the sql.js runtime locally, including its matching WebAssembly binary, inside the offline ZIP. Do not rely on a public CDN for normal operation. The runtime files are intentionally not substituted with a remote CDN dependency in this stage; packaging and offline browser validation remain release gates.

## Current implementation status

- [x] Create isolated feature branch from `main`.
- [x] Define schema v1.
- [x] Add SQLite repository adapter and existing repository API compatibility facade.
- [x] Add automatic, non-destructive legacy IndexedDB project migration.
- [x] Add SQLite file import/export API and integrity checks.
- [x] Add schema and isolation test suite.
- [ ] Bundle pinned sql.js runtime locally.
- [ ] Integrate SQLite bootstrap into all application pages.
- [ ] Add tester-facing database create/open/download/import controls.
- [ ] Add end-to-end tests for CRUD, switching, reload, import/export and multi-project isolation.
- [ ] Validate old project data migration using a copy of a real v7.3.04 database.
- [ ] Produce offline ZIP and obtain user acceptance before merge/deployment.

## Explicit exclusions

No cloud database, authentication, shared tester database, cross-device synchronization, production deployment, or deletion of the legacy IndexedDB store is part of this migration.
