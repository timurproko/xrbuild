## 1. Session closed dialog

- [x] 1.1 Add a power icon to the shared icon set
- [x] 1.2 Detect a stopped panel after a lost stream or failed poll, confirmed by a second read and no preparation
- [x] 1.3 Show the Session closed dialog with the icon, the panel address, Close and Reload, and no spinner

## 2. Status bar while closed and recovery

- [ ] 2.1 Replace maintenance items with a Session closed item that reopens the dialog after Close
- [ ] 2.2 Read the panel every two seconds while closed and reload the page when it answers, following a preparation

## 3. Restart without a panel

- [ ] 3.1 Hand Restart that reaches no panel and no preparation to the Session closed state
- [ ] 3.2 Add browser tests for a stopped panel, recovery and Restart without a panel
