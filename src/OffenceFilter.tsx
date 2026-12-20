import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { matchOffences } from './offenceSearch'
import './OffenceFilter.css'

type Props = {
  offences: string[]
  value: string
  onChange: (offence: string) => void
}

function label(value: string) {
  return value.replace(/\s*\[\d+\]\s*$/, '')
}

function code(value: string) {
  return value.match(/\[(\d+)\]\s*$/)?.[1] ?? ''
}

export default function OffenceFilter({ offences, value, onChange }: Props) {
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const listId = useId()
  const listRef = useRef<HTMLDivElement>(null)
  const matched = useMemo(() => matchOffences(offences, search), [offences, search])
  const activeInResults = matched.includes(value)
  const searching = search.trim().length > 0
  const expanded = open && searching

  function choose(offence: string) {
    onChange(offence)
    setSearch(label(offence))
    setOpen(false)
    setActive(-1)
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setOpen(false)
      setActive(-1)
      return
    }
    if (!searching || !matched.length) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive(index => {
        if (index < 0) return step === 1 ? 0 : matched.length - 1
        return (index + step + matched.length) % matched.length
      })
    } else if (event.key === 'Enter' && expanded) {
      event.preventDefault()
      const chosen = matched[active >= 0 ? active : 0]
      if (chosen) choose(chosen)
    }
  }

  useEffect(() => {
    if (expanded && active >= 0) {
      const option = listRef.current?.children.item(active)
      option?.scrollIntoView({ block: 'nearest' })
    }
  }, [active, expanded])

  return (
    <div className="offence-picker">
      <div className="offence-search-wrap">
        <label className="offence-search-label">
          Search offences
          <input
            type="search"
            className="offence-search-input"
            placeholder="e.g. fraud, vehicle theft, 220"
            value={search}
            onChange={event => {
              setSearch(event.target.value)
              setOpen(true)
              setActive(-1)
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => { setOpen(false); setActive(-1) }}
            onKeyDown={keyDown}
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={expanded}
            aria-controls={expanded ? listId : undefined}
            aria-activedescendant={expanded && active >= 0 && active < matched.length ? `${listId}-${active}` : undefined}
          />
        </label>
        {expanded && (
          <div className="offence-suggestions">
            {matched.length > 0 ? (
              <div id={listId} className="offence-suggestion-list" role="listbox" aria-label="Matching offences" ref={listRef}>
                {matched.map((offence, index) => (
                  <div key={offence} id={`${listId}-${index}`}
                    role="option"
                    aria-selected={offence === value}
                    className={`offence-suggestion${index === active ? ' is-highlighted' : ''}`}
                    onPointerDown={event => event.preventDefault()}
                    onClick={() => choose(offence)}>
                    <span>{label(offence)}</span>
                    {code(offence) && <small>{code(offence)}</small>}
                  </div>
                ))}
              </div>
            ) : (
              <div id={listId} role="listbox" aria-label="Matching offences">
                <div className="offence-empty-suggestions" role="option" aria-disabled="true" aria-selected="false">No matching offences. Try another search.</div>
              </div>
            )}
            <div className="offence-suggestion-footer">
              {matched.length ? `${matched.length} matching offences · Enter to select` : 'Current selection unchanged'}
            </div>
          </div>
        )}
      </div>
      <label className="offence-select-label">
        <span className="offence-select-heading">
          <span>Offence</span>
          <span className="offence-match-count" aria-live="polite">
            {searching ? `${matched.length} matches` : `${offences.length} options`}
          </span>
        </span>
        <select value={value} onChange={event => onChange(event.target.value)}>
          {!activeInResults && (
            <optgroup label="Current selection (not in search results)">
              <option value={value}>{label(value)}</option>
            </optgroup>
          )}
          {matched.length > 0 && (
            <optgroup label={searching ? "Matching offences" : "All offences"}>
              {matched.map(offence => (
                <option key={offence} value={offence}>{label(offence)}</option>
              ))}
            </optgroup>
          )}
          {!matched.length && (
            <option disabled value="__no_matches__">No matching offences — try another search</option>
          )}
        </select>
      </label>
      {searching && matched.length === 0 && !expanded && (
        <p className="offence-no-match" role="status">No offences match. Clear or change your search; the current selection is unchanged.</p>
      )}
    </div>
  )
}
