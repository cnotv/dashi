import { SegmentedControl } from '@radix-ui/themes'
import { windowChoices } from '@/lib/time-window'

interface WindowPickerProps {
  windowHours: number
  onChange: (hours: string) => void
}

/** The choice of how far back a page looks. */
export const WindowPicker = ({ windowHours, onChange }: WindowPickerProps) => (
  <SegmentedControl.Root value={String(windowHours)} onValueChange={onChange} aria-label="Time window">
    {windowChoices.map((choice) => (
      <SegmentedControl.Item key={choice.value} value={choice.value}>
        {choice.label}
      </SegmentedControl.Item>
    ))}
  </SegmentedControl.Root>
)
