import { ChevronDown, RotateCcw } from 'lucide-react';

interface FilterField {
  label: string;
  placeholder: string;
  value: string;
  options: { value: string; label: string }[];
  select: (value: string) => void;
}

export default function FilterBar({
  fields,
  reset,
}: {
  fields: FilterField[];
  reset: () => void;
}) {
  const active = fields.some((field) => field.value);
  return (
    <div
      className='grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center'
      role='group'
      aria-label='筛选条件'
    >
      {fields.map((field) => (
        <div key={field.label} className='relative min-w-0 sm:max-w-[14rem]'>
          <select
            aria-label={field.label}
            value={field.value}
            onChange={(event) => field.select(event.target.value)}
            className={`h-10 w-full appearance-none truncate rounded-xl border bg-none pl-3 pr-9 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-green-500 sm:min-w-[7.5rem] ${
              field.value
                ? 'border-green-500/50 bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-300'
                : 'border-gray-200 bg-white/80 text-gray-700 hover:border-green-400 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200'
            }`}
          >
            <option value=''>{field.placeholder}</option>
            {field.options.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden='true'
            size={15}
            className='pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400'
          />
        </div>
      ))}
      <button
        type='button'
        onClick={reset}
        disabled={!active}
        className='inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-medium text-green-700 hover:bg-green-500/10 disabled:text-gray-400 disabled:hover:bg-transparent dark:text-green-400 dark:disabled:text-gray-500 last:odd:col-span-2'
      >
        <RotateCcw size={14} aria-hidden='true' />
        重置筛选
      </button>
    </div>
  );
}
