// Public API of the projects module.
import './projects.events.js'; // registers the module's event listeners
export { projectsRouter, workspaceProjectsRouter } from './projects.routes.js';
// Reused by tasks, comments... to guard routes that name a project (/projects/:id/...).
export { requireProjectPermission } from './projects.middleware.js';
// For modules that decide things about a project's tasks: load a project, and ask who leads it.
export { findProject, isLead } from './projects.service.js';
// Read-only list for the dashboard.
export { listLiveProjects } from './projects.service.js';
// Read-only lookups for search.
export { searchProjects, projectNamesOf } from './projects.service.js';
// Platform-wide total for the admin module.
export { countAllProjects } from './projects.service.js';
