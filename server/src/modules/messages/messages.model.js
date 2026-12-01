import mongoose from 'mongoose';

// One chat message in a channel (see channels.model.js).
// Indexes (workspace + channel + createdAt desc) are defined in database/migrations.
const messageSchema = new mongoose.Schema(
  {
    workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
    channel: { type: mongoose.Schema.Types.ObjectId, ref: 'Channel', required: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Emptied when the message is deleted (the message stays as a "deleted" placeholder).
    content: { type: String, trim: true, maxlength: 4000, default: '' },
    mentions: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    attachments: [
      {
        _id: false,
        url: { type: String, required: true },
        filename: { type: String },
        mimeType: { type: String },
      },
    ],
    editedAt: { type: Date },
    deletedAt: { type: Date }, // soft delete
  },
  { timestamps: true }
);

export default mongoose.model('Message', messageSchema);
