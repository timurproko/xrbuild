# Design

## Handle and header band

The Debug widgets' grip becomes a shared `DragHandle` component: an icon button with the grip icon, centred on its
surface's top edge, with a grab cursor and no hover hint. The widgets keep their own drag code and draw the same classes;
the running test dialog places one in its header. The header becomes a band on the page's surface, edge to edge across
the dialog with the divider a card's tab row has, sticky while the body scrolls. A drag may start anywhere on the band
except its buttons, and on the handle; the band selects no text. The handle's arrow keys move the dialog by the 16 px
margin it keeps from the window's edges. The body keeps the app's section spacing between status, question and answers.

## Dimming and layers

The dialog stays non-modal: a modal dialog would make the header inert too, and its Stop must stay usable. After
`show()` the dialog joins the top layer as a manual popover through the existing `raiseFloating`, so its backdrop
draws the app's dialog scrim. The backdrop starts at the header's bottom edge, which the hook already measures to keep
the dialog below the header. A popover's backdrop does not block the pointer, so the hook makes every part of the page
beside the path to the dialog inert, except the part holding the header and the toast layer, and clears it when the
dialog closes.

The top layer stacks in the order things open. The page's drawn scrollbars live in a manual popover layer; it is now
created when the scrollbar enhancer installs, before any dialog or menu opens, and kept across page hide and show, so
every dialog, menu and toast opened later is drawn above it. Modal dialogs and menus are unchanged.

## Search bar

The tab strip enhancement draws the search line, but skips React roots unless a strip opts in with
`data-react-enhance`, as the `Tabs` component's strips do. `SearchBar` now opts in, so the Apps sidebar draws the line
Cases already had, as does every other `SearchBar`, inside a React root or not.

## Lone dropdown

One stylesheet rule in the design system widens the last field of a two-column `.ds-grid` when it is a bare dropdown
in an odd position. A field with a status beside it is not counted, because where such a field shares a grid (App AI's
Key storage) it runs the full row. Dropdowns with a status or actions beside them keep their cell. Pairs, number rows,
switches and grids outside `.ds-grid` are unchanged.

## Preview hand

The preview's hand scale drops from 2.1 to 1.7 and its centre moves up to the controller's middle; the ray still leaves
the middle fingertip.
