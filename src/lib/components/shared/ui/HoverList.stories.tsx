import type { Meta, StoryObj } from '@docs/csf';
import { Cake } from 'lucide-react';
import { Button } from './Button';
import { HoverList } from './HoverList';
import { ListRow } from './list/ListBox';

const TRIGGER = (
  <Button variant="ghost" size="sm" iconOnly tooltip={false} aria-label="Compleanni del 23 dicembre">
    <Cake className="text-[var(--lume-brass-fg)]" aria-hidden />
  </Button>
);

const meta: Meta<typeof HoverList> = {
  title: 'Sovrapposizioni/HoverList',
  component: HoverList,
  args: {
    trigger: TRIGGER,
    title: 'Compleanni del 23 dicembre',
    children: ['Anna Bianchi', 'Giulia Rossi', 'Marco Conti'].map((name) => <ListRow key={name}>{name}</ListRow>),
  },
  argTypes: { trigger: { control: false }, children: { control: false } },
  parameters: {
    docs: {
      description: {
        component:
          'A titled list behind an icon, such as the birthdays in a month cell. It opens on hover, on a tap and from the keyboard, and stays open while the pointer moves into it. For a preview with nothing to click, use HoverPopover.',
      },
    },
  },
};
export default meta;

type Story = StoryObj<typeof HoverList>;

export const Playground: Story = {};
