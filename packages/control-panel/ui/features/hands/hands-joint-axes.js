/**
 * The three short axes of every joint's frame, for the viewer's Joint axes display.
 * `points` are joint positions as [x, y, z], `rotations` the matching [x, y, z, w] quaternions in the same space.
 * Returns one entry per axis: `{ joint, axis (0 x, 1 y, 2 z), from, to }`; a joint with no rotation draws nothing.
 */
export function jointAxisSegments(points, rotations, length) {
  const segments = [];
  for (let joint = 0; joint < points.length; joint++) {
    const q = rotations?.[joint], p = points[joint];
    if (!q || !p) continue;
    const [x, y, z, w] = q;
    // Columns of the rotation matrix: the joint's local x, y and z axes in the shared space.
    const axes = [
      [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
      [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
      [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
    ];
    for (let axis = 0; axis < 3; axis++) {
      const a = axes[axis];
      segments.push({ joint, axis, from: [p[0], p[1], p[2]], to: [p[0] + a[0] * length, p[1] + a[1] * length, p[2] + a[2] * length] });
    }
  }
  return segments;
}
