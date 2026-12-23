import type { ComponentProps } from 'react';
import { Field } from '../design-system/index.ts';

export type FormFieldProps = ComponentProps<typeof Field>;

/** A labelled row: the label, the control, then its hint and error; the one frame under every setting the panel draws. */
export const FormField = Field;
