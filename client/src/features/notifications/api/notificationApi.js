import { baseApi } from '../../../shared/api/baseApi';

const unwrap = (response) => response.data; // server envelope: { success, data }

// Until notifications are pushed over Socket.IO, the unread count is polled this often.
export const UNREAD_POLL_MS = 30_000;

// Cache tag: the whole notification list and count are { type: 'Notifications' }; any change refetches both.
export const notificationApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    // Returns { notifications, total, unreadCount, page, limit }, newest first.
    listNotifications: build.query({
      query: ({ page = 1, limit = 20, unread = false } = {}) => ({
        url: '/notifications',
        params: { page, limit, ...(unread && { unread: true }) },
      }),
      transformResponse: unwrap,
      providesTags: ['Notifications'],
    }),

    getUnreadCount: build.query({
      query: () => '/notifications/unread-count',
      transformResponse: (response) => unwrap(response).count,
      providesTags: ['Notifications'],
    }),

    markNotificationRead: build.mutation({
      query: (id) => ({ url: `/notifications/${id}/read`, method: 'PATCH' }),
      invalidatesTags: ['Notifications'],
    }),

    markAllNotificationsRead: build.mutation({
      query: () => ({ url: '/notifications/read-all', method: 'POST' }),
      invalidatesTags: ['Notifications'],
    }),

    deleteNotification: build.mutation({
      query: (id) => ({ url: `/notifications/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Notifications'],
    }),
  }),
});

export const {
  useListNotificationsQuery,
  useGetUnreadCountQuery,
  useMarkNotificationReadMutation,
  useMarkAllNotificationsReadMutation,
  useDeleteNotificationMutation,
} = notificationApi;
