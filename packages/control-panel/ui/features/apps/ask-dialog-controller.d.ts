export interface AskOptions {
  title: string;
  message?: string;
  /** A URL put on its own line at the end of the message. */
  address?: string;
  input?: { label: string; value?: string; hint?: string; error?: string } | null;
  /** The terms or page the message names: the part of the message `linkLabel` names, else a link after it. */
  link?: string | null;
  /** The link's words; Read the terms unless given. */
  linkLabel?: string;
  /** Everything beyond the one sentence the message says, in the log block under it. */
  details?: string;
  ok?: string;
  busyLabel?: string;
  cancel?: string | null;
  danger?: boolean;
  validate?: ((value: string | true) => unknown) | null;
  /** A message with only the corner close button. */
  closeOnly?: boolean;
  focus?: 'cancel' | null;
}

/** Fills and opens the panel's ask dialog; `$` finds its parts in the page that drew them with mountAskDialog. */
export function askIn($: (selector: string) => HTMLElement | null, options: AskOptions): Promise<string | true | null>;
