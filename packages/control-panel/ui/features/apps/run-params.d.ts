export interface FocusedControl {
  selector: string | null;
  element: Element;
  selection: [number, number | null, string | null] | null;
}

export declare function focusIn(root: Element | null): FocusedControl | null;
export declare function giveFocusBack(root: Element, focused: FocusedControl): void;
