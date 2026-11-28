// Invented files for the picture tests.
const zlib = require('zlib');

const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const out = Buffer.alloc(data.length + 12);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
/** A real PNG of one colour. */
function png(width, height, shade = 120) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8; /* grey, 8 bits */
  const line = Buffer.concat([Buffer.from([0]), Buffer.alloc(width, shade)]);
  const pixels = zlib.deflateSync(Buffer.concat(Array.from({ length: height }, () => line)));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', pixels), chunk('IEND', Buffer.alloc(0))]);
}
const file = (name, buffer, mimeType = 'image/png') => ({ name, mimeType, buffer });
const picture = (name = 'bed.png', width = 400, height = 200, shade) => file(name, png(width, height, shade));

/** Drops files on an element, as dragging them from the computer would. Returns whether the app saw to them. */
async function drop(locator, files) {
  return locator.evaluate((element, list) => {
    const data = new DataTransfer();
    for (const f of list) data.items.add(new File([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], f.name, { type: f.mimeType }));
    const box = element.getBoundingClientRect();
    const init = { bubbles: true, cancelable: true, dataTransfer: data, clientX: box.left + 10, clientY: box.top + box.height / 2 };
    element.dispatchEvent(new DragEvent('dragover', init));
    const event = new DragEvent('drop', init);
    element.dispatchEvent(event);
    return event.defaultPrevented;
  }, files.map((f) => ({ name: f.name, mimeType: f.mimeType, data: f.buffer.toString('base64') })));
}

module.exports = { png, file, picture, drop };

/** Pastes into an element, with the forms a clipboard can hold at once. */
async function paste(locator, { text, html, files = [] }) {
  return locator.evaluate((element, given) => {
    const data = new DataTransfer();
    if (given.text !== null) data.setData('text/plain', given.text);
    if (given.html !== null) data.setData('text/html', given.html);
    for (const f of given.files) data.items.add(new File([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], f.name, { type: f.mimeType }));
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: data });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  }, { text: text ?? null, html: html ?? null, files: files.map((f) => ({ name: f.name, mimeType: f.mimeType, data: f.buffer.toString('base64') })) });
}

/** What copying or cutting the selection puts on the clipboard. */
async function copy(locator, type = 'copy') {
  return locator.evaluate((element, name) => {
    const data = new DataTransfer();
    const event = new ClipboardEvent(name, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: data });
    element.dispatchEvent(event);
    return { html: data.getData('text/html'), text: data.getData('text/plain'), prevented: event.defaultPrevented };
  }, type);
}

module.exports.paste = paste;
module.exports.copy = copy;
