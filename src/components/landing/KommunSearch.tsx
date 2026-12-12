import { useId, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, MapPin, Search } from 'lucide-react';
import { searchKommuner } from '@/data/kommuner';
import { kommunPath } from '@/lib/kommunPages';

const SHOWN = 6;

/**
 * "Vilken kommun bor du i?": type a few letters, pick the kommun, land on its page (/kommun/:slug)
 * with the latest events there. Enter takes the highlighted one, or the first.
 */
const KommunSearch = ({ label = 'Vilken kommun bor du i?' }: { label?: string }) => {
  const navigate = useNavigate();
  const id = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const [missing, setMissing] = useState(false);
  const matches = useMemo(() => searchKommuner(query, SHOWN), [query]);
  const listOpen = open && matches.length > 0;

  const go = (name: string | undefined) => {
    if (!name) {
      setMissing(query.trim().length > 0);
      return;
    }
    navigate(kommunPath(name));
  };

  return (
    <form
      role="search"
      className="relative w-full max-w-[520px]"
      onSubmit={(e) => {
        e.preventDefault();
        go(matches[active] ?? matches[0]);
      }}
    >
      <label htmlFor={`${id}-input`} className="mb-2.5 block text-[17px] font-semibold text-[hsl(var(--ca-text))]">
        {label}
      </label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[hsl(var(--ca-text-3))]" aria-hidden />
          <input
            id={`${id}-input`}
            type="text"
            role="combobox"
            aria-expanded={listOpen}
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={listOpen ? `${id}-option-${active}` : undefined}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
            value={query}
            placeholder="Till exempel Uppsala"
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
              setOpen(true);
              setMissing(false);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={(e) => {
              if (!listOpen) return;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((a) => (a + 1) % matches.length);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((a) => (a - 1 + matches.length) % matches.length);
              } else if (e.key === 'Escape') {
                setOpen(false);
              }
            }}
            className="h-14 w-full rounded-xl border border-[hsl(var(--ca-line-strong))] bg-[hsl(var(--ca-panel-2))] pl-12 pr-4 text-[17px] text-[hsl(var(--ca-text))] placeholder:text-[hsl(var(--ca-text-3))] focus:border-[hsl(var(--ca-red)/0.7)] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ca-red)/0.25)]"
          />
        </div>
        <button
          type="submit"
          className="inline-flex h-14 shrink-0 items-center gap-2 rounded-xl bg-[hsl(var(--ca-red))] px-5 text-[16px] font-semibold text-white transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--ca-red)/0.5)] focus-visible:ring-offset-2 focus-visible:ring-offset-[hsl(var(--ca-base))]"
        >
          Visa
          <ArrowRight className="h-4 w-4" aria-hidden />
        </button>
      </div>

      {listOpen && (
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label="Kommuner"
          className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-xl border border-[hsl(var(--ca-line-strong))] bg-[hsl(var(--ca-panel-2))] py-1.5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)]"
        >
          {matches.map((name, i) => (
            <li
              key={name}
              id={`${id}-option-${i}`}
              role="option"
              aria-selected={i === active}
              // Before the input's blur, so the click lands
              onMouseDown={(e) => {
                e.preventDefault();
                go(name);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center gap-3 px-4 py-3 text-[17px] text-[hsl(var(--ca-text))] ${i === active ? 'bg-[hsl(var(--ca-panel-3))]' : ''}`}
            >
              <MapPin className="h-4 w-4 shrink-0 text-[hsl(var(--ca-text-3))]" aria-hidden />
              {name}
            </li>
          ))}
        </ul>
      )}
      {missing && (
        <p role="status" className="mt-2.5 text-[15px] text-[hsl(var(--ca-text-2))]">
          Vi hittade ingen kommun som heter så. Prova med de första bokstäverna.
        </p>
      )}
    </form>
  );
};

export default KommunSearch;
