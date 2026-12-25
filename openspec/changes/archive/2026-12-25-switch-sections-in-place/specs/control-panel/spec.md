## ADDED Requirements

### Requirement: Product-menu sections switch in place

Apps, Plugins and Settings SHALL be one document. A plain click on one of their product-menu links from another of the three SHALL show that section without a page load or the full-page Loading card, set the address to the link's address with `history.pushState`, and keep the menu label, page title and tab icon those of the section. Back and Forward SHALL show the section the address names. A click with a modifier key, or a non-primary button, SHALL remain a normal link.

#### Scenario: Plain click between sections
- **WHEN** the person opens Settings from the product menu while Apps is shown
- **THEN** Settings shows with the address `/settings/`, the menu label and title read Settings, and the browser makes no document request

#### Scenario: Back and Forward
- **WHEN** the person goes Back after switching from Plugins to Settings
- **THEN** Plugins shows again with the address `/plugins/`

#### Scenario: Modified click
- **WHEN** the person Ctrl-clicks, Shift-clicks or middle-clicks a section link
- **THEN** the panel does not intercept it and the browser opens it as it does any link
