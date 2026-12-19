/** Shared project-scoped data adapter for QUEST tools. */
(function (root) {
  "use strict";
  const repo = () => { if (!root.QUESTProjectRepository) throw new Error("QUEST project repository is unavailable."); return root.QUESTProjectRepository; };
  async function activeProject() { const id = await repo().getActiveProjectId(); if (!id) throw new Error("No project is selected. Return to Project Portfolio and open a project first."); const p = await repo().getProject(id); if (!p) throw new Error("The selected project could not be found. Return to Project Portfolio."); return p; }
  async function load(namespace, fallback) { const p = await activeProject(); return Object.prototype.hasOwnProperty.call(p.data || {}, namespace) ? p.data[namespace] : (typeof fallback === "function" ? fallback() : fallback); }
  async function save(namespace, value) { const p = await activeProject(); return repo().updateProjectData(p.id, namespace, value); }
  async function getContext() { const p = await activeProject(); return { id: p.id, name: p.name, code: p.code || "", updatedAt: p.updatedAt }; }
  root.QUESTToolData = Object.freeze({ activeProject, load, save, getContext });
})(typeof window !== "undefined" ? window : globalThis);
