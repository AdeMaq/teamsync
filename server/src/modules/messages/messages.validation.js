import Joi from 'joi';
import { objectIdField } from '../../core/validation/fields.js';

const idParam = Joi.object({ id: objectIdField.required() });
const workspaceParam = Joi.object({ workspaceId: objectIdField.required() });

// "#design-review": lowercase letters, numbers, "-" and "_", 2 to 40 characters, starting with a letter or number.
const name = Joi.string()
  .trim()
  .lowercase()
  .pattern(/^[a-z0-9][a-z0-9_-]{1,39}$/)
  .label('Channel name')
  .messages({ 'string.pattern.base': 'Use 2-40 lowercase letters, numbers, "-" or "_"' });
const description = Joi.string().trim().allow('').max(250).label('Description');
const content = Joi.string().trim().min(1).max(4000).required().label('Message');
export const MAX_MENTIONS = 20;
const mentions = Joi.array().items(objectIdField).unique().max(MAX_MENTIONS).label('Mentions');

export const idParams = { params: idParam };
export const workspaceParams = { params: workspaceParam };

export const createChannelSchema = {
  params: workspaceParam,
  body: Joi.object({ name: name.required(), description: description.default('') }),
};

export const updateChannelSchema = { params: idParam, body: Joi.object({ name, description }).min(1) };

export const openDirectSchema = { params: workspaceParam, body: Joi.object({ userId: objectIdField.required().label('Person') }) };

export const listMessagesSchema = {
  params: idParam,
  query: Joi.object({
    before: objectIdField.label('Before'), // a message id: load the messages older than it
    limit: Joi.number().integer().min(1).max(100).default(50).label('Limit'),
  }),
};

export const sendMessageSchema = { params: idParam, body: Joi.object({ content, mentions: mentions.default([]) }) };

// Leaving `mentions` out keeps the message's mentions.
export const editMessageSchema = { params: idParam, body: Joi.object({ content, mentions }) };
