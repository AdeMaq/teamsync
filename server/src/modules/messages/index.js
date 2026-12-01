// Public API of the messages module (chat: channels, direct conversations and their messages).
import './messages.events.js'; // registers the module's event listeners
export { workspaceChannelsRouter, workspaceDirectRouter, channelsRouter, messagesRouter } from './messages.routes.js';
// For the socket gateway: who should see a "typing…" signal.
export { typingAudience } from './messages.service.js';
