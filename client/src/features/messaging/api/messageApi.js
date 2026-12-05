import { baseApi } from '../../../shared/api/baseApi';
import { replaceMessage, upsertMessage } from '../utils';

const unwrap = (response) => response.data; // server envelope: { success, data }

// Runs `then` with the server's answer; a failure is the caller's to show (through .unwrap()).
const after = (then) => async (arg, { dispatch, queryFulfilled }) => {
  try {
    const { data } = await queryFulfilled;
    then(data, arg, dispatch);
  } catch {
    // handled by the caller
  }
};

// A channel just created or opened goes into the list at once, so it can be selected before the refetch.
const addChannel = (channel, { workspaceId }, dispatch) =>
  dispatch(
    messageApi.util.updateQueryData('listChannels', workspaceId, (draft) => {
      if (!draft.some((c) => c._id === channel._id)) draft.push(channel);
    })
  );

const patchMessages = (dispatch, channelId, change) =>
  dispatch(messageApi.util.updateQueryData('listMessages', channelId, change));

const channelsOf = (workspaceId) => [{ type: 'Channels', id: workspaceId }];

// Cache tags: a workspace's channel list is { type: 'Channels', id: workspaceId }; a channel's messages are
// { type: 'Messages', id: channelId }. Live pushes patch these caches directly (see useChatSync).
export const messageApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    // ---- channels ----
    listChannels: build.query({
      query: (workspaceId) => `/workspaces/${workspaceId}/channels`,
      transformResponse: (response) => unwrap(response).channels,
      providesTags: (_result, _error, workspaceId) => channelsOf(workspaceId),
    }),

    createChannel: build.mutation({
      query: ({ workspaceId, name, description }) => ({
        url: `/workspaces/${workspaceId}/channels`,
        method: 'POST',
        body: { name, description },
      }),
      transformResponse: (response) => unwrap(response).channel,
      onQueryStarted: after(addChannel),
      invalidatesTags: (_result, _error, { workspaceId }) => channelsOf(workspaceId),
    }),

    openDirect: build.mutation({
      query: ({ workspaceId, userId }) => ({ url: `/workspaces/${workspaceId}/direct`, method: 'POST', body: { userId } }),
      transformResponse: (response) => unwrap(response).channel,
      onQueryStarted: after(addChannel),
      invalidatesTags: (_result, _error, { workspaceId }) => channelsOf(workspaceId),
    }),

    updateChannel: build.mutation({
      query: ({ id, name, description }) => ({ url: `/channels/${id}`, method: 'PATCH', body: { name, description } }),
      invalidatesTags: (_result, _error, { workspaceId }) => channelsOf(workspaceId),
    }),

    deleteChannel: build.mutation({
      query: ({ id }) => ({ url: `/channels/${id}`, method: 'DELETE' }),
      invalidatesTags: (_result, _error, { workspaceId }) => channelsOf(workspaceId),
    }),

    // The badge clears at once. A failure is not undone: it would only make the screen ask again in a loop.
    markChannelRead: build.mutation({
      query: ({ id }) => ({ url: `/channels/${id}/read`, method: 'POST' }),
      onQueryStarted: ({ id, workspaceId }, { dispatch }) => {
        dispatch(
          messageApi.util.updateQueryData('listChannels', workspaceId, (draft) => {
            const channel = draft.find((c) => c._id === id);
            if (channel) channel.unreadCount = 0;
          })
        );
      },
    }),

    // ---- messages ----
    // The newest page: { messages (oldest first), hasMore }. Older pages are added to it by loadOlderMessages.
    listMessages: build.query({
      query: (channelId) => `/channels/${channelId}/messages`,
      transformResponse: unwrap,
      providesTags: (_result, _error, channelId) => [{ type: 'Messages', id: channelId }],
    }),

    loadOlderMessages: build.mutation({
      query: ({ channelId, before }) => ({ url: `/channels/${channelId}/messages`, params: { before } }),
      transformResponse: unwrap,
      onQueryStarted: after((older, { channelId }, dispatch) =>
        patchMessages(dispatch, channelId, (draft) => {
          const loaded = new Set(draft.messages.map((m) => m._id));
          draft.messages.unshift(...older.messages.filter((m) => !loaded.has(m._id)));
          draft.hasMore = older.hasMore;
        })
      ),
    }),

    sendMessage: build.mutation({
      query: ({ channelId, content, mentions }) => ({
        url: `/channels/${channelId}/messages`,
        method: 'POST',
        body: { content, mentions },
      }),
      transformResponse: (response) => unwrap(response).message,
      onQueryStarted: after((message, { channelId }, dispatch) =>
        patchMessages(dispatch, channelId, (draft) => upsertMessage(draft.messages, message))
      ),
    }),

    editMessage: build.mutation({
      query: ({ id, content, mentions }) => ({ url: `/messages/${id}`, method: 'PATCH', body: { content, mentions } }),
      transformResponse: (response) => unwrap(response).message,
      onQueryStarted: after((message, { channelId }, dispatch) =>
        patchMessages(dispatch, channelId, (draft) => replaceMessage(draft.messages, message))
      ),
    }),

    deleteMessage: build.mutation({
      query: ({ id }) => ({ url: `/messages/${id}`, method: 'DELETE' }),
      onQueryStarted: after((_data, { id, channelId }, dispatch) =>
        patchMessages(dispatch, channelId, (draft) => {
          const message = draft.messages.find((m) => m._id === id);
          if (message) Object.assign(message, { deleted: true, content: '', mentions: [] });
        })
      ),
    }),
  }),
});

export const {
  useListChannelsQuery,
  useCreateChannelMutation,
  useOpenDirectMutation,
  useUpdateChannelMutation,
  useDeleteChannelMutation,
  useMarkChannelReadMutation,
  useListMessagesQuery,
  useLoadOlderMessagesMutation,
  useSendMessageMutation,
  useEditMessageMutation,
  useDeleteMessageMutation,
} = messageApi;
