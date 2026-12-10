## 1. Development snapshots follow the source

- [x] 1.1 Adopt changed source plugin code on every launch while keeping development settings, warning only on a settings change
- [x] 1.2 Copy prepared runtime generations exactly, including lock-named files

## 2. Update restarts by itself

- [x] 2.1 Restart once the panel is idle after a successful Update that needs it, without a dialog
- [x] 2.2 Reopen the dialog with a short line and Restart when the automatic restart is refused

## 3. Simpler finished Update dialog

- [x] 3.1 Show Updated successfully with one line of what moved and no Autoclose toggle
- [x] 3.2 Show Restart as the only button when it is offered

## 4. Install opens already installing

- [x] 4.1 Open the started setup dialog with the spinner and Cancel, never a second Install

## 5. Plugin settings follow changed defaults

- [x] 5.1 Store only plugin setting values that differ from their defaults

## 6. Settings show what a run uses

- [x] 6.1 Let a runtime setting declare a status pattern and show the matching label after its control
