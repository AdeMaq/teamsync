import { useState } from 'react';
import ActionButton from '../../../shared/ui/ActionButton';
import TextField from '../../../shared/ui/TextField';
import { parseApiError } from '../../../shared/api/errors';
import { CHANNEL_NAME_PATTERN } from '../utils';

// Name and description of a channel, for creating and editing. `onSubmit({ name, description })` returns a
// promise; the parent closes the form when it succeeds.
export default function ChannelForm({ channel, submitLabel, onSubmit, onCancel }) {
  const [name, setName] = useState(channel?.name ?? '');
  const [description, setDescription] = useState(channel?.description ?? '');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!CHANNEL_NAME_PATTERN.test(name)) {
      setErrors({ name: 'Use 2-40 lowercase letters, numbers, "-" or "_"' });
      return;
    }

    setBusy(true);
    try {
      await onSubmit({ name, description: description.trim() });
    } catch (err) {
      const { message, fieldErrors } = parseApiError(err);
      setErrors(Object.keys(fieldErrors).length ? fieldErrors : { form: message });
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-2">
      <TextField
        label="Channel name"
        autoFocus
        maxLength={40}
        placeholder="design-review"
        value={name}
        error={errors.name}
        onChange={(e) => {
          setName(e.target.value.toLowerCase().replace(/\s+/g, '-'));
          setErrors({});
        }}
      />
      <TextField
        label="Description (optional)"
        maxLength={250}
        value={description}
        error={errors.description}
        onChange={(e) => setDescription(e.target.value)}
      />
      {errors.form && <p className="text-xs text-red-400">{errors.form}</p>}
      <div className="flex gap-2">
        <ActionButton type="submit" variant="primary" loading={busy} disabled={!name}>
          {submitLabel}
        </ActionButton>
        <ActionButton disabled={busy} onClick={onCancel}>
          Cancel
        </ActionButton>
      </div>
    </form>
  );
}
