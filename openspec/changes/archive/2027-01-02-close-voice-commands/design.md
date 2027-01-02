# Design

## Causes found on the recorded clips

Sentences were played through the real recogniser, language identifier and controller at shrinking gaps.

- **Speech the recogniser wrote no word for was thrown away.** Before the first recognised word only a short lead-in was
  kept. A sentence in a language other than the current recogniser's could give no word for a second or more, so its
  start was cut and the language check, which counted the kept audio, never reached its first reading. The voice
  detector's own count of speech now marks a turn as heard, and every position is counted from the start of the turn.
- **The end of a turn was lost.** A language switch replays the turn in the new language; an end of turn heard in that
  replay was dropped, and the German and Polish packs report no end of turn at all. Their ends came only from the quiet
  timer, and the final pass, which rewrites punctuation or words about 1.6 s after speech ends ("Geh zurück!" to
  "Geh zurück."), restarted that timer, so the turn ran into the next sentence. Now a replay's end of turn counts when no
  word follows it, and only newly heard words or more speech restart the quiet; the 1.6 s quiet itself is unchanged.
- **Language detection on short audio.** A reading on the first second of a short sentence was final, a finished sentence
  moved to another language at 0.4, and the refusal rule turned away chosen-language speech that the identifier also
  gave to a language that is not chosen: judged on whole clips under every choice of the five languages, it refused a
  Polish, German or English command 44 times. The whole sentence now decides.
- **A busy recogniser loses no audio.** Every chunk waits in the controller's queue; nothing is dropped, only delayed.

## Decisions

- **The last language weighs strongly.** On automatic the finished sentence moves away from the language the turn
  started in only when the identifier's share among the chosen languages reaches 0.85 on under 2 s of speech and 0.6
  on more; between Russian and Ukrainian 0.95 and 0.85. A mid-sentence move between those two waits for the end.
  Below the bar the sentence is recognised again in the earlier language. Comparing both transcripts was not used: the
  recogniser gives no confidence, and a second recognition doubles the cost of every sentence.
- **The whole sentence has the last word, and the first sentence has no earlier language.** A reading during the
  sentence may switch the recogniser early, but the reading on all its speech decides, also for a long sentence. Until
  one sentence's language is detected no language counts as known, and the first goes to the likeliest chosen language.
  Of 74 Russian sentences read by people, the identifier hears 26 as Ukrainian on their first second and none on the
  whole sentence.
- **Russian needs only to lead Ukrainian.** The identifier gives short Russian commands to Ukrainian far more often
  than the reverse: 4 of 21 recorded Russian commands get 0.71 to 1.00 of the two languages' share, while no Ukrainian
  one gives Russian more than 0.14. So Russian wins whenever it leads, also after a Ukrainian sentence, and Ukrainian
  needs 0.75 of the two with no earlier sentence in either, and 0.95 (0.85 on 2 s of speech) after a Russian one. Had
  Russian needed as much to come back, one Russian sentence heard as Ukrainian kept up to 9 after it in Ukrainian.
- **A short sentence moves to Ukrainian only when the identifier is all but sure.** It hears short German words as
  Ukrainian at 0.83 to 0.97 ("Fertig", "Zurück", "Weiter"), so from a language other than Russian a short sentence moves
  to Ukrainian at 0.98, not 0.85. About half of the short Ukrainian commands reach it, so a real switch to Ukrainian may
  take one more sentence. In random orders of the recorded commands, German heard wrong drops from 11% to under 1%.
- **Refuse only what fits none of the chosen languages.** A sentence is refused when it has at least 2 s of speech, one
  language that is not chosen holds 0.95 or more, and the chosen languages together hold under 0.03. Under every choice
  of the five languages no recorded sentence in a chosen language reaches it; clearly spoken English or Ukrainian with
  that language off does. Shorter or less certain speech is recognised in the likeliest chosen language. A refused
  sentence is answered "not understood" in the person's language, the fixed Spoken language or the language of the
  sentences before it; the language heard is never named, since the identifier's name for it is often wrong.
- **A fixed Spoken language** still measures the speech, so speech in none of the chosen languages is refused, but it
  never moves the sentence to another language and never refuses it for sounding like one.

## Trade-offs

- Switching language on every short sentence now needs clearer evidence: a short sentence that the identifier is not
  sure of stays in the earlier language. One real switch (five languages in turn) is kept in the tests.
- Speed against separation: a sentence in German or Polish ends 1.6 s after speech stops, as before, since those packs
  report no end of turn. Sentences said with less quiet than that between them join; a shorter quiet would split
  sentences at natural pauses. This work changes neither.
