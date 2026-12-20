# Spec Delta

## ADDED Requirements

### Requirement: Page edges on wide windows

On a window wider than the maximum content width, a page SHALL keep its content at that width, centred, and its scrollbar SHALL sit at the window's right edge whether the console drawer is open or closed. With the drawer open, a workspace sidebar SHALL start level with the top of the content column, and its resize handle SHALL stay between the sidebar and the content.

#### Scenario: Wide window with the drawer open
- **WHEN** the Apps page is shown with the drawer open in a window wider than the maximum content width
- **THEN** the content keeps that width, centred, and the page scrollbar sits at the window's right edge

#### Scenario: Sidebar top with the drawer open
- **WHEN** the Apps page is at its top with the drawer open, in a wide or a narrower window
- **THEN** the project sidebar's top is level with the top of the first content card
- **AND** the sidebar resize handle spans the gap between the sidebar and the content

## MODIFIED Requirements

### Requirement: Status bar top line

The status bar SHALL show a one-pixel top line in the card outline colour across its full width, in every theme. The page's bottom fade SHALL meet that line with no page content showing between them at any display scale, and the line SHALL stay visible.

#### Scenario: Page content behind the bar
- **WHEN** a page with the bottom fade shows the status bar
- **THEN** the bar's top line is visible between the fade and the bar

#### Scenario: Fractional display scale
- **WHEN** bright content scrolls under the status bar on a display scaled to 187.5%
- **THEN** no row of that content shows between the fade and the bar's top line, at the bar's corners or elsewhere
