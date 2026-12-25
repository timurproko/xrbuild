## ADDED Requirements

### Requirement: A section rename the panel cannot make says why

A section rename SHALL rename the section's folder. When another program keeps a file in that folder open after the brief held-rename retry, the panel SHALL refuse the rename with a notice naming the cause and what to close, leave the folder and saved layout unchanged, and show the section under its old name.

#### Scenario: A section folder in use

- **WHEN** a person renames a section while a terminal, editor or dev server keeps a file inside its folder open
- **THEN** the section keeps its old name and folder, no error dialog opens, and a Not saved notice says another program is using the section folder and to close it
