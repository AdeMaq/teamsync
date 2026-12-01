import { eventBus } from '../../events/eventBus.js';
import { EVENTS } from '../../events/eventNames.js';
import * as messagesService from './messages.service.js';

// A deleted workspace takes its channels, messages and read markers with it.
eventBus.on(EVENTS.WORKSPACE_DELETED, ({ workspaceId }) => messagesService.handleWorkspaceDeleted(workspaceId));
// A deleted account keeps its messages (shown without a sender); only its read markers go.
eventBus.on(EVENTS.USER_DELETED, ({ userId }) => messagesService.handleUserDeleted(userId));
