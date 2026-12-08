/**
 * Pure 2D vector, angle-snapping, and geometric intersection helpers.
 * Tier 0 module — pure math utilities with zero internal dependencies.
 */

export const DIRECTION_VECTORS = Object.freeze([
  { x: 1, y: 0 },
  { x: Math.SQRT1_2, y: Math.SQRT1_2 },
  { x: 0, y: 1 },
  { x: -Math.SQRT1_2, y: Math.SQRT1_2 },
  { x: -1, y: 0 },
  { x: -Math.SQRT1_2, y: -Math.SQRT1_2 },
  { x: 0, y: -1 },
  { x: Math.SQRT1_2, y: -Math.SQRT1_2 },
]);

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function normalizeDirIndex(index) {
  return ((index % 8) + 8) % 8;
}

export function approach(current, target, maxDelta) {
  const diff = target - current;
  if (Math.abs(diff) <= maxDelta) {
    return target;
  }
  return current + Math.sign(diff) * maxDelta;
}

export function shortestAngleDiff(fromAngle, toAngle) {
  let diff = (toAngle - fromAngle + Math.PI) % (Math.PI * 2);
  if (diff < 0) {
    diff += Math.PI * 2;
  }
  return diff - Math.PI;
}

export function vectorToDirIndex(dx, dy) {
  const angle = Math.atan2(dy, dx);
  const octant = Math.round(angle / (Math.PI / 4));
  return normalizeDirIndex(octant);
}

export function circleIntersectsAABB(cx, cy, radius, minX, minY, maxX, maxY) {
  const closestX = clamp(cx, minX, maxX);
  const closestY = clamp(cy, minY, maxY);
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < radius * radius;
}

/**
 * Resolves overlap between a circle and an axis-aligned bounding box.
 * Writes corrected { x, y, collided } into `out` to avoid per-step allocations.
 */
export function resolveCircleAABB(cx, cy, radius, minX, minY, maxX, maxY, out = { x: cx, y: cy, collided: false }) {
  const closestX = clamp(cx, minX, maxX);
  const closestY = clamp(cy, minY, maxY);
  const dx = cx - closestX;
  const dy = cy - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= radius * radius) {
    out.x = cx;
    out.y = cy;
    out.collided = false;
    return out;
  }

  if (distSq > 1e-9) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    out.x = cx + (dx / dist) * push;
    out.y = cy + (dy / dist) * push;
    out.collided = true;
    return out;
  }

  // Fallback if circle center lies strictly inside the AABB: push out via nearest edge.
  const leftPen = cx - minX;
  const rightPen = maxX - cx;
  const topPen = cy - minY;
  const bottomPen = maxY - cy;
  const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);

  if (minPen === leftPen) {
    out.x = minX - radius;
    out.y = cy;
  } else if (minPen === rightPen) {
    out.x = maxX + radius;
    out.y = cy;
  } else if (minPen === topPen) {
    out.x = cx;
    out.y = minY - radius;
  } else {
    out.x = cx;
    out.y = maxY + radius;
  }
  out.collided = true;
  return out;
}

/**
 * Computes the earliest positive intersection distance t along unit ray (ox, oy) + t*(dx, dy)
 * against a circle (cx, cy, radius). Returns null if no forward hit exists.
 */
export function rayCircleIntersect(ox, oy, dx, dy, cx, cy, radius) {
  const fx = ox - cx;
  const fy = oy - cy;
  const b = fx * dx + fy * dy;
  const c = fx * fx + fy * fy - radius * radius;

  // Ray originates inside the circle: treat as non-forward unless strictly outside.
  if (c <= 0) {
    return null;
  }
  if (b > 0) {
    return null;
  }

  const disc = b * b - c;
  if (disc < 0) {
    return null;
  }
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : null;
}
