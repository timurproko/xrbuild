import { Icon, MediaCard } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const card = { maxWidth: 260 };
const picture = (tone: 'dark' | 'bright') => <div role="img" aria-label={`A ${tone} sample picture`} style={{ width: '100%', height: '100%', background: tone === 'dark'
  ? 'linear-gradient(135deg, var(--ds-palette-neutral-900), var(--ds-palette-blue-900))'
  : 'linear-gradient(135deg, var(--ds-palette-neutral-50), var(--ds-palette-blue-50))' }} />;
const stereoPhoto = <><span role="img" aria-label="Stereo"><Icon name="stereo" /></span><Icon name="camera" /></>;

export default definePage({
  description: 'A card that opens a recording: its picture edge to edge, marks in the corners, and its name and one fact below.',
  usedIn: 'Recordings drawer',
  variants: [
    { label: 'Rest', node: <MediaCard style={card} picture={picture('dark')} marks={stereoPhoto} name="UI Kit" meta="Headset" /> },
    { label: 'Hover', node: <MediaCard style={card} data-show="hover" picture={picture('dark')} marks={stereoPhoto} name="UI Kit" meta="Headset" /> },
    { label: 'Focus', node: <MediaCard style={card} data-show="focus" picture={picture('bright')} marks={stereoPhoto} name="UI Kit" meta="Headset" /> },
    { label: 'Selected', node: <MediaCard style={card} current picture={picture('bright')} marks={stereoPhoto} name="UI Kit" meta="Headset" /> },
    { label: 'Selected and focused', node: <MediaCard style={card} current data-show="focus" picture={picture('dark')} marks={stereoPhoto} name="UI Kit" meta="Headset" /> },
    { label: 'Long name', node: <MediaCard style={card} picture={picture('dark')} marks={<Icon name="hand" />} name="Pinch and drag with both hands, slow then fast" meta="Browser" /> },
    { label: 'Empty picture', node: <MediaCard style={card} empty="Cannot be played" marks={<Icon name="video-camera" />} corner="1:05" name="UI Kit" meta="Desktop" /> },
  ],
  usage: {
    import: "import { Icon, MediaCard } from '/design-system/components/index.ts';",
    code: '<MediaCard picture={<img src={src} alt="" />} marks={<Icon name="camera" />} name="UI Kit" meta="Headset" current={open === key} onClick={show} />',
    live: <MediaCard style={card} picture={picture('dark')} marks={<Icon name="camera" />} name="UI Kit" meta="Headset" />,
  },
});
