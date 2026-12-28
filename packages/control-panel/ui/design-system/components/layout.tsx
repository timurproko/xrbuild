// Layout components: the arrangements pages repeat (a column, a row, a grid, a surface, a titled section, an app bar, a
// sidebar, a toolbar, a scroller, two panes with a splitter, a panel with a resize edge). Each draws the class the
// design-system stylesheet lays out, so a page composes them and keeps no layout rules of its own for them.
import { createElement, Fragment, useId, type HTMLAttributes, type KeyboardEvent, type PointerEvent, type ReactNode, type Ref } from 'react';
import { join } from './types.ts';

type Tag = 'div' | 'section' | 'aside' | 'nav' | 'main' | 'header' | 'form' | 'span';
type BoxProps = HTMLAttributes<HTMLElement> & { as?: Tag; ref?: Ref<HTMLElement> };
type Space = 0 | 4 | 8 | 12 | 16;

const box = (tag: Tag, className: string, props: HTMLAttributes<HTMLElement>, children: ReactNode) => createElement(tag, { className, ...props }, children);

/** A column of children one stack gap apart. */
export function Stack({ as = 'div', className, children, ...rest }: BoxProps) {
  return box(as, join('ds-stack', className), rest, children);
}

export interface FlexProps extends BoxProps {
  direction?: 'row' | 'column';
  align?: 'start' | 'center' | 'end' | 'stretch';
  justify?: 'start' | 'center' | 'end' | 'between';
  /** A step of the spacing scale, in px. */
  gap?: Space;
  /** Children wrap onto another line when they do not fit; on unless false. */
  wrap?: boolean;
}

/** A row (or column) of children, with the alignment and gap a page asks for. */
export function Flex({ as = 'div', direction, align, justify, gap, wrap, className, children, ...rest }: FlexProps) {
  return box(as, join('ds-flex', className), {
    ...rest, 'data-direction': direction, 'data-align': align, 'data-justify': justify, 'data-gap': gap, 'data-wrap': wrap === false ? 'false' : undefined,
  } as HTMLAttributes<HTMLElement>, children);
}

/** Children in equal columns (one, two or three), or `fill`: as many columns as fit, each at least `minWidth` px wide. */
export function Grid({ as = 'div', columns = 2, minWidth = 180, className, style, children, ...rest }: BoxProps & { columns?: 1 | 2 | 3 | 'fill'; minWidth?: number }) {
  return box(as, join('ds-grid', className), { ...rest, 'data-columns': columns, ...(columns === 'fill' ? { style: { ...style, '--ds-grid-min': `${minWidth}px` } } : { style }) } as unknown as HTMLAttributes<HTMLElement>, children);
}

/** A bordered surface for a view; `flush` removes its padding for a view that fills it (a canvas). */
export function Panel({ as = 'section', flush, className, children, ...rest }: BoxProps & { flush?: boolean }) {
  return box(as, join('ds-card', className), { ...rest, 'data-flush': flush ? '' : undefined } as HTMLAttributes<HTMLElement>, children);
}

/** A section of a view: a heading with an optional end action, then its content one stack gap apart. */
export function Section({ title, level = 3, headingClass = 'ds-section-label', headingAction, className, children, ...rest }:
  Omit<BoxProps, 'title'> & { title?: ReactNode; level?: 2 | 3 | 4; headingClass?: string; headingAction?: ReactNode }) {
  const id = useId();
  const Heading = `h${level}` as 'h3';
  const heading = title ? <Heading id={id} className={headingClass}>{title}</Heading> : null;
  return (
    <section {...rest} className={join('ds-stack', className)} aria-labelledby={title ? id : rest['aria-labelledby']}>
      {headingAction ? <Flex align="center" gap={8}>{heading}<Spacer />{headingAction}</Flex> : heading}
      {children}
    </section>
  );
}

/** The product name at the start of an app bar; `children` follow it, such as the page menu's button. */
export function Brand({ className, children, ...rest }: HTMLAttributes<HTMLHeadingElement>) {
  return <h1 {...rest} className={join('ds-brand', className)}>XR Build{children ? <> {children}</> : null}</h1>;
}

/** Takes the free space in a row, pushing what follows it to the far end. */
export function Spacer() {
  return <span className="spacer" />;
}

/** The app bar along the top of a page; `wrap` lets its controls wrap onto a second line on a narrow window. */
export function Header({ wrap, className, children, ...rest }: HTMLAttributes<HTMLElement> & { wrap?: boolean }) {
  return <header {...rest} className={join('ds-app-bar', wrap && 'ds-app-bar--wrap', className)}>{children}</header>;
}

/** A sticky side column: an optional heading row, then content that scrolls inside it. */
export function Sidebar({ as = 'aside', heading, className, children, ...rest }: Omit<BoxProps, 'title'> & { heading?: ReactNode }) {
  return box(as, join('ds-workspace-sidebar', className), rest, <>{heading ? <div className="ds-workspace-sidebar-heading">{heading}</div> : null}{children}</>);
}

/** One heading row: `start` (or a plain `title`) on the left, `center` in the middle and `end` on the right. */
export function Toolbar({ title, start, center, end, className, ...rest }: Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'title'> & { title?: string; start?: ReactNode; center?: ReactNode; end?: ReactNode }) {
  return (
    <div {...rest} className={join('ds-tab-toolbar', className)}>
      {start ?? (title ? <span className="ds-console-title">{title}</span> : null)}
      <div className="ds-tab-toolbar-center">{center}</div>
      <div className="ds-tab-toolbar-end">{end}</div>
    </div>
  );
}

/** A box that scrolls inside the space it is given, keeping the scroll from passing to the page behind it. */
export function ScrollArea({ as = 'div', className, children, ...rest }: BoxProps) {
  return box(as, join('ds-scroll-area', className), rest, children);
}

export interface ResizeHandleProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** `vertical` is a bar between side-by-side panes; `horizontal` a bar above or below a pane. */
  orientation?: 'vertical' | 'horizontal';
  label: string;
  controls?: string;
  min?: number; max?: number; now?: number;
}

/** A focusable separator a pane is resized by. The owner handles the pointer and keys. */
export function ResizeHandle({ orientation = 'vertical', label, controls, min, max, now, className, ...rest }: ResizeHandleProps) {
  return <div role="separator" tabIndex={0} {...rest} className={join('ds-resize-handle', className)} aria-orientation={orientation} aria-label={label}
    aria-controls={controls} aria-valuemin={min} aria-valuemax={max} aria-valuenow={now} />;
}

/** Two panes side by side with a splitter between them. The owner keeps their widths. */
export function SplitPane({ as = 'main', first, second, splitter, className, ...rest }:
  Omit<HTMLAttributes<HTMLElement>, 'children'> & { as?: 'main' | 'div' | 'section'; first: ReactNode; second: ReactNode; splitter: ResizeHandleProps }) {
  return box(as, join('ds-workspace-layout ds-split-pane', className), rest, <>{first}<ResizeHandle {...splitter} />{second}</>);
}

export interface ResizablePanelProps {
  /** The edge the handle sits on. */
  edge?: 'top' | 'start';
  handle: Omit<ResizeHandleProps, 'orientation'> & { onPointerDown?(event: PointerEvent<HTMLDivElement>): void; onKeyDown?(event: KeyboardEvent<HTMLDivElement>): void; onDoubleClick?(): void };
  className?: string;
  /** Draws no wrapper: the handle and the content go straight into the element the caller mounted into. */
  bare?: boolean;
  children?: ReactNode;
}

/** A panel with a resize handle on one edge. */
export function ResizablePanel({ edge = 'top', handle, className, bare, children }: ResizablePanelProps) {
  const content = <><ResizeHandle orientation={edge === 'top' ? 'horizontal' : 'vertical'} {...handle} />{children}</>;
  return bare ? <Fragment>{content}</Fragment> : <div className={join('ds-resizable', className)} data-edge={edge}>{content}</div>;
}
