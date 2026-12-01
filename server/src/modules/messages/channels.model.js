import mongoose from 'mongoose';

// A chat channel inside a workspace. Owned by the messages module.
//   public: every member of the workspace can read and post ("#general" is created automatically)
//   direct: a private conversation between exactly two members (`members`, `dmKey`)
// Indexes (unique public name per workspace, unique dmKey) are defined in database/migrations.
const channelSchema = new mongoose.Schema(
  {
    workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
    type: { type: String, enum: ['public', 'direct'], required: true },
    // Public channels only: lowercase letters, numbers, "-" and "_". Empty for direct messages.
    name: { type: String, trim: true, lowercase: true, default: '' },
    description: { type: String, trim: true, maxlength: 250, default: '' },
    isDefault: { type: Boolean, default: false }, // "#general": cannot be renamed or deleted
    // Direct messages only: the two people, and "<smaller id>:<larger id>" so the same pair never gets two.
    members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    dmKey: { type: String },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    lastMessageAt: { type: Date },
  },
  { timestamps: true }
);

export default mongoose.model('Channel', channelSchema);
