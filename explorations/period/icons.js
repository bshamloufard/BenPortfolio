// The period's other shapes. 16 units square, drawn for this page: one line weight, and the dot is always part of the drawing.
const shapes = {
  resume: { line: 'M3.2 14.2V1.8h6.3l3.3 3.3v9.1z M6 11.4h4', dots: [[6.4, 7.6, 1.15]] },
  github: { line: 'M4.2 4.6v6.8 M11.8 5.2c0 3.6-7.6 2.2-7.6 6.2', dots: [[4.2, 3, 1.9], [11.8, 3.4, 1.9], [4.2, 13, 1.9]] },
  linkedin: { line: 'M3.4 6.6v7.2 M7.6 13.8V6.6 M7.6 10.2c0-4.6 5.4-4.8 5.4-.4v4', dots: [[3.4, 2.9, 1.35]] },
  email: { line: 'M1.8 3.4h12.4v9.4H1.8z M2 3.8l6 5 6-5', dots: [] },
};
// every spot of the drawing, as [x, y] pairs in units of the icon
export function icon(name, res = 8) {
  const s = shapes[name], c = document.createElement('canvas'); c.width = c.height = 16 * res;
  const x = c.getContext('2d', { willReadFrequently: true }); x.scale(res, res); x.lineWidth = 1.05; x.lineJoin = 'round'; x.lineCap = 'round';
  x.stroke(new Path2D(s.line)); for (const [a, b, r] of s.dots) { x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); }
  const d = x.getImageData(0, 0, c.width, c.height).data, out = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 127) { const n = i / 4; out.push(((n % c.width) + .5) / res, ((n / c.width | 0) + .5) / res); }
  return out;
}
