## Why

The Hand appearance test (`handlook`) asked its first question, to look at the Quest's own hands in the system menu, before it launched the app. A wearer who started the test saw only the Quest's own hands and no app, so the test looked broken and no comparison was recorded.

The headset Render variants test kept the waiting text "The app is open on the headset but has not drawn an immersive frame yet" while its app was already drawing in the headset. The shared wait for the first drawn frame returned at the frame and left its last waiting text up, and the test then held for 20 seconds without a new word. Every headset test that waits through the same code could do the same.

## What changes

- Launch each Hand appearance part's app first and ask every question only once it draws, in VR and in MR.
- Ask the wearer to open the Quest menu over the running app to see the Quest's own hands, then compare the app's fingers and wrist edge with them, and keep the left and right touch prompts.
- Write each question as one short plain sentence, with the same answer choices, so the report keeps both parts' answers as before.
- At the first drawn frame, the shared waits show the launching test's own short text in place of the waiting text. Each test names its text; a setting shows only its name and value, such as "Anti-aliasing: On".
- Show each Render change made while the app runs the same way, such as "Render scale: 150%".
- Shorten the waiting texts to a few plain words, such as "Put on the headset", keeping the log's start stage names.

## Impact

The `handlook` runner, the shared first-frame waits and each headset test that launches through them, their tests, the report timeline's stage reading of the new waiting texts, the dialog gallery sample, the documentation and the PC checks specification. No other Debug Tests test asks a question before its app opens without saying so: the Quest connection setup prompts and the Wake prompt name the headset state they need before Play.
