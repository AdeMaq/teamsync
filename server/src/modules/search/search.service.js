import { projectNamesOf, searchProjects } from '../projects/index.js';
import { searchTasks } from '../tasks/index.js';
import { getMemberProfiles } from '../workspaces/index.js';

// At most this many of each kind: the box shows a short list, not a results page.
export const RESULTS_PER_KIND = 6;

// Names that start with the text come before names that merely contain it.
const byRelevance = (needle) => (a, b) => {
  const starts = (name) => (name.toLowerCase().startsWith(needle) ? 0 : 1);
  return starts(a.name) - starts(b.name) || a.name.localeCompare(b.name);
};

// Projects, tasks and people of one workspace whose name or title contains `q` (any case). The route has
// already checked that the caller belongs to the workspace; this only gathers matches from the modules that
// own the data. You never find yourself in "people" (the point is to message someone else).
export const searchWorkspace = async (workspaceId, userId, q) => {
  const needle = q.toLowerCase();
  const [projects, tasks, members] = await Promise.all([
    searchProjects(workspaceId, q, RESULTS_PER_KIND),
    searchTasks(workspaceId, q, RESULTS_PER_KIND),
    getMemberProfiles(workspaceId),
  ]);

  const owners = await projectNamesOf(workspaceId, tasks.map((t) => t.projectId));

  return {
    query: q,
    projects,
    tasks: tasks
      .filter((t) => owners[t.projectId]) // a task whose project was just deleted
      .map((t) => ({ ...t, project: { _id: t.projectId, ...owners[t.projectId] } })),
    people: Object.values(members)
      .filter((p) => p._id !== String(userId) && p.name.toLowerCase().includes(needle))
      .sort(byRelevance(needle))
      .slice(0, RESULTS_PER_KIND),
  };
};
