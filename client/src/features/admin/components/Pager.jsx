import ActionButton from '../../../shared/ui/ActionButton';

// "Page 2 of 5 · 93 users" with Previous / Next. Hidden when everything fits on one page.
export default function Pager({ page, total, pageSize, noun, onPage }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;

  return (
    <nav className="flex items-center justify-between gap-3" aria-label="Pages">
      <p className="text-xs text-dash-muted">
        Page {page} of {pages} · {total} {noun}
      </p>
      <div className="flex gap-2">
        <ActionButton disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </ActionButton>
        <ActionButton disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Next
        </ActionButton>
      </div>
    </nav>
  );
}
