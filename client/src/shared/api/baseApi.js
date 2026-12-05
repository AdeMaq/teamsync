import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQueryWithReauth } from './baseQuery';

// The single RTK Query API. Each feature adds its endpoints with baseApi.injectEndpoints().
export const baseApi = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,
  tagTypes: ['Workspaces', 'Workspace', 'Invites', 'Projects', 'Project', 'Tasks', 'Comments', 'Dashboard', 'Notifications', 'Channels', 'Messages', 'AdminStats', 'AdminUsers', 'AdminWorkspaces'], // cache tags: mutations invalidate the lists/details they change
  endpoints: () => ({}),
});
