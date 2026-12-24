// The Layers tab's frame: the shared Add layer picker, the empty notes and the three sections' roots (Smoothing, Constraints, hand mesh),
// grouped under a heading for each layer type. The skeleton group lists its cards in run order, and hand meshes come after it because a
// mesh is fed the skeleton's final output. hands-layers.js mounts the sections into the roots and publishes the picker's model; the Hands
// page and the Hands dialog on the Apps page both draw this.
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { EmptyState } from '../composites/index.ts';
import { Section, Select } from '../design-system/index.ts';
import { createRootMount } from '../mount.tsx';
import { createStore, useStore } from '../store.ts';

/** What the Add layer picker offers: every layer the three sections can add, with the group each belongs to. */
export interface LayerPickerModel {
  options: string[];
  labels: Record<string, string>;
  groups: Record<string, string>;
  /** Layers already added (shown ticked). */
  checked: string[];
  /** Layers the picker lists but cannot add again. */
  disabled: string[];
  /** No layer plugin is installed at all: a note replaces the picker. */
  none: boolean;
  /** The picker is there but no card is: a note says so. */
  empty: boolean;
  /** Hears a layer being chosen. */
  choose(key: string): void;
  /** Runs before the list opens, so what it offers is read at that moment. */
  beforeOpen(): void;
}

export const layerPickerStore = createStore<LayerPickerModel>();

/** Publishes and draws at once: the layers controller reads the picker's state on its next line, as it did when it wrote the picker itself. */
export const publishLayerPicker = (model: LayerPickerModel) => flushSync(() => layerPickerStore.publish(model));

const noop = () => {};

function LayerPicker() {
  const { model } = useStore(layerPickerStore);
  const options = model?.options ?? [];
  return (
    <Select name="hands-layer-value" value="" options={options} labels={model?.labels ?? {}} groups={model?.groups ?? {}} checked={model?.checked ?? []} disabledOptions={model?.disabled}
      raw momentary placeholder="Add layer" defaultLabel="Add layer" onChange={model?.choose ?? noop} attributes={{ id: 'hands-layer-value' }} buttonAttributes={{ 'aria-label': 'Add layer' }}
      owner={{ id: 'hands-layer-picker', hidden: !options.length, onPointerDownCapture: model?.beforeOpen, onKeyDownCapture: model?.beforeOpen }} />
  );
}

export function LayersFrame(): ReactNode {
  const { model } = useStore(layerPickerStore);
  return (
    <>
      <EmptyState id="hands-post-empty" hidden={model ? !model.none : false}>No plugins installed.</EmptyState>
      <LayerPicker />
      <EmptyState id="hands-layers-empty" className="hands-layers-empty" hidden={model ? !model.empty : true}>No layers yet.</EmptyState>
      <Section title="Skeleton" headingClass="label hands-layer-group-title" className="hands-layer-group" data-layer-group="skeleton">
        <div id="hands-correction-root" hidden />
        <div id="hands-constraints-root" hidden />
      </Section>
      <Section title="Hand mesh" headingClass="label hands-layer-group-title" className="hands-layer-group" data-layer-group="mesh">
        <div id="hands-postprocessing-root" hidden />
      </Section>
    </>
  );
}

/** Draws the frame into a host the Apps page owns; the host becomes a React root, so the design-system enhancers leave it alone. */
export function drawLayersFrame(container: HTMLElement): () => void {
  const mount = createRootMount();
  mount.show(container, <LayersFrame />);
  return () => { mount.hide(); container.replaceChildren(); };
}
