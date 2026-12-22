## 1. Bar position on the Debug page

- [x] 1.1 Add a Bar position dropdown with Top and Bottom after Position in the Overlay tab, showing Top when nothing is saved.
- [x] 1.2 Save the choice in the shared overlay options, so every preset an app chooses resolves to it.

## 2. Bottom toolbar in the running overlay

- [x] 2.1 Place a bottom toolbar 8 px above the output's bottom edge in 2D, in each 3D eye and in a woven display's toolbar copies, growing upward with Size.
- [x] 2.2 Open a bottom toolbar's lists upward, end bottom cards 16 px above it, and let top cards reach the top edge.

## 3. Stored and packaged options

- [x] 3.1 Accept `toolbar` as `top` or `bottom` in presets and portable package configs, leave it out of options saved before it, and refuse other values.

## 4. Tests and documents

- [x] 4.1 Cover the dropdown, the saved shared value, every preset's resolution and a bottom toolbar's geometry in 2D, 3D and on a woven display in Chrome, and the stored and packaged validation in unit tests.
- [x] 4.2 Describe Bar position in the Debug guide.
