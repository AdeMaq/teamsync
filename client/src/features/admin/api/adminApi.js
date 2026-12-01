import { baseApi } from '../../../shared/api/baseApi';

const unwrap = (response) => response.data; // server envelope: { success, data }

// Cache tags: 'AdminStats', 'AdminUsers' (every page of the user list), 'AdminWorkspaces' (every page of the
// workspace list). Each action refreshes the lists and numbers it changes.
export const adminApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getAdminStats: build.query({
      query: () => '/admin/stats',
      transformResponse: unwrap,
      providesTags: ['AdminStats'],
    }),

    // Returns { users, total, page, limit }.
    listAdminUsers: build.query({
      query: (params) => ({ url: '/admin/users', params }),
      transformResponse: unwrap,
      providesTags: ['AdminUsers'],
    }),

    suspendUser: build.mutation({
      query: (id) => ({ url: `/admin/users/${id}/suspend`, method: 'POST' }),
      invalidatesTags: ['AdminUsers', 'AdminStats'],
    }),

    reactivateUser: build.mutation({
      query: (id) => ({ url: `/admin/users/${id}/reactivate`, method: 'POST' }),
      invalidatesTags: ['AdminUsers', 'AdminStats'],
    }),

    // Their owned workspaces pass to another member (or are deleted when empty), so workspaces refresh too.
    deleteUserAsAdmin: build.mutation({
      query: (id) => ({ url: `/admin/users/${id}`, method: 'DELETE' }),
      invalidatesTags: ['AdminUsers', 'AdminStats', 'AdminWorkspaces'],
    }),

    // Returns { workspaces, total, page, limit }.
    listAdminWorkspaces: build.query({
      query: (params) => ({ url: '/admin/workspaces', params }),
      transformResponse: unwrap,
      providesTags: ['AdminWorkspaces'],
    }),

    // The admin may be a member of that workspace too, so its own workspace views refresh as well.
    changeWorkspacePlan: build.mutation({
      query: ({ id, plan }) => ({ url: `/admin/workspaces/${id}/plan`, method: 'PATCH', body: { plan } }),
      transformResponse: (response) => unwrap(response).workspace,
      invalidatesTags: ['AdminWorkspaces', 'AdminStats', 'Workspaces', 'Workspace'],
    }),
  }),
});

export const {
  useGetAdminStatsQuery,
  useListAdminUsersQuery,
  useSuspendUserMutation,
  useReactivateUserMutation,
  useDeleteUserAsAdminMutation,
  useListAdminWorkspacesQuery,
  useChangeWorkspacePlanMutation,
} = adminApi;
