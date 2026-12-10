import { baseApi } from '../../../shared/api/baseApi';

const unwrap = (response) => response.data; // server envelope: { success, data }

export const MIN_QUERY_LENGTH = 2; // the server's minimum

export const searchApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    // Returns { query, projects, tasks, people } for one workspace. Not cached for long: results go stale as
    // people work, and typing the same thing again a minute later should look again.
    search: build.query({
      query: ({ workspaceId, q }) => ({ url: `/workspaces/${workspaceId}/search`, params: { q } }),
      transformResponse: unwrap,
      keepUnusedDataFor: 10,
    }),
  }),
});

export const { useSearchQuery } = searchApi;
