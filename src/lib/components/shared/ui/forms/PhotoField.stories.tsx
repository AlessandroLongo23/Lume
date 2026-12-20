import { useState } from 'react';
import type { Meta, StoryObj } from '@docs/csf';
import { PhotoField } from './PhotoField';

const meta: Meta<typeof PhotoField> = {
  title: 'Moduli/PhotoField',
  component: PhotoField,
  args: {
    url: null,
    shape: 'portrait',
    hint: 'Nell’app clienti appare in verticale, con il nome sopra la foto.',
    disabled: false,
  },
  argTypes: {
    shape: { control: 'radio', options: ['portrait', 'square', 'circle', 'wide'] },
    hint: { control: 'text' },
    onUpload: { control: false },
    onRemove: { control: false },
  },
  parameters: {
    docs: {
      description: {
        component:
          'Pick, replace or remove one photo. The preview has the crop the photo gets where it is shown: `portrait` (4:5 card), `square`, `circle` (a person) and `wide` (3:2 cover, stacked above the buttons). The upload starts as soon as a file is picked; an error thrown by `onUpload` or `onRemove` shows under the buttons.',
      },
    },
  },
  decorators: [(Story) => <div className="w-[520px]"><Story /></div>],
};
export default meta;

type Story = StoryObj<typeof PhotoField>;

function useFakeUpload() {
  const [url, setUrl] = useState<string | null>(null);
  return {
    url,
    onUpload: async (file: File) => {
      await new Promise((r) => setTimeout(r, 600));
      setUrl(URL.createObjectURL(file));
    },
    onRemove: async () => setUrl(null),
  };
}

export const Playground: Story = {
  render: function Render(args) {
    const media = useFakeUpload();
    return <PhotoField {...args} {...media} />;
  },
};

export const Person: Story = {
  render: function Render() {
    const media = useFakeUpload();
    return <PhotoField shape="circle" initials="MR" hint="Nell’app clienti appare tonda: centra il viso." {...media} />;
  },
};

export const Cover: Story = {
  render: function Render() {
    const media = useFakeUpload();
    return <PhotoField shape="wide" hint="In cima alla home dell’app, con il nome del salone sopra." {...media} />;
  },
};

export const WithError: Story = {
  render: function Render() {
    return (
      <PhotoField
        shape="square"
        url={null}
        onUpload={async () => { throw new Error('Formato non supportato. Usa una foto JPEG, PNG o WebP.'); }}
        onRemove={async () => {}}
        hint="Scegli un file qualsiasi per vedere l’errore."
      />
    );
  },
};
