const { ensureCollection, dropIndexes } = require('../helpers.cjs');

const COLLECTION = 'users';

module.exports = {
  async up(db) {
    await ensureCollection(db, COLLECTION);
    const c = db.collection(COLLECTION);
    // The platform admin's user list (newest first) and the sign-ups chart.
    await c.createIndex({ createdAt: -1 }, { name: 'createdAt_desc' });
    // "Active in the last 7 days" and sorting by last active.
    await c.createIndex({ lastActiveAt: -1 }, { name: 'lastActiveAt_desc' });
  },

  async down(db) {
    await dropIndexes(db, COLLECTION, ['createdAt_desc', 'lastActiveAt_desc']);
  },
};
