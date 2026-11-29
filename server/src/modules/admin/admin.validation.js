import Joi from 'joi';
import { objectIdField } from '../../core/validation/fields.js';
import { PLAN_LIMITS } from '../../core/constants/plans.js';

const page = Joi.number().integer().min(1).default(1).label('Page');
const limit = Joi.number().integer().min(1).max(100).default(20).label('Limit');
const q = Joi.string().trim().max(100).allow('').label('Search');

export const idParams = { params: Joi.object({ id: objectIdField.required() }) };

export const listUsersSchema = {
  query: Joi.object({
    q,
    status: Joi.string().valid('active', 'suspended').label('Status'),
    role: Joi.string().valid('user', 'admin').label('Role'),
    sort: Joi.string().valid('newest', 'oldest', 'name', 'lastActive').default('newest').label('Sort'),
    page,
    limit,
  }),
};

export const listWorkspacesSchema = {
  query: Joi.object({
    q,
    plan: Joi.string().valid(...Object.keys(PLAN_LIMITS)).label('Plan'),
    sort: Joi.string().valid('newest', 'name', 'members').default('newest').label('Sort'),
    page,
    limit,
  }),
};

export const changePlanSchema = {
  params: Joi.object({ id: objectIdField.required() }),
  body: Joi.object({ plan: Joi.string().valid(...Object.keys(PLAN_LIMITS)).required().label('Plan') }),
};
