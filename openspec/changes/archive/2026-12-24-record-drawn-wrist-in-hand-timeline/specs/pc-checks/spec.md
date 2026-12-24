## ADDED Requirements

### Requirement: The hand timeline summary gives the drawn wrist's steps

The hand timeline summary of `delay` and `sync` SHALL end with the drawn wrist's steps between consecutive draws of a hand that is not coasting, while the tracker's wrist moves faster than 0.3 m/s: the share along the direction of travel under half or over 1.5 times the true step, their root mean square error and the mean lag. The true path SHALL be the tracker's wrists, each the mean of the 7 poses centred on it within 70 ms, at each draw's display target.

#### Scenario: A stalled draw

- **WHEN** a hand moves 12 mm between tracker poses every 16 ms and one of 21 draws shows the wrist where the draw before it did
- **THEN** the summary gives `uneven 10%  step error 3.79 mm  lag 0.6 mm  n 20`

#### Scenario: Draws that give no step

- **WHEN** a drawn hand is coasting, moves slower than 0.3 m/s, or has no tracker poses of its own
- **THEN** its draws give no step

#### Scenario: An export without wrist records

- **WHEN** the export comes from a host built before wrist records, or holds no drawn wrist
- **THEN** the line says the host records no wrist and to use Update, then Rebuild, or that no hand was drawn
