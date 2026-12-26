import {
  Listbox,
  ListboxButton,
  ListboxOption,
  ListboxOptions,
} from '@headlessui/react';
import { ChevronDown, RotateCcw } from 'lucide-react';

interface FilterField {
  label: string;
  placeholder: string;
  value: string;
  options: { value: string; label: string }[];
  select: (value: string) => void;
}

function FilterMenu({ field }: { field: FilterField }) {
  const selected = field.options.find((item) => item.value === field.value);
  const options = [
    { value: '', label: field.label === '排序' ? field.placeholder : '全部' },
    ...field.options,
  ];
  const wide = field.label === '片名' || field.label === '视频源';
  const period = field.label === '年代';
  const layout = period
    ? 'w-[31rem] grid-cols-3 sm:grid-cols-5'
    : wide
    ? 'w-[36rem] grid-cols-2 sm:grid-cols-3'
    : options.length <= 4
    ? 'w-[16rem] grid-cols-2'
    : 'w-[29rem] grid-cols-3 sm:grid-cols-5';

  return (
    <Listbox value={field.value} onChange={field.select}>
      <ListboxButton
        aria-label={
          selected ? field.label + '，' + selected.label : field.label
        }
        className={`group inline-flex min-h-10 min-w-0 max-w-[12rem] items-center justify-center gap-1 rounded-lg px-2 text-sm transition-colors hover:bg-gray-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500 aria-expanded:text-green-700 dark:aria-expanded:text-green-400 sm:px-3 ${
          selected
            ? 'font-medium text-green-700 dark:text-green-400'
            : 'text-gray-600 dark:text-gray-300'
        }`}
      >
        <span className='truncate'>{selected?.label ?? field.label}</span>
        <ChevronDown
          aria-hidden='true'
          size={14}
          className='shrink-0 transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none'
        />
      </ListboxButton>
      <ListboxOptions
        anchor={{ to: 'bottom start', gap: 4, padding: 12 }}
        modal={false}
        transition
        className={`${layout} z-[550] grid max-h-[55vh] max-w-[calc(100vw-24px)] gap-1.5 overflow-y-auto overscroll-contain rounded-[14px] border border-gray-200/80 bg-white/95 p-3 text-sm text-gray-700 shadow-xl shadow-black/15 backdrop-blur-xl transition duration-150 ease-out focus:outline-none data-[closed]:-translate-y-1 data-[closed]:opacity-0 motion-reduce:transition-none dark:border-gray-600/50 dark:bg-gray-800/90 dark:text-gray-200`}
      >
        {options.map(({ value, label }) => (
          <ListboxOption
            key={value}
            value={value}
            className={`flex min-h-10 min-w-0 cursor-pointer select-none items-center rounded-lg border py-1.5 transition-colors data-[focus]:ring-1 data-[focus]:ring-inset data-[focus]:ring-green-500/50 ${
              period
                ? 'justify-center whitespace-nowrap px-1 tabular-nums'
                : 'break-all px-2 sm:px-2.5'
            } ${
              field.value === value
                ? 'border-green-500/70 bg-green-500/10 font-medium text-green-700 dark:text-green-400'
                : 'border-transparent hover:bg-gray-500/10 data-[focus]:bg-gray-500/10 dark:hover:bg-white/10'
            }`}
          >
            <span>{label}</span>
          </ListboxOption>
        ))}
      </ListboxOptions>
    </Listbox>
  );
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
      className='flex min-w-0 flex-wrap items-center gap-1 sm:gap-x-3'
      role='group'
      aria-label='筛选条件'
    >
      {fields.map((field) => (
        <FilterMenu key={field.label} field={field} />
      ))}
      <button
        type='button'
        onClick={reset}
        disabled={!active}
        className='inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-medium text-green-700 hover:bg-green-500/10 disabled:text-gray-400 disabled:hover:bg-transparent dark:text-green-400 dark:disabled:text-gray-500'
      >
        <RotateCcw size={14} aria-hidden='true' />
        重置筛选
      </button>
    </div>
  );
}
