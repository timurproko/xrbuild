## 1. Timed waits count down

- [x] 1.1 Add the shared wait helper in tools/pc-checks/waits.mjs with a deadline, an early end and the text for zero, and write every timed wait of every check with it.
- [x] 1.2 Carry the wait and the panel's clock in the Debug Tests run state and count down in the test window with the design system's Countdown.
- [x] 1.3 State in docs/pc-checks.md that new tests write their waits with the helper.

## 2. Step count within its total

- [x] 2.1 Correct the step totals of every test and raise the total when a relaunch repeats steps.

## 3. Running dot and Running line

- [x] 3.1 Move the status dot's rules into the design system and show the dot on the test window's corner instead of the Running pill, in the warning colour while blocked.
- [x] 3.2 Say Running on the window's large line where it said Test in progress.

## 4. Each step's own result

- [x] 4.1 Give each finding its step, save each step's outcome with the run and its report, and show it in Results' badge with one capitalization.

## 5. One copy button and badge placement

- [x] 5.1 Remove the ZIP row's copy button and keep the result's copy button in sight while the result is open.
- [x] 5.2 Give the Tests badges a row's right space from a shared token and keep the first row's badge in place between Tests and Results.
