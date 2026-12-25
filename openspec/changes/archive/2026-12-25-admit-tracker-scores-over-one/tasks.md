## 1. Acquisition admits scores up to 1.25

- [x] 1.1 Add `channel::kMaxHandScore` (1.25) and use it in the provider worker's frame check and the raw hand publication check.
- [x] 1.2 Test that a score of 1.0408 is admitted and published unchanged by both, and that 2 is still refused.
- [x] 1.3 Record the review of the changed native sources and move `REVIEWED_PREREQUISITE_PRODUCER`.

## 2. The page and recording checks accept the same ceiling

- [x] 2.1 Accept scores up to 1.25 in the Hands page frame check, the recorded-input hands codec and the Input recorder's sample check.
- [x] 2.2 Test each with the rig recording's frames whose scores are above 1, and that a score of 2 is still refused.

## 3. The provider-session guide

- [x] 3.1 State the 1.25 ceiling and that scores pass as published.
