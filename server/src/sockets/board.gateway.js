import { eventBus } from '../events/eventBus.js';
import { EVENTS } from '../events/eventNames.js';
import logger from '../config/logger.js';
import { getMemberProfiles } from '../modules/workspaces/index.js';

const room = (userId) => `user:${userId}`;

// Live task boards and comment threads. The server decides who receives what: the current members of the
// workspace, through their personal rooms. Only ids are sent; screens reload through the API, which checks
// access again.
//
// Server -> client (the client never sends anything here):
//   'board:tasks'    { workspaceId, projectId, taskId, action: 'created' | 'updated' | 'moved' | 'deleted' }
//   'board:comments' { workspaceId, taskId, action: 'created' | 'updated' | 'deleted' }
// Returns the functions that detach it from the event bus.
export function registerBoardGateway(io) {
  const toMembers = (event) => async (payload) => {
    // The change is already saved: a failed push must not fail the request that made it.
    try {
      const members = Object.keys(await getMemberProfiles(payload.workspaceId));
      if (members.length) io.to(members.map(room)).emit(event, payload);
    } catch (err) {
      logger.warn(`${event} push failed: ${err.message}`);
    }
  };

  return [
    eventBus.on(EVENTS.TASK_CHANGED, toMembers('board:tasks')),
    eventBus.on(EVENTS.COMMENT_CHANGED, toMembers('board:comments')),
  ];
}
