# Spec Delta

## ADDED Requirements

### Requirement: Sidebar list section headings start at the cards' edge

In the Apps, Plugins, Settings and Design gallery left-side lists, each section heading's text SHALL start at the left edge of its section's cards, as the Hands sidebar's layer group headings do. The cards' inner spacing and the gaps between headings and cards SHALL stay unchanged. Renaming an Apps section SHALL keep the name's text where the heading drew it.

#### Scenario: Grouped list headings
- **WHEN** Apps, Plugins, Settings or a grouped Design case shows a section heading above its cards
- **THEN** the heading's text starts at the left edge of the first card below it

#### Scenario: Renaming an Apps section
- **WHEN** the user double-clicks an Apps section heading to rename it
- **THEN** the name's text in the field starts where the heading's text was, and the field is not cut off by the list
