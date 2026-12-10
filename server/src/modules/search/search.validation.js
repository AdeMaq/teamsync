import Joi from 'joi';
import { objectIdField } from '../../core/validation/fields.js';

export const MIN_QUERY_LENGTH = 2;

export const searchSchema = {
  params: Joi.object({ workspaceId: objectIdField.required() }),
  query: Joi.object({
    q: Joi.string().trim().min(MIN_QUERY_LENGTH).max(100).required().label('Search'),
  }),
};
