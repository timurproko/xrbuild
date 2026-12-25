## 1. Show why no Quest is found

- [x] 1.1 Add a `problem` flag to the headset status for reasons that block finding or using a Quest, and keep it false for a Quest not plugged in or a failed read
- [x] 1.2 Draw a problem reason in a warning under the Run tab's Platform row while Headset is the platform
- [x] 1.3 Name where to install the missing adb in the no-adb reason

## 2. Find the Quest Headset setup's tools can reach

- [x] 2.1 Use Headset setup's Android SDK adb when its platform-tools step has not run
- [x] 2.2 Keep an unauthorized or offline device so its state gives the reason
- [x] 2.3 Tests: adb choice, problem flags, unauthorized Quest blocking a cable run, and the warning in the Run tab

## 3. Install a missing adb from the Run tab

- [x] 3.1 Attach Headset setup's missing, installable platform-tools step to the device route's answer while no adb is found
- [x] 3.2 Add a route that starts that step as a setup job after the license is accepted, and refuses it otherwise
- [x] 3.3 Draw the step under the Platform row as Install, a Prerequisite chip and the reason, with the license question and the setup progress dialog
- [x] 3.4 Tests: the route's offer, refusal and install, and the Run tab's Install flow in a browser
